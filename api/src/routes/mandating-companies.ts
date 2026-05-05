import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';
import { mandatingCompanySchema } from '../schemas/mandating-company';
import { logAudit } from '../audit';

type MandatingCompany = {
  id: number;
  name: string;
  address: string | null;
  legal_address: string | null;
  operational_address: string | null;
  city: string | null;
  province: string | null;
  email: string | null;
  phone: string | null;
  piva: string | null;
  pec: string | null;
  unique_code: string | null;
  commission_rate: number | null;
  budget: number | null;
  notes: string | null;
};

type CompanyBrand = {
  id: number;
  mandating_company_id: number;
  name: string;
};

type BrandLine = {
  id: number;
  brand_id: number;
  name: string;
};

export async function mandatingCompanyRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/mandating-companies', { preHandler: [app.authenticate] }, async (request) => {
    return query<MandatingCompany>(
      `SELECT id, name, address, legal_address, operational_address, city, province, email, phone, piva, pec, unique_code, commission_rate, budget, notes
       FROM mandating_companies
       WHERE user_id = $1
       ORDER BY id DESC`,
      [userId(request)]
    );
  });

  app.post('/mandating-companies', { preHandler: [app.authenticate] }, async (request) => {
    const payload = mandatingCompanySchema.parse(request.body);
    try {
      const rows = await query<MandatingCompany>(
        `INSERT INTO mandating_companies (user_id, name, address, legal_address, operational_address, city, province, email, phone, piva, pec, unique_code, commission_rate, budget, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING id, name, address, legal_address, operational_address, city, province, email, phone, piva, pec, unique_code, commission_rate, budget, notes`,
        [
          userId(request),
          payload.name,
          payload.address || null,
          payload.legal_address || null,
          payload.operational_address || null,
          payload.city || null,
          payload.province || null,
          payload.email || null,
          payload.phone || null,
          payload.piva || null,
          payload.pec || null,
          payload.unique_code || null,
          payload.commission_rate ? Number(payload.commission_rate) : null,
          payload.budget ? Number(payload.budget) : null,
          payload.notes || null,
        ]
      );
      await logAudit({
        userId: userId(request),
        action: 'MANDATING_COMPANY_CREATE',
        entity: 'mandating_company',
        entityId: rows[0]?.id,
        ip: request.ip,
      });
      return rows[0];
    } catch (err) {
      const e = err as { code?: string };
      if (e.code === '23505') {
        return request.server.httpErrors.badRequest('Azienda mandante già presente');
      }
      throw err;
    }
  });

  app.put('/mandating-companies/:id', { preHandler: [app.authenticate] }, async (request) => {
    const payload = mandatingCompanySchema.parse(request.body);
    const id = Number((request.params as { id: string }).id);
    const rows = await query<MandatingCompany>(
      `UPDATE mandating_companies
       SET name = $1,
           address = $2,
           legal_address = $3,
           operational_address = $4,
           city = $5,
           province = $6,
           email = $7,
           phone = $8,
           piva = $9,
           pec = $10,
           unique_code = $11,
           commission_rate = $12,
           budget = $13,
           notes = $14
       WHERE id = $15 AND user_id = $16
       RETURNING id, name, address, legal_address, operational_address, city, province, email, phone, piva, pec, unique_code, commission_rate, budget, notes`,
      [
        payload.name,
        payload.address || null,
        payload.legal_address || null,
        payload.operational_address || null,
        payload.city || null,
        payload.province || null,
        payload.email || null,
        payload.phone || null,
        payload.piva || null,
        payload.pec || null,
        payload.unique_code || null,
        payload.commission_rate ? Number(payload.commission_rate) : null,
        payload.budget ? Number(payload.budget) : null,
        payload.notes || null,
        id,
        userId(request),
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'MANDATING_COMPANY_UPDATE',
      entity: 'mandating_company',
      entityId: rows[0]?.id || id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/mandating-companies/:id', { preHandler: [app.authenticate] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    await query('DELETE FROM mandating_companies WHERE id=$1 AND user_id=$2', [id, userId(request)]);
    await logAudit({
      userId: userId(request),
      action: 'MANDATING_COMPANY_DELETE',
      entity: 'mandating_company',
      entityId: id,
      ip: request.ip,
    });
    return { ok: true };
  });

  app.get('/mandating-companies/:id/brands', { preHandler: [app.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const owner = await query<{ id: number }>(
      'SELECT id FROM mandating_companies WHERE id = $1 AND user_id = $2',
      [id, userId(request)]
    );
    if (owner.length === 0) return reply.notFound('Azienda non trovata');
    return query<CompanyBrand>(
      `SELECT id, mandating_company_id, name
       FROM mandating_company_brands
       WHERE mandating_company_id = $1
       ORDER BY name`,
      [id]
    );
  });

  app.post('/mandating-companies/:id/brands', { preHandler: [app.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const body = request.body as { name?: string };
    const name = String(body?.name || '').trim();
    if (!name) return reply.badRequest('Inserisci un nome marchio valido');
    const owner = await query<{ id: number }>(
      'SELECT id FROM mandating_companies WHERE id = $1 AND user_id = $2',
      [id, userId(request)]
    );
    if (owner.length === 0) return reply.notFound('Azienda non trovata');
    const rows = await query<CompanyBrand>(
      `INSERT INTO mandating_company_brands (mandating_company_id, name)
       VALUES ($1, $2)
       ON CONFLICT (mandating_company_id, name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id, mandating_company_id, name`,
      [id, name]
    );
    await logAudit({
      userId: userId(request),
      action: 'MANDATING_COMPANY_BRAND_CREATE',
      entity: 'mandating_company_brand',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.put('/mandating-companies/:id/brands/:brandId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const brandId = Number((request.params as { brandId: string }).brandId);
    const body = request.body as { name?: string };
    const name = String(body?.name || '').trim();
    if (!name) return reply.badRequest('Inserisci un nome marchio valido');
    const owner = await query<{ id: number }>(
      'SELECT id FROM mandating_companies WHERE id = $1 AND user_id = $2',
      [id, userId(request)]
    );
    if (owner.length === 0) return reply.notFound('Azienda non trovata');
    const rows = await query<CompanyBrand>(
      `UPDATE mandating_company_brands
       SET name = $1
       WHERE id = $2 AND mandating_company_id = $3
       RETURNING id, mandating_company_id, name`,
      [name, brandId, id]
    );
    await logAudit({
      userId: userId(request),
      action: 'MANDATING_COMPANY_BRAND_UPDATE',
      entity: 'mandating_company_brand',
      entityId: rows[0]?.id || brandId,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/mandating-companies/:id/brands/:brandId', { preHandler: [app.authenticate] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    const brandId = Number((request.params as { brandId: string }).brandId);
    await query('DELETE FROM mandating_company_brands WHERE id = $1 AND mandating_company_id = $2', [brandId, id]);
    await logAudit({
      userId: userId(request),
      action: 'MANDATING_COMPANY_BRAND_DELETE',
      entity: 'mandating_company_brand',
      entityId: brandId,
      ip: request.ip,
    });
    return { ok: true };
  });

  app.get('/mandating-companies/brands/:brandId/lines', { preHandler: [app.authenticate] }, async (request, reply) => {
    const brandId = Number((request.params as { brandId: string }).brandId);
    const owner = await query<{ id: number }>(
      `SELECT b.id
       FROM mandating_company_brands b
       JOIN mandating_companies mc ON mc.id = b.mandating_company_id
       WHERE b.id = $1 AND mc.user_id = $2`,
      [brandId, userId(request)]
    );
    if (owner.length === 0) return reply.notFound('Marchio non trovato');
    return query<BrandLine>(
      `SELECT id, brand_id, name
       FROM mandating_company_lines
       WHERE brand_id = $1
       ORDER BY name`,
      [brandId]
    );
  });

  app.post('/mandating-companies/brands/:brandId/lines', { preHandler: [app.authenticate] }, async (request, reply) => {
    const brandId = Number((request.params as { brandId: string }).brandId);
    const body = request.body as { name?: string };
    const name = String(body?.name || '').trim();
    if (!name) return reply.badRequest('Inserisci un nome linea valido');
    const owner = await query<{ id: number }>(
      `SELECT b.id
       FROM mandating_company_brands b
       JOIN mandating_companies mc ON mc.id = b.mandating_company_id
       WHERE b.id = $1 AND mc.user_id = $2`,
      [brandId, userId(request)]
    );
    if (owner.length === 0) return reply.notFound('Marchio non trovato');
    const rows = await query<BrandLine>(
      `INSERT INTO mandating_company_lines (brand_id, name)
       VALUES ($1, $2)
       ON CONFLICT (brand_id, name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id, brand_id, name`,
      [brandId, name]
    );
    await logAudit({
      userId: userId(request),
      action: 'MANDATING_COMPANY_LINE_CREATE',
      entity: 'mandating_company_line',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.put('/mandating-companies/brands/:brandId/lines/:lineId', { preHandler: [app.authenticate] }, async (request, reply) => {
    const brandId = Number((request.params as { brandId: string }).brandId);
    const lineId = Number((request.params as { lineId: string }).lineId);
    const body = request.body as { name?: string };
    const name = String(body?.name || '').trim();
    if (!name) return reply.badRequest('Inserisci un nome linea valido');
    const owner = await query<{ id: number }>(
      `SELECT b.id
       FROM mandating_company_brands b
       JOIN mandating_companies mc ON mc.id = b.mandating_company_id
       WHERE b.id = $1 AND mc.user_id = $2`,
      [brandId, userId(request)]
    );
    if (owner.length === 0) return reply.notFound('Marchio non trovato');
    const rows = await query<BrandLine>(
      `UPDATE mandating_company_lines
       SET name = $1
       WHERE id = $2 AND brand_id = $3
       RETURNING id, brand_id, name`,
      [name, lineId, brandId]
    );
    await logAudit({
      userId: userId(request),
      action: 'MANDATING_COMPANY_LINE_UPDATE',
      entity: 'mandating_company_line',
      entityId: rows[0]?.id || lineId,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/mandating-companies/brands/:brandId/lines/:lineId', { preHandler: [app.authenticate] }, async (request) => {
    const brandId = Number((request.params as { brandId: string }).brandId);
    const lineId = Number((request.params as { lineId: string }).lineId);
    await query('DELETE FROM mandating_company_lines WHERE id = $1 AND brand_id = $2', [lineId, brandId]);
    await logAudit({
      userId: userId(request),
      action: 'MANDATING_COMPANY_LINE_DELETE',
      entity: 'mandating_company_line',
      entityId: lineId,
      ip: request.ip,
    });
    return { ok: true };
  });
}
