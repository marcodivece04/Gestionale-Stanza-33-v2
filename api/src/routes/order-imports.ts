import { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query } from '../db';
import { logAudit } from '../audit';

const applySchema = z.object({
  customer_id: z.number().int().positive(),
  mandating_company_id: z.number().int().positive(),
  season: z
    .string()
    .trim()
    .min(2)
    .max(8)
    .regex(/^[A-Za-z0-9]+$/)
    .transform((value) => value.toUpperCase()),
  brand_id: z.number().int().positive().optional().nullable(),
  line_id: z.number().int().positive().optional().nullable(),
  linea: z.string().max(40).optional(),
  total: z.number().positive(),
  date: z.string().min(1),
  notes: z.string().optional(),
});

type OwnerRow = { id: number };

export async function orderImportRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/order-imports', { preHandler: [app.authenticate] }, async (request) => {
    const rows = await query(
      `SELECT oi.id, oi.source, oi.source_id, oi.filename, oi.subject, oi.status, oi.created_at, oi.received_at,
              oi.detected_total, oi.detected_date, oi.error, oi.order_id,
              c.name AS detected_customer, mc.name AS detected_mandating_company
       FROM order_imports oi
       LEFT JOIN customers c ON c.id = oi.detected_customer_id AND c.user_id = $1
       LEFT JOIN mandating_companies mc ON mc.id = oi.detected_mandating_company_id AND mc.user_id = $1
       WHERE oi.user_id = $1
       ORDER BY oi.created_at DESC
       LIMIT 100`,
      [userId(request)]
    );
    return rows;
  });

  app.post('/order-imports/:id/apply', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = applySchema.parse(request.body);
    const id = Number((request.params as { id: string }).id);

    const ownerCustomer = await query<OwnerRow>(
      'SELECT id FROM customers WHERE id = $1 AND user_id = $2',
      [payload.customer_id, userId(request)]
    );
    if (ownerCustomer.length === 0) return reply.badRequest('Cliente non valido');

    const ownerCompany = await query<OwnerRow>(
      'SELECT id FROM mandating_companies WHERE id = $1 AND user_id = $2',
      [payload.mandating_company_id, userId(request)]
    );
    if (ownerCompany.length === 0) return reply.badRequest('Azienda mandante non valida');

    const created = await query<{ id: number }>(
      `INSERT INTO orders (user_id, customer_id, mandating_company_id, brand_id, line_id, order_number, linea, season, date, total, quantity, notes, status)
       VALUES ($1, $2, $3, $4, $5, NULL, $6, $7, $8, $9, $10, $11, 'OPEN')
       RETURNING id`,
      [
        userId(request),
        payload.customer_id,
        payload.mandating_company_id,
        payload.brand_id || null,
        payload.line_id || null,
        payload.linea || null,
        payload.season,
        payload.date,
        payload.total,
        1,
        payload.notes || null,
      ]
    );
    const orderId = created[0]?.id;

    await query(
      `UPDATE order_imports
       SET status='CREATED',
           order_id=$1,
           detected_customer_id=$2,
           detected_mandating_company_id=$3,
           detected_total=$4,
           detected_date=$5,
           error=NULL
       WHERE id=$6 AND user_id=$7`,
      [
        orderId,
        payload.customer_id,
        payload.mandating_company_id,
        payload.total,
        payload.date,
        id,
        userId(request),
      ]
    );

    await logAudit({
      userId: userId(request),
      action: 'ORDER_IMPORT_APPLY',
      entity: 'order_import',
      entityId: id,
      ip: request.ip,
      metadata: { order_id: orderId },
    });

    return { ok: true, order_id: orderId };
  });
}
