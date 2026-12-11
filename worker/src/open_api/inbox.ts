import { Context, Hono } from 'hono';

import { verifyInboxToken } from '../inbox_token';
import { handleMailListQuery, updateAddressUpdatedAt } from '../common';
import { commonParseMail } from '../utils/mail_parser';
import { resolveRawEmailRow } from '../gzip';

export const api = new Hono<HonoCustomType>();

const toParsedMailRow = async (
    row: Record<string, unknown>
): Promise<Record<string, unknown>> => {
    const raw = typeof row.raw === 'string' ? row.raw : '';
    const parsed = raw
        ? await commonParseMail({ rawEmail: raw })
        : undefined;

    const { raw: _raw, ...rest } = row;

    return {
        ...rest,
        sender: parsed?.sender?.trim() ?? '',
        subject: parsed?.subject ?? '',
        text: parsed?.text ?? '',
        html: parsed?.html ?? '',
        attachments: (parsed?.attachments ?? []).map(a => ({
            filename: a.filename,
            mimeType: a.mimeType,
            disposition: a.disposition,
            size: a.content?.length ?? 0,
        })),
    };
};

/**
 * 获取独立收件箱邮件列表
 */
api.get('/open_api/inbox/:token/mails', async (c) => {
    const { token } = c.req.param();

    const inbox = await verifyInboxToken(c.env.DB, token);

    if (!inbox) {
        return c.json({
            success: false,
            message: 'Invalid or expired inbox link'
        }, 401);
    }

    const { limit, offset } = c.req.query();

    if (Number.parseInt(offset) <= 0) {
        updateAddressUpdatedAt(c, inbox.address);
    }

    const listRes = await handleMailListQuery(
        c,
        'SELECT * FROM raw_mails WHERE address = ?',
        'SELECT count(*) as count FROM raw_mails WHERE address = ?',
        [inbox.address],
        limit,
        offset
    );

    if (listRes.status !== 200) {
        return listRes;
    }

    const { results, count } = await listRes.json() as {
        results: Record<string, unknown>[];
        count: number;
    };

    const parsed = await Promise.all(
        results.map(toParsedMailRow)
    );

    return c.json({
        results: parsed,
        count
    });
});

/**
 * 获取独立收件箱中的单封邮件
 */
api.get('/open_api/inbox/:token/mail/:mail_id', async (c) => {
    const { token, mail_id } = c.req.param();

    const inbox = await verifyInboxToken(c.env.DB, token);

    if (!inbox) {
        return c.json({
            success: false,
            message: 'Invalid or expired inbox link'
        }, 401);
    }

    const row = await c.env.DB.prepare(
        'SELECT * FROM raw_mails WHERE id = ? AND address = ?'
    ).bind(mail_id, inbox.address).first();

    if (!row) {
        return c.json(null);
    }

    const resolved = await resolveRawEmailRow(
        c.env.DB,
        row as any
    );

    return c.json(
        await toParsedMailRow(
            resolved as Record<string, unknown>
        )
    );
});
