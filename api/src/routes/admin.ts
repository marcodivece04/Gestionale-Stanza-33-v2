import { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query } from '../db';
import { hashPassword } from '../auth';
import { passwordPolicy } from '../schemas/auth';

type UserRow = { id: number; email: string; role: string | null; subscription_status?: string | null };

const resetSchema = z.object({
  email: z.string().email(),
  password: passwordPolicy,
});

export async function adminRoutes(app: FastifyInstance) {
  const requireAdmin = async (request: FastifyRequest, reply: any) => {
    const role = (request.user as { role?: string })?.role || 'user';
    if (role !== 'admin') {
      return reply.forbidden('Non autorizzato');
    }
  };

  async function logAudit(params: {
    userId: number | null;
    action: string;
    entity?: string | null;
    entityId?: number | null;
    ip?: string | null;
    metadata?: Record<string, unknown>;
  }) {
    await query(
      `INSERT INTO audit_logs (user_id, action, entity, entity_id, ip, metadata)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        params.userId,
        params.action,
        params.entity || null,
        params.entityId || null,
        params.ip || null,
        params.metadata ? JSON.stringify(params.metadata) : null,
      ]
    );
  }

  function maskEmail(email: string) {
    const [name, domain] = email.split('@');
    if (!name || !domain) return email;
    const head = name.slice(0, 2);
    const masked = `${head}${'*'.repeat(Math.max(1, name.length - 2))}`;
    return `${masked}@${domain}`;
  }

  app.get('/admin/users', { preHandler: [app.authenticate, requireAdmin] }, async (request) => {
    const rows = await query<UserRow & { created_at: string }>(
      'SELECT id, email, role, created_at, subscription_status FROM users ORDER BY id ASC'
    );
    await logAudit({
      userId: (request.user as { sub?: number })?.sub || null,
      action: 'ADMIN_LIST_USERS',
      entity: 'user',
      ip: request.ip,
    });
    return rows.map((row) => ({
      id: row.id,
      email: maskEmail(row.email),
      role: row.role || 'user',
      subscription_status: row.subscription_status || 'active',
      created_at: row.created_at,
    }));
  });

  app.get('/admin/audit-logs', { preHandler: [app.authenticate, requireAdmin] }, async (request) => {
    const rows = await query<{
      id: number;
      user_id: number | null;
      action: string;
      entity: string | null;
      entity_id: number | null;
      ip: string | null;
      metadata: unknown | null;
      created_at: string;
    }>(
      `SELECT id, user_id, action, entity, entity_id, ip, metadata, created_at
       FROM audit_logs
       ORDER BY created_at DESC
       LIMIT 200`
    );
    await logAudit({
      userId: (request.user as { sub?: number })?.sub || null,
      action: 'ADMIN_VIEW_AUDIT',
      entity: 'audit_logs',
      ip: request.ip,
    });
    return rows;
  });

  app.post('/admin/reset-password', { preHandler: [app.authenticate, requireAdmin] }, async (request, reply) => {
    const payload = resetSchema.parse(request.body);
    const rows = await query<UserRow>(
      'SELECT id, email, role FROM users WHERE email = $1',
      [payload.email]
    );
    if (rows.length === 0) return reply.notFound('Utente non trovato');

    const user = rows[0];
    const hash = await hashPassword(payload.password);
    await query(
      'UPDATE users SET password_hash = $1, failed_login_count = 0, locked_until = NULL WHERE id = $2',
      [hash, user.id]
    );

    await logAudit({
      userId: (request.user as { sub?: number })?.sub || null,
      action: 'ADMIN_RESET_PASSWORD',
      entity: 'user',
      entityId: user.id,
      ip: request.ip,
      metadata: { email: user.email },
    });

    return { ok: true };
  });
}
