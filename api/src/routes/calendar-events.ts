import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';
import { calendarEventSchema } from '../schemas/calendar-event';
import { logAudit } from '../audit';

type CalendarEventRow = {
  id: number;
  customer_id: number | null;
  agent_id: number | null;
  customer: string | null;
  agent_name: string | null;
  title: string;
  start_at: string;
  end_at: string;
  location: string | null;
  notes: string | null;
};

type OwnerRow = { id: number };

export async function calendarEventRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/calendar-events', { preHandler: [app.authenticate] }, async (request) => {
    const { start, end } = request.query as { start?: string; end?: string };
    const uid = userId(request);
    if (start && end) {
      return query<CalendarEventRow>(
        `SELECT e.id, e.customer_id, e.agent_id, c.name AS customer, a.name AS agent_name, e.title, e.start_at, e.end_at, e.location, e.notes
         FROM calendar_events e
         LEFT JOIN customers c ON c.id = e.customer_id AND c.user_id = $1
         LEFT JOIN agents a ON a.id = e.agent_id AND a.user_id = $1
         WHERE e.user_id = $1 AND e.start_at < $2 AND e.end_at >= $3
         ORDER BY e.start_at ASC`,
        [uid, end, start]
      );
    }
    return query<CalendarEventRow>(
      `SELECT e.id, e.customer_id, e.agent_id, c.name AS customer, a.name AS agent_name, e.title, e.start_at, e.end_at, e.location, e.notes
       FROM calendar_events e
       LEFT JOIN customers c ON c.id = e.customer_id AND c.user_id = $1
       LEFT JOIN agents a ON a.id = e.agent_id AND a.user_id = $1
       WHERE e.user_id = $1
       ORDER BY e.start_at ASC`,
      [uid]
    );
  });

  app.post('/calendar-events', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = calendarEventSchema.parse(request.body);
    if (payload.customer_id) {
      const ownerCustomer = await query<OwnerRow>(
        'SELECT id FROM customers WHERE id = $1 AND user_id = $2',
        [payload.customer_id, userId(request)]
      );
      if (ownerCustomer.length === 0) return reply.badRequest('Cliente non valido');
    }
    if (payload.agent_id) {
      const ownerAgent = await query<OwnerRow>(
        'SELECT id FROM agents WHERE id = $1 AND user_id = $2',
        [payload.agent_id, userId(request)]
      );
      if (ownerAgent.length === 0) return reply.badRequest('Agente non valido');
    }

    const rows = await query<CalendarEventRow>(
      `INSERT INTO calendar_events (user_id, customer_id, agent_id, title, start_at, end_at, location, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, customer_id, agent_id, title, start_at, end_at, location, notes`,
      [
        userId(request),
        payload.customer_id || null,
        payload.agent_id || null,
        payload.title,
        payload.start_at,
        payload.end_at,
        payload.location || null,
        payload.notes || null,
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'CALENDAR_EVENT_CREATE',
      entity: 'calendar_event',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.put('/calendar-events/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const payload = calendarEventSchema.parse(request.body);
    const id = Number((request.params as { id: string }).id);
    if (payload.customer_id) {
      const ownerCustomer = await query<OwnerRow>(
        'SELECT id FROM customers WHERE id = $1 AND user_id = $2',
        [payload.customer_id, userId(request)]
      );
      if (ownerCustomer.length === 0) return reply.badRequest('Cliente non valido');
    }
    if (payload.agent_id) {
      const ownerAgent = await query<OwnerRow>(
        'SELECT id FROM agents WHERE id = $1 AND user_id = $2',
        [payload.agent_id, userId(request)]
      );
      if (ownerAgent.length === 0) return reply.badRequest('Agente non valido');
    }

    const rows = await query<CalendarEventRow>(
      `UPDATE calendar_events
       SET customer_id=$1, agent_id=$2, title=$3, start_at=$4, end_at=$5, location=$6, notes=$7
       WHERE id=$8 AND user_id=$9
       RETURNING id, customer_id, agent_id, title, start_at, end_at, location, notes`,
      [
        payload.customer_id || null,
        payload.agent_id || null,
        payload.title,
        payload.start_at,
        payload.end_at,
        payload.location || null,
        payload.notes || null,
        id,
        userId(request),
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'CALENDAR_EVENT_UPDATE',
      entity: 'calendar_event',
      entityId: rows[0]?.id || id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/calendar-events/:id', { preHandler: [app.authenticate] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    await query('DELETE FROM calendar_events WHERE id=$1 AND user_id=$2', [id, userId(request)]);
    await logAudit({
      userId: userId(request),
      action: 'CALENDAR_EVENT_DELETE',
      entity: 'calendar_event',
      entityId: id,
      ip: request.ip,
    });
    return { ok: true };
  });
}
