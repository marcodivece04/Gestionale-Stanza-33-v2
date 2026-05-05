import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';
import { mandateSchema } from '../schemas/mandate';
import { logAudit } from '../audit';

type Mandate = {
  id: number;
  customer_id: number;
  mandating_company_id: number;
  mandating_company: string;
  code: string;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
  customer: string;
};

type CustomerRow = { id: number };

export async function mandateRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/mandates', { preHandler: [app.authenticate] }, async (request) => {
    return query<Mandate>(
      `SELECT m.*, c.name AS customer
       , mc.name AS mandating_company
       FROM mandates m
       JOIN customers c ON c.id = m.customer_id AND c.user_id = $1
       JOIN mandating_companies mc ON mc.id = m.mandating_company_id AND mc.user_id = $1
       WHERE m.user_id = $1
       ORDER BY m.id DESC`,
      [userId(request)]
    );
  });

  app.post('/mandates', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = mandateSchema.parse(request.body);
    const owner = await query<CustomerRow>(
      'SELECT id FROM customers WHERE id = $1 AND user_id = $2',
      [payload.customer_id, userId(request)]
    );
    if (owner.length === 0) return reply.badRequest('Cliente non valido');

    const rows = await query<Mandate>(
      `INSERT INTO mandates (user_id, customer_id, mandating_company_id, code, start_date, end_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [userId(request), payload.customer_id, payload.mandating_company_id, payload.code, payload.start_date || null, payload.end_date || null, payload.notes || null]
    );
    await logAudit({
      userId: userId(request),
      action: 'MANDATE_CREATE',
      entity: 'mandate',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.put('/mandates/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = mandateSchema.parse(request.body);
    const id = Number((request.params as { id: string }).id);
    const owner = await query<CustomerRow>(
      'SELECT id FROM customers WHERE id = $1 AND user_id = $2',
      [payload.customer_id, userId(request)]
    );
    if (owner.length === 0) return reply.badRequest('Cliente non valido');

    const rows = await query<Mandate>(
      `UPDATE mandates
       SET customer_id=$1, mandating_company_id=$2, code=$3, start_date=$4, end_date=$5, notes=$6
       WHERE id=$7 AND user_id=$8
       RETURNING *`,
      [payload.customer_id, payload.mandating_company_id, payload.code, payload.start_date || null, payload.end_date || null, payload.notes || null, id, userId(request)]
    );
    await logAudit({
      userId: userId(request),
      action: 'MANDATE_UPDATE',
      entity: 'mandate',
      entityId: rows[0]?.id || id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/mandates/:id', { preHandler: [app.authenticate] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    await query('DELETE FROM mandates WHERE id=$1 AND user_id=$2', [id, userId(request)]);
    await logAudit({
      userId: userId(request),
      action: 'MANDATE_DELETE',
      entity: 'mandate',
      entityId: id,
      ip: request.ip,
    });
    return { ok: true };
  });
}
