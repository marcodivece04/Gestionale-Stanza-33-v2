import { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query } from '../db';
import { logAudit } from '../audit';

const seasonSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(8)
    .regex(/^[A-Za-z0-9]+$/)
    .transform((value) => value.toUpperCase()),
  description: z.string().trim().max(120).optional().default(''),
});

type SeasonRow = {
  id: number;
  code: string;
  description: string | null;
  created_at: string;
};

export async function seasonRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/seasons', { preHandler: [app.authenticate] }, async (request) => {
    return query<SeasonRow>(
      `SELECT id, code, description, created_at
       FROM seasons
       WHERE user_id = $1
       ORDER BY code ASC`,
      [userId(request)]
    );
  });

  app.post('/seasons', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = seasonSchema.parse(request.body);
    const existing = await query<{ id: number }>(
      'SELECT id FROM seasons WHERE user_id = $1 AND code = $2',
      [userId(request), payload.code]
    );
    if (existing.length > 0) return reply.badRequest('Stagione già presente');

    const rows = await query<SeasonRow>(
      `INSERT INTO seasons (user_id, code, description)
       VALUES ($1, $2, $3)
       RETURNING id, code, description, created_at`,
      [userId(request), payload.code, payload.description || null]
    );
    await logAudit({
      userId: userId(request),
      action: 'SEASON_CREATE',
      entity: 'season',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });
}
