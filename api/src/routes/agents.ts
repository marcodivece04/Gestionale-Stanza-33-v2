import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';
import { agentSchema } from '../schemas/agent';
import { logAudit } from '../audit';

type AgentRow = {
  id: number;
  name: string;
  last_name: string | null;
  commission_percent: number | null;
  email: string | null;
  phone: string | null;
};

export async function agentRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/agents', { preHandler: [app.authenticate] }, async (request) => {
    return query<AgentRow>(
      `SELECT id, name, last_name, commission_percent, email, phone
       FROM agents
       WHERE user_id = $1
       ORDER BY name`,
      [userId(request)]
    );
  });

  app.post('/agents', { preHandler: [app.authenticate] }, async (request) => {
    const payload = agentSchema.parse(request.body);
    const rows = await query<AgentRow>(
      `INSERT INTO agents (user_id, name, last_name, commission_percent, email, phone)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, last_name, commission_percent, email, phone`,
      [
        userId(request),
        payload.name,
        payload.last_name || null,
        payload.commission_percent !== '' ? Number(payload.commission_percent) : null,
        payload.email || null,
        payload.phone || null,
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'AGENT_CREATE',
      entity: 'agent',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.put('/agents/:id', { preHandler: [app.authenticate] }, async (request) => {
    const payload = agentSchema.parse(request.body);
    const id = Number((request.params as { id: string }).id);
    const rows = await query<AgentRow>(
      `UPDATE agents
       SET name=$1, last_name=$2, commission_percent=$3, email=$4, phone=$5
       WHERE id=$6 AND user_id=$7
       RETURNING id, name, last_name, commission_percent, email, phone`,
      [
        payload.name,
        payload.last_name || null,
        payload.commission_percent !== '' ? Number(payload.commission_percent) : null,
        payload.email || null,
        payload.phone || null,
        id,
        userId(request),
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'AGENT_UPDATE',
      entity: 'agent',
      entityId: rows[0]?.id || id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/agents/:id', { preHandler: [app.authenticate] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    await query('DELETE FROM agents WHERE id=$1 AND user_id=$2', [id, userId(request)]);
    await logAudit({
      userId: userId(request),
      action: 'AGENT_DELETE',
      entity: 'agent',
      entityId: id,
      ip: request.ip,
    });
    return { ok: true };
  });
}
