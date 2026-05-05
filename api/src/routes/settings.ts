import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';
import { settingSchema } from '../schemas/setting';
import { logAudit } from '../audit';

type Setting = { key: string; value: string };

export async function settingRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/settings/:key', { preHandler: [app.authenticate] }, async (request) => {
    const key = (request.params as { key: string }).key;
    const rows = await query<Setting>(
      'SELECT key, value FROM settings WHERE key=$1 AND user_id=$2',
      [key, userId(request)]
    );
    if (rows.length === 0) return { key, value: '' };
    return rows[0];
  });

  app.post('/settings', { preHandler: [app.authenticate] }, async (request) => {
    const payload = settingSchema.parse(request.body);
    const rows = await query<Setting>(
      `INSERT INTO settings (user_id, key, value)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value
       RETURNING key, value`,
      [userId(request), payload.key, payload.value]
    );
    await logAudit({
      userId: userId(request),
      action: 'SETTING_UPDATE',
      entity: 'setting',
      entityId: null,
      ip: request.ip,
      metadata: { key: payload.key },
    });
    return rows[0];
  });

  app.delete('/settings/data/orders', { preHandler: [app.authenticate] }, async (request) => {
    const rows = await query<{ id: number }>(
      'DELETE FROM orders WHERE user_id = $1 RETURNING id',
      [userId(request)]
    );
    await logAudit({
      userId: userId(request),
      action: 'ORDERS_BULK_DELETE',
      entity: 'order',
      entityId: null,
      ip: request.ip,
      metadata: { deleted: rows.length },
    });
    return { ok: true, deleted: rows.length };
  });

  app.delete('/settings/data/customers', { preHandler: [app.authenticate] }, async (request) => {
    const uid = userId(request);
    await query('UPDATE invoices SET customer_id = NULL WHERE user_id = $1', [uid]);
    await query('DELETE FROM mandates WHERE user_id = $1', [uid]);
    await query('DELETE FROM orders WHERE user_id = $1', [uid]);
    const rows = await query<{ id: number }>(
      'DELETE FROM customers WHERE user_id = $1 RETURNING id',
      [uid]
    );
    await logAudit({
      userId: uid,
      action: 'CUSTOMERS_BULK_DELETE',
      entity: 'customer',
      entityId: null,
      ip: request.ip,
      metadata: { deleted: rows.length },
    });
    return { ok: true, deleted: rows.length };
  });
}
