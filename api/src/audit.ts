import { query } from './db';

export async function logAudit(params: {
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
