import { Context } from 'hono';
import {
    createInboxToken,
    revokeInboxToken
} from '../inbox_token';

const getAddressId = (c: Context<HonoCustomType>): number | null => {
    const id = Number(c.req.param('id'));

    if (!Number.isSafeInteger(id) || id <= 0) {
        return null;
    }

    return id;
};

/**
 * 生成或重置独立收件箱链接
 */
export const createAddressInboxToken = async (
    c: Context<HonoCustomType>
) => {
    try {
        const addressId = getAddressId(c);

        if (!addressId) {
            return c.json({ success: false, message: 'Invalid address ID' }, 400);
        }

        const address = await c.env.DB.prepare(
            'SELECT id, name FROM address WHERE id = ?'
        ).bind(addressId).first<{ id: number; name: string }>();

        if (!address) {
            return c.json({ success: false, message: 'Address not found' }, 404);
        }

        const token = await createInboxToken(c.env.DB, addressId);
        const origin = new URL(c.req.url).origin;

        return c.json({
            success: true,
            address: address.name,
            token,
            url: `${origin}/inbox/${token}`
        });
    } catch (error) {
        console.error('Create inbox token failed:', error);
        return c.json({
            success: false,
            message: 'Failed to create inbox link'
        }, 500);
    }
};

/**
 * 撤销独立收件箱链接
 */
export const revokeAddressInboxToken = async (
    c: Context<HonoCustomType>
) => {
    try {
        const addressId = getAddressId(c);

        if (!addressId) {
            return c.json({ success: false, message: 'Invalid address ID' }, 400);
        }

        await revokeInboxToken(c.env.DB, addressId);

        return c.json({ success: true });
    } catch (error) {
        console.error('Revoke inbox token failed:', error);
        return c.json({
            success: false,
            message: 'Failed to revoke inbox link'
        }, 500);
    }
};
