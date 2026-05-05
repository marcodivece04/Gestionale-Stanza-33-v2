import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';
import { orderSchema } from '../schemas/order';
import { logAudit } from '../audit';
import { importRagnoOrders, parseRagnoPdfRows } from '../orders/ragno-import';
import { nextProgressiveNumber, resequenceOrders } from '../orders/progressive';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse: any = require('pdf-parse');

type OrderRow = {
  id: number;
  customer_id: number;
  mandating_company_id: number;
  agent_id: number | null;
  customer: string;
  mandating_company: string;
  agent_name: string | null;
  order_number: string | null;
  linea: string | null;
  brand_id: number | null;
  line_id: number | null;
  brand_name: string | null;
  line_name: string | null;
  progressive_number: number;
  season: string;
  date: string;
  total: number;
  quantity: number;
  notes: string | null;
  status: string;
};

type OwnerRow = { id: number };
type RagnoImportBody = {
  season: string;
  date: string;
  sourceLabel: string;
  companyName?: string;
  agent_id?: number | null;
  global_note?: string;
  rows: Array<{
    customer_code: string;
    customer_name: string;
    total: number;
    quantity?: number;
    linea?: string;
    block_admin?: string;
    block_commercial?: string;
  }>;
};

export async function orderRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/orders', { preHandler: [app.authenticate] }, async (request) => {
    return query<OrderRow>(
      `SELECT o.*,
              c.name AS customer,
              mc.name AS mandating_company,
              a.name AS agent_name,
              b.name AS brand_name,
              l.name AS line_name
       FROM orders o
       JOIN customers c ON c.id = o.customer_id AND c.user_id = $1
       JOIN mandating_companies mc ON mc.id = o.mandating_company_id AND mc.user_id = $1
       LEFT JOIN agents a ON a.id = o.agent_id AND a.user_id = $1
       LEFT JOIN mandating_company_brands b ON b.id = o.brand_id
       LEFT JOIN mandating_company_lines l ON l.id = o.line_id
       WHERE o.user_id = $1
       ORDER BY o.date DESC, o.id DESC`,
      [userId(request)]
    );
  });

  app.post('/orders', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = orderSchema.parse(request.body);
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

    if (payload.agent_id) {
      const ownerAgent = await query<OwnerRow>(
        'SELECT id FROM agents WHERE id = $1 AND user_id = $2',
        [payload.agent_id, userId(request)]
      );
      if (ownerAgent.length === 0) return reply.badRequest('Agente non valido');
    }

    const progressiveNumber = await nextProgressiveNumber(userId(request));
    const rows = await query<OrderRow>(
      `INSERT INTO orders (user_id, customer_id, mandating_company_id, brand_id, line_id, agent_id, order_number, linea, season, date, total, quantity, notes, status, progressive_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [
        userId(request),
        payload.customer_id,
        payload.mandating_company_id,
        payload.brand_id || null,
        payload.line_id || null,
        payload.agent_id || null,
        payload.order_number || null,
        payload.linea || null,
        payload.season,
        payload.date,
        payload.total,
        payload.quantity,
        payload.notes || null,
        payload.status,
        progressiveNumber,
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'ORDER_CREATE',
      entity: 'order',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.post('/orders/import-ragno', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = request.body as RagnoImportBody;
    if (!body?.season || !body?.date || !Array.isArray(body?.rows)) {
      return reply.badRequest('Dati import non validi');
    }
    if (body.agent_id) {
      const ownerAgent = await query<OwnerRow>(
        'SELECT id FROM agents WHERE id = $1 AND user_id = $2',
        [body.agent_id, userId(request)]
      );
      if (ownerAgent.length === 0) return reply.badRequest('Agente non valido');
    }

    const result = await importRagnoOrders({
      userId: userId(request),
      season: String(body.season).trim().toUpperCase(),
      date: String(body.date).slice(0, 10),
      sourceLabel: String(body.sourceLabel || 'Ragno Excel').trim(),
      companyName: String(body.companyName || 'Ragno Srl').trim() || 'Ragno Srl',
      agentId: body.agent_id || null,
      globalNote: String(body.global_note || '').trim() || undefined,
      rows: body.rows,
    });

    await logAudit({
      userId: userId(request),
      action: 'ORDER_IMPORT_RAGNO',
      entity: 'order',
      ip: request.ip,
      metadata: {
        season: body.season,
        sourceLabel: body.sourceLabel,
        created: result.created,
        updated: result.updated,
        matched: result.matched,
        duplicates: result.duplicates,
        missing: result.missing.length,
      },
    });

    return result;
  });

  app.post('/orders/import-ragno-pdf', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = request.body as {
      season: string;
      date: string;
      sourceLabel?: string;
      companyName?: string;
      agent_id?: number | null;
      pdfBase64?: string;
    };
    if (!body?.season || !body?.date || !body?.pdfBase64) {
      return reply.badRequest('Dati import PDF non validi');
    }

    let extractedText = '';
    try {
      const buffer = Buffer.from(String(body.pdfBase64), 'base64');
      const parsed = await pdfParse(buffer);
      extractedText = String(parsed?.text || '');
    } catch {
      return reply.badRequest('Impossibile leggere il PDF Ragno');
    }

    const rows = parseRagnoPdfRows(extractedText);
    if (!rows.length) {
      return reply.badRequest('Nessuna riga valida trovata nel PDF Ragno');
    }
    if (body.agent_id) {
      const ownerAgent = await query<OwnerRow>(
        'SELECT id FROM agents WHERE id = $1 AND user_id = $2',
        [body.agent_id, userId(request)]
      );
      if (ownerAgent.length === 0) return reply.badRequest('Agente non valido');
    }

    const result = await importRagnoOrders({
      userId: userId(request),
      season: String(body.season).trim().toUpperCase(),
      date: String(body.date).slice(0, 10),
      sourceLabel: String(body.sourceLabel || 'Ragno PDF').trim(),
      companyName: String(body.companyName || 'Ragno Srl').trim() || 'Ragno Srl',
      agentId: body.agent_id || null,
      rows,
    });

    await logAudit({
      userId: userId(request),
      action: 'ORDER_IMPORT_RAGNO_PDF',
      entity: 'order',
      ip: request.ip,
      metadata: {
        season: body.season,
        sourceLabel: body.sourceLabel,
        parsedRows: rows.length,
        created: result.created,
        updated: result.updated,
        duplicates: result.duplicates,
      },
    });

    return { ...result, parsedRows: rows.length };
  });

  app.post('/orders/preview-ragno-pdf', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = request.body as { pdfBase64?: string };
    if (!body?.pdfBase64) {
      return reply.badRequest('PDF non valido');
    }
    let extractedText = '';
    try {
      const buffer = Buffer.from(String(body.pdfBase64), 'base64');
      const parsed = await pdfParse(buffer);
      extractedText = String(parsed?.text || '');
    } catch {
      return reply.badRequest('Impossibile leggere il PDF Ragno');
    }
    const rows = parseRagnoPdfRows(extractedText);
    if (!rows.length) {
      return reply.badRequest('Nessuna riga valida trovata nel PDF Ragno');
    }
    return {
      rows: rows.map((row) => ({
        customer_code: row.customer_code,
        customer_name: row.customer_name,
        quantity: Number(row.quantity || 1),
        total: Number(row.total || 0),
        linea: row.linea || '',
      })),
      totalRows: rows.length,
      skipped: [],
    };
  });

  app.put('/orders/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = orderSchema.parse(request.body);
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

    if (payload.agent_id) {
      const ownerAgent = await query<OwnerRow>(
        'SELECT id FROM agents WHERE id = $1 AND user_id = $2',
        [payload.agent_id, userId(request)]
      );
      if (ownerAgent.length === 0) return reply.badRequest('Agente non valido');
    }

    const rows = await query<OrderRow>(
      `UPDATE orders
       SET customer_id=$1, mandating_company_id=$2, brand_id=$3, line_id=$4, agent_id=$5, order_number=$6, linea=$7, season=$8, date=$9, total=$10, quantity=$11, notes=$12, status=$13
       WHERE id=$14 AND user_id=$15
       RETURNING *`,
      [
        payload.customer_id,
        payload.mandating_company_id,
        payload.brand_id || null,
        payload.line_id || null,
        payload.agent_id || null,
        payload.order_number || null,
        payload.linea || null,
        payload.season,
        payload.date,
        payload.total,
        payload.quantity,
        payload.notes || null,
        payload.status,
        id,
        userId(request),
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'ORDER_UPDATE',
      entity: 'order',
      entityId: rows[0]?.id || id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/orders/:id', { preHandler: [app.authenticate] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    await query('DELETE FROM orders WHERE id=$1 AND user_id=$2', [id, userId(request)]);
    await resequenceOrders(userId(request));
    await logAudit({
      userId: userId(request),
      action: 'ORDER_DELETE',
      entity: 'order',
      entityId: id,
      ip: request.ip,
    });
    return { ok: true };
  });
}
