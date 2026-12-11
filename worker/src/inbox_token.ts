export interface InboxTokenAddress {
    address_id: number;
    address: string;
}

const toHex = (bytes: Uint8Array): string => {
    return Array.from(bytes)
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('');
};

const hashToken = async (token: string): Promise<string> => {
    const data = new TextEncoder().encode(token);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return toHex(new Uint8Array(digest));
};

/**
 * 为邮箱生成独立收件箱 Token。
 * 数据库只保存 Token 的 SHA-256 哈希。
 */
export const createInboxToken = async (
    db: D1Database,
    addressId: number
): Promise<string> => {
    const randomBytes = crypto.getRandomValues(new Uint8Array(32));
    const token = toHex(randomBytes);
    const tokenHash = await hashToken(token);

    const result = await db.prepare(`
        INSERT INTO inbox_tokens (address_id, token_hash)
        VALUES (?, ?)
        ON CONFLICT(address_id) DO UPDATE SET
            token_hash = excluded.token_hash,
            created_at = CURRENT_TIMESTAMP,
            revoked_at = NULL
    `).bind(addressId, tokenHash).run();

    if (!result.success) {
        throw new Error('Failed to create inbox token');
    }

    return token;
};

/**
 * 撤销邮箱的独立收件箱 Token。
 */
export const revokeInboxToken = async (
    db: D1Database,
    addressId: number
): Promise<void> => {
    await db.prepare(`
        UPDATE inbox_tokens
        SET revoked_at = CURRENT_TIMESTAMP
        WHERE address_id = ?
    `).bind(addressId).run();
};

/**
 * 验证 Token，并获取它绑定的邮箱。
 */
export const verifyInboxToken = async (
    db: D1Database,
    token: string
): Promise<InboxTokenAddress | null> => {
    if (!/^[a-f0-9]{64}$/i.test(token)) {
        return null;
    }

    const tokenHash = await hashToken(token);

    const result = await db.prepare(`
        SELECT
            a.id AS address_id,
            a.name AS address
        FROM inbox_tokens t
        INNER JOIN address a ON a.id = t.address_id
        WHERE t.token_hash = ?
          AND t.revoked_at IS NULL
          AND (
              a.expires_at IS NULL
              OR a.expires_at > CURRENT_TIMESTAMP
          )
        LIMIT 1
    `).bind(tokenHash).first<InboxTokenAddress>();

    return result ?? null;
};
