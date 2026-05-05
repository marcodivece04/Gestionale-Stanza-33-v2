import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';
import { expenseSchema, expenseUpdateSchema } from '../schemas/expense';
import { logAudit } from '../audit';

type Expense = {
  id: number;
  date: string;
  amount: number;
  category: string;
  note: string | null;
  agent_id: number | null;
  agent_name?: string | null;
};

export async function expenseRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/expenses', { preHandler: [app.authenticate] }, async (request) => {
    return query<Expense>(
      `SELECT e.*, a.name || ' ' || COALESCE(a.last_name, '') AS agent_name
       FROM expenses e
       LEFT JOIN agents a ON a.id = e.agent_id AND a.user_id = $1
       WHERE e.user_id = $1
       ORDER BY e.date DESC`,
      [userId(request)]
    );
  });

  app.post('/expenses', { preHandler: [app.authenticate] }, async (request) => {
    const payload = expenseSchema.parse(request.body);
    if (payload.agent_id) {
      const agent = await query<{ id: number }>(
        'SELECT id FROM agents WHERE id = $1 AND user_id = $2',
        [payload.agent_id, userId(request)]
      );
      if (agent.length === 0) {
        return request.server.httpErrors.badRequest('Agente non valido');
      }
    }
    const rows = await query<Expense>(
      `INSERT INTO expenses (user_id, date, amount, category, note, agent_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        userId(request),
        payload.date,
        payload.amount,
        payload.category,
        payload.note || null,
        payload.agent_id || null,
      ]
    );
    await logAudit({
      userId: userId(request),
      action: 'EXPENSE_CREATE',
      entity: 'expense',
      entityId: rows[0]?.id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.put('/expenses/:id', { preHandler: [app.authenticate] }, async (request) => {
    const payload = expenseUpdateSchema.parse(request.body);
    const id = Number((request.params as { id: string }).id);
    if (payload.agent_id) {
      const agent = await query<{ id: number }>(
        'SELECT id FROM agents WHERE id = $1 AND user_id = $2',
        [payload.agent_id, userId(request)]
      );
      if (agent.length === 0) {
        return request.server.httpErrors.badRequest('Agente non valido');
      }
    }
    const existing = await query<Expense>(
      'SELECT * FROM expenses WHERE id=$1 AND user_id=$2',
      [id, userId(request)]
    );
    const current = existing[0];
    const rows = await query<Expense>(
      `UPDATE expenses
       SET date=$1, amount=$2, category=$3, note=$4, agent_id=$5
       WHERE id=$6 AND user_id=$7
       RETURNING *`,
      [
        payload.date,
        payload.amount,
        payload.category,
        payload.note || null,
        payload.agent_id || null,
        id,
        userId(request),
      ]
    );

    if (payload.createRule && payload.ruleText && current?.category && current.category !== payload.category) {
      const pattern = payload.ruleText.trim().toLowerCase();
      if (pattern.length >= 3) {
        const existingRule = await query<{ id: number }>(
          `SELECT id FROM expense_category_rules WHERE user_id=$1 AND pattern=$2 AND category=$3`,
          [userId(request), pattern, payload.category]
        );
        if (existingRule.length === 0) {
          await query(
            `INSERT INTO expense_category_rules (user_id, pattern, category) VALUES ($1, $2, $3)`,
            [userId(request), pattern, payload.category]
          );
        }
      }
    }

    await logAudit({
      userId: userId(request),
      action: 'EXPENSE_UPDATE',
      entity: 'expense',
      entityId: rows[0]?.id || id,
      ip: request.ip,
    });
    return rows[0];
  });

  app.delete('/expenses/:id', { preHandler: [app.authenticate] }, async (request) => {
    const id = Number((request.params as { id: string }).id);
    await query('DELETE FROM expenses WHERE id=$1 AND user_id=$2', [id, userId(request)]);
    await logAudit({
      userId: userId(request),
      action: 'EXPENSE_DELETE',
      entity: 'expense',
      entityId: id,
      ip: request.ip,
    });
    return { ok: true };
  });
}
