import { FastifyInstance, FastifyRequest } from 'fastify';
import { query } from '../db';

function formatDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function normalizeSeasonKey(value?: string) {
  const raw = String(value || '').trim().toUpperCase();
  return raw === 'SS' ? 'SS' : 'FW';
}

export async function dashboardRoutes(app: FastifyInstance) {
  const userId = (request: FastifyRequest) => request.user.sub;

  app.get('/dashboard/summary', { preHandler: [app.authenticate] }, async (request) => {
    const { season, year } = request.query as { season?: string; year?: string };
    const yearNum = Number(year || new Date().getFullYear());
    const seasonKey = normalizeSeasonKey(season);
    const seasonCode = `${seasonKey}${String(yearNum).slice(-2)}`;
    const startYear = `${yearNum}-01-01`;
    const endYear = formatDate(new Date(yearNum + 1, 0, 1));
    const uid = userId(request);

    const [invoicesMonth] = await query<{ count: number; total: number }>(
      `SELECT COUNT(*)::int AS count,
              COALESCE(SUM(o.total * COALESCE(a.commission_percent, mc.commission_rate, 0) / 100.0), 0) AS total
       FROM orders o
       LEFT JOIN mandating_companies mc ON mc.id = o.mandating_company_id AND mc.user_id = $1
       LEFT JOIN agents a ON a.id = o.agent_id AND a.user_id = $1
       WHERE o.user_id = $1 AND upper(COALESCE(o.season, '')) = $2`,
      [uid, seasonCode]
    );

    const [invoicesYear] = await query<{ count: number; total: number }>(
      `SELECT COUNT(*)::int AS count,
              COALESCE(SUM(o.total * COALESCE(a.commission_percent, mc.commission_rate, 0) / 100.0), 0) AS total
       FROM orders o
       LEFT JOIN mandating_companies mc ON mc.id = o.mandating_company_id AND mc.user_id = $1
       LEFT JOIN agents a ON a.id = o.agent_id AND a.user_id = $1
       WHERE o.user_id = $1 AND EXTRACT(YEAR FROM o.date) = $2`,
      [uid, yearNum]
    );

    const [invoicesPending] = await query<{ count: number; total: number }>(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(total), 0) AS total
       FROM orders
       WHERE user_id = $1 AND status != 'CLOSED' AND upper(COALESCE(season, '')) = $2`,
      [uid, seasonCode]
    );

    const [expensesMonth] = await query<{ count: number; total: number }>(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(amount), 0) AS total
       FROM expenses
       WHERE user_id = $1 AND date >= $2 AND date < $3`,
      [uid, startYear, endYear]
    );

    const topCustomers = await query<{ customer: string; total: number }>(
      `SELECT c.name AS customer, COALESCE(SUM(o.total), 0) AS total
       FROM orders o
       JOIN customers c ON c.id = o.customer_id AND c.user_id = $1
       WHERE o.user_id = $1 AND EXTRACT(YEAR FROM o.date) = $2
       GROUP BY c.name
       ORDER BY total DESC
       LIMIT 5`,
      [uid, yearNum]
    );

    const mandatesByCustomer = await query<{ customer: string; total: number }>(
      `SELECT mc.name AS customer, COALESCE(SUM(o.total), 0) AS total
       FROM orders o
       JOIN mandating_companies mc ON mc.id = o.mandating_company_id AND mc.user_id = $1
       WHERE o.user_id = $1 AND EXTRACT(YEAR FROM o.date) = $2
       GROUP BY mc.name
       ORDER BY total DESC
       LIMIT 5`,
      [uid, yearNum]
    );

    const monthlyTotals = await query<{ month: number; total: number }>(
      `SELECT EXTRACT(MONTH FROM date)::int AS month, COALESCE(SUM(total), 0) AS total
       FROM orders
       WHERE user_id = $1 AND EXTRACT(YEAR FROM date) = $2
       GROUP BY EXTRACT(MONTH FROM date)
       ORDER BY month`,
      [uid, yearNum]
    );

    const donut = await query<{ status: string; total: number }>(
      `SELECT status, COALESCE(SUM(total), 0) AS total
       FROM orders
       WHERE user_id = $1 AND EXTRACT(YEAR FROM date) = $2
       GROUP BY status`,
      [uid, yearNum]
    );

    const overdue = await query<{ customer: string; total: number; date: string }>(
      `SELECT c.name AS customer, o.total, o.date
       FROM orders o
       JOIN customers c ON c.id = o.customer_id AND c.user_id = $1
       WHERE o.user_id = $1 AND o.status != 'CLOSED'
       ORDER BY o.date ASC
       LIMIT 5`,
      [uid]
    );

    const overdueWithDays = overdue.map((row) => {
      const days = Math.max(0, Math.floor((Date.now() - new Date(row.date).getTime()) / 86400000));
      return { ...row, days };
    });

    const [todayEvents] = await query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM calendar_events
       WHERE user_id = $1 AND start_at::date = CURRENT_DATE`,
      [uid]
    );

    const upcomingEvents = await query<{ id: number; title: string; start_at: string; end_at: string; customer: string | null }>(
      `SELECT e.id, e.title, e.start_at, e.end_at, c.name AS customer
       FROM calendar_events e
       LEFT JOIN customers c ON c.id = e.customer_id AND c.user_id = $1
       WHERE e.user_id = $1 AND e.start_at >= NOW() AND e.start_at < NOW() + INTERVAL '7 days'
       ORDER BY e.start_at ASC
       LIMIT 5`,
      [uid]
    );

    const normalizeCountTotal = (row: { count: number; total: number }) => ({
      count: Number(row.count || 0),
      total: Number(row.total || 0),
    });

    return {
      invoicesMonth: normalizeCountTotal(invoicesMonth),
      invoicesYear: normalizeCountTotal(invoicesYear),
      invoicesPending: normalizeCountTotal(invoicesPending),
      expensesMonth: normalizeCountTotal(expensesMonth),
      topCustomers: topCustomers.map((row) => ({ ...row, total: Number(row.total || 0) })),
      mandatesByCustomer: mandatesByCustomer.map((row) => ({ ...row, total: Number(row.total || 0) })),
      monthlyTotals: monthlyTotals.map((row) => ({ ...row, total: Number(row.total || 0) })),
      donut: donut.map((row) => ({ ...row, total: Number(row.total || 0) })),
      overdue: overdueWithDays.map((row) => ({ ...row, total: Number(row.total || 0) })),
      todayEvents: Number(todayEvents?.count || 0),
      upcomingEvents,
    };
  });
}
