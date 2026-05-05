import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';
import { invoiceSchema } from '../schemas/invoice';
import { logAudit } from '../audit';

type InvoiceRow = {
  id: number;
  number: string;
  date: string;
  mandating_company_id: number | null;
  mandating_company: string | null;
  total: number;
  vat_rate: string;
  status: string;
  total_with_vat: number;
};

type MandatingCompanyRow = { id: number };

export async function invoiceRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/invoices', { preHandler: [app.authenticate] }, async (request) => {
    const year = (request.query as { year?: string }).year;
    const baseSql = `
      SELECT i.*, mc.name AS mandating_company,
        (i.total * (1 + (REPLACE(COALESCE(i.vat_rate, '22%'), '%', '')::numeric / 100.0))) AS total_with_vat
      FROM invoices i
      LEFT JOIN mandating_companies mc ON mc.id = i.mandating_company_id AND mc.user_id = $1
      WHERE i.user_id = $1
    `;
    if (year) {
      return query<InvoiceRow>(
        `${baseSql} AND EXTRACT(YEAR FROM i.date) = $2 ORDER BY i.date DESC`,
        [userId(request), Number(year)]
      );
    }
    return query<InvoiceRow>(`${baseSql} ORDER BY i.date DESC`, [userId(request)]);
  });

  app.post('/invoices', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = invoiceSchema.parse(request.body);
    const owner = await query<MandatingCompanyRow>(
      'SELECT id FROM mandating_companies WHERE id = $1 AND user_id = $2',
      [payload.mandating_company_id, userId(request)]
    );
    if (owner.length === 0) return reply.badRequest('Azienda mandante non valida');

    const rows = await query<InvoiceRow>(
      `INSERT INTO invoices (user_id, number, date, mandating_company_id, total, vat_rate, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [userId(request), payload.number, payload.date, payload.mandating_company_id, payload.total, payload.vat_rate, payload.status]
    );
    await logAudit({
      userId: userId(request),
      action: 'INVOICE_CREATE',
      entity: 'invoice',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.put('/invoices/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = invoiceSchema.parse(request.body);
    const id = Number((request.params as { id: string }).id);
    const owner = await query<MandatingCompanyRow>(
      'SELECT id FROM mandating_companies WHERE id = $1 AND user_id = $2',
      [payload.mandating_company_id, userId(request)]
    );
    if (owner.length === 0) return reply.badRequest('Azienda mandante non valida');

    const rows = await query<InvoiceRow>(
      `UPDATE invoices
       SET number=$1, date=$2, mandating_company_id=$3, total=$4, vat_rate=$5, status=$6
       WHERE id=$7 AND user_id=$8
       RETURNING *`,
      [payload.number, payload.date, payload.mandating_company_id, payload.total, payload.vat_rate, payload.status, id, userId(request)]
    );
    await logAudit({
      userId: userId(request),
      action: 'INVOICE_UPDATE',
      entity: 'invoice',
      entityId: rows[0]?.id || id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/invoices/:id', { preHandler: [app.authenticate] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    await query('DELETE FROM invoices WHERE id=$1 AND user_id=$2', [id, userId(request)]);
    await logAudit({
      userId: userId(request),
      action: 'INVOICE_DELETE',
      entity: 'invoice',
      entityId: id,
      ip: request.ip,
    });
    return { ok: true };
  });
}
