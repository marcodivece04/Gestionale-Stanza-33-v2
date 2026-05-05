import { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query } from '../db';
import { importIncoming } from '../sdi/service';
import { MockSdiProvider } from '../sdi/mock-provider';

const testSchema = z.object({
  source_id: z.string().min(1),
  xml: z.string().min(1),
});

export async function sdiRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;
  const provider = new MockSdiProvider();

  app.get('/sdi/imports', { preHandler: [app.authenticate] }, async (request) => {
    const rows = await query(
      `SELECT id, provider, source_id, status, message, created_at, received_at
       FROM sdi_imports
       WHERE user_id=$1
       ORDER BY created_at DESC
       LIMIT 100`,
      [userId(request)]
    );
    return rows;
  });

  app.post('/sdi/imports/test', { preHandler: [app.authenticate] }, async (request) => {
    const payload = testSchema.parse(request.body);
    await importIncoming(userId(request), provider, {
      sourceId: payload.source_id,
      xml: payload.xml,
    });
    return { ok: true };
  });
}