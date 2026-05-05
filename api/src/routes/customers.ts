import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';
import { customerSchema } from '../schemas/customer';
import { logAudit } from '../audit';

type Customer = {
  id: number;
  name: string;
  customer_code: string | null;
  city: string | null;
  province: string | null;
  cap: string | null;
  state: string | null;
  store_signage: string | null;
  legal_address: string | null;
  store_location: string | null;
  payment_method: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  piva: string | null;
  fiscal_code: string | null;
  address: string | null;
  iban: string | null;
  pec: string | null;
  unique_code: string | null;
};

export async function customerRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;
  const insertSql = `INSERT INTO customers (user_id, name, customer_code, city, province, cap, state, store_signage, legal_address, store_location, payment_method, email, phone, mobile, piva, fiscal_code, address, iban, pec, unique_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       RETURNING *`;

  app.get('/customers', { preHandler: [app.authenticate] }, async (request) => {
    return query<Customer>('SELECT * FROM customers WHERE user_id = $1 ORDER BY name', [userId(request)]);
  });

  app.get('/customers/:id/stats', { preHandler: [app.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const uid = userId(request);
    const owner = await query<{ id: number }>('SELECT id FROM customers WHERE id = $1 AND user_id = $2', [id, uid]);
    if (owner.length === 0) return reply.notFound('Cliente non trovato');

    const now = new Date();
    const year = now.getFullYear();
    const monthStart = new Date(year, now.getMonth(), 1).toISOString().slice(0, 10);
    const monthEnd = new Date(year, now.getMonth() + 1, 1).toISOString().slice(0, 10);

    const [totals] = await query<{ count: number; total: number }>(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(total), 0) AS total
       FROM orders
       WHERE user_id = $1 AND customer_id = $2`,
      [uid, id]
    );

    const [yearTotals] = await query<{ total: number }>(
      `SELECT COALESCE(SUM(total), 0) AS total
       FROM orders
       WHERE user_id = $1 AND customer_id = $2 AND EXTRACT(YEAR FROM date) = $3`,
      [uid, id, year]
    );

    const [monthTotals] = await query<{ total: number }>(
      `SELECT COALESCE(SUM(total), 0) AS total
       FROM orders
       WHERE user_id = $1 AND customer_id = $2 AND date >= $3 AND date < $4`,
      [uid, id, monthStart, monthEnd]
    );

    const lastOrders = await query<{ date: string; total: number; mandating_company: string }>(
      `SELECT o.date, o.total, mc.name AS mandating_company
       FROM orders o
       JOIN mandating_companies mc ON mc.id = o.mandating_company_id AND mc.user_id = $1
       WHERE o.user_id = $1 AND o.customer_id = $2
       ORDER BY o.date DESC, o.id DESC
       LIMIT 1`,
      [uid, id]
    );

    const byCompany = await query<{
      name: string;
      total: number;
      month_total: number;
      year_total: number;
      budget: number | null;
    }>(
      `SELECT
         mc.name,
         COALESCE(SUM(o.total), 0) AS total,
         COALESCE(SUM(CASE WHEN o.date >= $3 AND o.date < $4 THEN o.total END), 0) AS month_total,
         COALESCE(SUM(CASE WHEN EXTRACT(YEAR FROM o.date) = $5 THEN o.total END), 0) AS year_total,
         mc.budget
       FROM orders o
       JOIN mandating_companies mc ON mc.id = o.mandating_company_id AND mc.user_id = $1
       WHERE o.user_id = $1 AND o.customer_id = $2
       GROUP BY mc.name, mc.budget
       ORDER BY total DESC`,
      [uid, id, monthStart, monthEnd, year]
    );

    const count = Number(totals?.count || 0);
    const total = Number(totals?.total || 0);
    const avg = count > 0 ? total / count : 0;

    return {
      count,
      total,
      yearTotal: Number(yearTotals?.total || 0),
      monthTotal: Number(monthTotals?.total || 0),
      average: Number.isFinite(avg) ? avg : 0,
      lastOrder: lastOrders[0] || null,
      byCompany: byCompany.map((row) => {
        const totalAll = Number(row.total || 0);
        const monthTotal = Number(row.month_total || 0);
        const yearTotal = Number(row.year_total || 0);
        const budget = row.budget === null ? null : Number(row.budget);
        const percentTotal = budget && budget > 0 ? (totalAll / budget) * 100 : null;
        return {
          name: row.name,
          total: totalAll,
          monthTotal,
          yearTotal,
          budget,
          percentTotal,
        };
      }),
    };
  });

  app.post('/customers', { preHandler: [app.authenticate] }, async (request) => {
    const payload = customerSchema.parse(request.body);
    const rows = await query<Customer>(
      insertSql,
      [
        userId(request),
        payload.name,
        payload.customer_code || null,
        payload.city || null,
        payload.province || null,
        payload.cap || null,
        payload.state || null,
        payload.store_signage || null,
        payload.legal_address || null,
        payload.store_location || null,
        payload.payment_method || null,
        payload.email || null,
        payload.phone || null,
        payload.mobile || null,
        payload.piva || null,
        payload.fiscal_code || null,
        payload.address || null,
        payload.iban || null,
        payload.pec || null,
        payload.unique_code || null,
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'CUSTOMER_CREATE',
      entity: 'customer',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.post('/customers/import', { preHandler: [app.authenticate] }, async (request) => {
    const body = request.body as { items?: unknown[] };
    const items = Array.isArray(body?.items) ? body.items : [];
    const failed: string[] = [];
    let created = 0;

    for (let index = 0; index < items.length; index += 1) {
      try {
        const payload = customerSchema.parse(items[index]);
        const rows = await query<Customer>(
          insertSql,
          [
        userId(request),
        payload.name,
        payload.customer_code || null,
        payload.city || null,
        payload.province || null,
            payload.cap || null,
            payload.state || null,
            payload.store_signage || null,
            payload.legal_address || null,
            payload.store_location || null,
            payload.payment_method || null,
            payload.email || null,
            payload.phone || null,
            payload.mobile || null,
            payload.piva || null,
            payload.fiscal_code || null,
            payload.address || null,
            payload.iban || null,
            payload.pec || null,
            payload.unique_code || null,
          ]
        );
        created += 1;
        await logAudit({
          userId: userId(request),
          action: 'CUSTOMER_CREATE',
          entity: 'customer',
          entityId: rows[0]?.id,
          ip: request.ip,
        });
      } catch (error) {
        const row = items[index] as { name?: string } | undefined;
        const label = String(row?.name || `Riga ${index + 1}`);
        failed.push(`${label}: ${(error as Error).message}`);
      }
    }

    return { created, failed };
  });

  app.put('/customers/:id', { preHandler: [app.authenticate] }, async (request) => {
    const payload = customerSchema.parse(request.body);
    const id = Number((request.params as { id: string }).id);
    const rows = await query<Customer>(
      `UPDATE customers
       SET name=$1, customer_code=$2, city=$3, province=$4, cap=$5, state=$6, store_signage=$7, legal_address=$8, store_location=$9, payment_method=$10, email=$11, phone=$12, mobile=$13, piva=$14, fiscal_code=$15, address=$16, iban=$17, pec=$18, unique_code=$19
       WHERE id=$20 AND user_id=$21
       RETURNING *`,
      [
        payload.name,
        payload.customer_code || null,
        payload.city || null,
        payload.province || null,
        payload.cap || null,
        payload.state || null,
        payload.store_signage || null,
        payload.legal_address || null,
        payload.store_location || null,
        payload.payment_method || null,
        payload.email || null,
        payload.phone || null,
        payload.mobile || null,
        payload.piva || null,
        payload.fiscal_code || null,
        payload.address || null,
        payload.iban || null,
        payload.pec || null,
        payload.unique_code || null,
        id,
        userId(request),
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'CUSTOMER_UPDATE',
      entity: 'customer',
      entityId: rows[0]?.id || id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/customers/:id', { preHandler: [app.authenticate] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    await query('DELETE FROM customers WHERE id=$1 AND user_id=$2', [id, userId(request)]);
    await logAudit({
      userId: userId(request),
      action: 'CUSTOMER_DELETE',
      entity: 'customer',
      entityId: id,
      ip: request.ip,
    });
    return { ok: true };
  });
}
