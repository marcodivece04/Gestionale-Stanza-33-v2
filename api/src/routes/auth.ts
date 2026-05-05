import { FastifyInstance } from 'fastify';
import { query } from '../db';
import { hashPassword, verifyPassword } from '../auth';
import { loginSchema, registerSchema } from '../schemas/auth';

type UserRow = {
  id: number;
  email: string;
  password_hash: string;
  role?: string | null;
  failed_login_count?: number | null;
  locked_until?: string | null;
};

type AuthBody = {
  email: string;
  password: string;
  privacy_accepted?: boolean;
};

export async function authRoutes(app: FastifyInstance) {
  const MAX_FAILED = 5;
  const LOCK_MINUTES = 10;
  const PRIVACY_VERSION = 'v1';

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

  app.post('/auth/register', { preHandler: [app.authenticate] }, async (request, reply) => {
    const role = (request.user as { role?: string })?.role || 'user';
    if (role !== 'admin') {
      return reply.forbidden('Registrazione consentita solo all’amministratore.');
    }
    const payload = registerSchema.parse(request.body) as AuthBody;
    const existing = await query<UserRow>('SELECT id FROM users WHERE email = $1', [payload.email]);
    if (existing.length > 0) {
      return reply.badRequest('Email già registrata');
    }

    const hash = await hashPassword(payload.password);
    const rows = await query<UserRow>(
      `INSERT INTO users (email, password_hash, role, privacy_accepted_at, privacy_version)
       VALUES ($1, $2, 'user', NOW(), $3)
       RETURNING id, email, password_hash, role`,
      [payload.email, hash, PRIVACY_VERSION]
    );

    const user = rows[0];
    await logAudit({
      userId: user.id,
      action: 'REGISTER',
      entity: 'user',
      entityId: user.id,
      ip: request.ip,
    });
    const token = await app.jwt.sign({ sub: user.id, email: user.email, role: user.role || 'user' });
    return { token, user: { id: user.id, email: user.email, role: user.role || 'user' } };
  });

  app.post('/auth/login', async (request, reply) => {
    const payload = loginSchema.parse(request.body) as AuthBody;
    const rows = await query<UserRow>(
      'SELECT id, email, password_hash, role, failed_login_count, locked_until FROM users WHERE email = $1',
      [payload.email]
    );
    if (rows.length === 0) return reply.unauthorized('Credenziali non valide');

    const user = rows[0];
    const now = new Date();
    if (user.locked_until) {
      const lockedUntil = new Date(user.locked_until);
      if (lockedUntil > now) {
        await logAudit({
          userId: user.id,
          action: 'LOGIN_LOCKED',
          entity: 'user',
          entityId: user.id,
          ip: request.ip,
        });
        return reply.tooManyRequests('Account temporaneamente bloccato per troppi tentativi.');
      }
      await query(
        'UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1',
        [user.id]
      );
    }
    const ok = await verifyPassword(payload.password, user.password_hash);
    if (!ok) {
      const failed = Number(user.failed_login_count || 0) + 1;
      const lockUntil = failed >= MAX_FAILED
        ? new Date(now.getTime() + LOCK_MINUTES * 60 * 1000)
        : null;
      await query(
        'UPDATE users SET failed_login_count = $1, locked_until = $2 WHERE id = $3',
        [failed, lockUntil, user.id]
      );
      await logAudit({
        userId: user.id,
        action: 'LOGIN_FAILED',
        entity: 'user',
        entityId: user.id,
        ip: request.ip,
        metadata: { failed },
      });
      if (lockUntil) {
        return reply.tooManyRequests('Account temporaneamente bloccato per troppi tentativi.');
      }
      const remaining = Math.max(0, MAX_FAILED - failed);
      return reply.unauthorized(`Credenziali non valide. Tentativi rimasti: ${remaining}`);
    }

    await query(
      'UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1',
      [user.id]
    );
    await logAudit({
      userId: user.id,
      action: 'LOGIN',
      entity: 'user',
      entityId: user.id,
      ip: request.ip,
    });
    const token = await app.jwt.sign({ sub: user.id, email: user.email, role: user.role || 'user' });
    return { token, user: { id: user.id, email: user.email, role: user.role || 'user' } };
  });
}
