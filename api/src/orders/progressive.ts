import { query } from '../db';

export async function nextProgressiveNumber(userId: number) {
  const rows = await query<{ next_number: number }>(
    `SELECT COALESCE(MAX(progressive_number), 0)::int + 1 AS next_number
     FROM orders
     WHERE user_id = $1`,
    [userId]
  );
  return Number(rows[0]?.next_number || 1);
}

export async function resequenceOrders(userId: number) {
  await query(
    `WITH ranked AS (
       SELECT id, ROW_NUMBER() OVER (ORDER BY progressive_number ASC, id ASC) AS rn
       FROM orders
       WHERE user_id = $1
     )
     UPDATE orders
     SET progressive_number = ranked.rn
     FROM ranked
     WHERE orders.id = ranked.id
       AND orders.user_id = $1`,
    [userId]
  );

  const rows = await query<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM orders WHERE user_id = $1',
    [userId]
  );
  const count = Number(rows[0]?.count || 0);

  if (count === 0) {
    await query(`SELECT setval('orders_progressive_seq', 1, false)`);
    return;
  }

  const maxRows = await query<{ max: number }>(
    'SELECT COALESCE(MAX(progressive_number), 0)::int AS max FROM orders',
    []
  );
  const max = Number(maxRows[0]?.max || count);
  await query(`SELECT setval('orders_progressive_seq', $1, true)`, [max]);
}
