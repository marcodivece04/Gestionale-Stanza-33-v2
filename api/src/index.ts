import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import sensible from '@fastify/sensible';
import { env } from './config';
import { query } from './db';
import { authRoutes } from './routes/auth';
import { adminRoutes } from './routes/admin';
import { agentRoutes } from './routes/agents';
import { customerRoutes } from './routes/customers';
import { invoiceRoutes } from './routes/invoices';
import { expenseRoutes } from './routes/expenses';
import { mandateRoutes } from './routes/mandates';
import { mandatingCompanyRoutes } from './routes/mandating-companies';
import { orderRoutes } from './routes/orders';
import { orderImportRoutes } from './routes/order-imports';
import { seasonRoutes } from './routes/seasons';
import { settingRoutes } from './routes/settings';
import { dashboardRoutes } from './routes/dashboard';
import { calendarEventRoutes } from './routes/calendar-events';
import { sdiRoutes } from './routes/sdi';
import { MockSdiProvider } from './sdi/mock-provider';
import { runSdiSync } from './sdi/service';
import { startOrderImports } from './orders/service';

const app = Fastify({ logger: true });

app.register(sensible);
const allowedOrigins = env.CORS_ORIGIN.split(',')
  .map((value) => value.trim())
  .filter(Boolean);

app.register(cors, {
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error('Not allowed by CORS'), false);
  },
  credentials: true,
});
app.register(jwt, { secret: env.JWT_SECRET });

app.decorate('authenticate', async (request, reply) => {
  try {
    await request.jwtVerify();
  } catch (err) {
    reply.send(err);
  }
});

app.addHook('preHandler', async (request, reply) => {
  const writeMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
  if (!writeMethods.includes(request.method)) return;
  if (request.url.startsWith('/auth/')) return;
  try {
    await request.jwtVerify();
  } catch {
    return;
  }
  const userId = (request.user as { sub?: number })?.sub;
  if (!userId) return;
  const rows = await query<{ subscription_status: string }>(
    'SELECT subscription_status FROM users WHERE id = $1',
    [userId]
  );
  const status = rows[0]?.subscription_status || 'active';
  if (status !== 'active') {
    return reply.forbidden('Account in sola lettura. Contatta l’amministratore.');
  }
});

app.get('/health', async () => ({ ok: true }));

app.register(authRoutes);
app.register(adminRoutes);
app.register(agentRoutes);
app.register(customerRoutes);
app.register(invoiceRoutes);
app.register(expenseRoutes);
  app.register(mandateRoutes);
  app.register(mandatingCompanyRoutes);
app.register(orderRoutes);
app.register(orderImportRoutes);
app.register(seasonRoutes);
app.register(settingRoutes);
app.register(dashboardRoutes);
app.register(calendarEventRoutes);
app.register(sdiRoutes);

app.listen({ port: env.PORT, host: '0.0.0.0' })
  .then(() => {
    app.log.info(`API running on port ${env.PORT}`);
  })
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });

if (env.ENABLE_SDI_SYNC === 'true') {
  const provider = new MockSdiProvider();
  const intervalMs = env.SDI_SYNC_INTERVAL_MINUTES * 60 * 1000;
  setInterval(() => {
    runSdiSync(provider).catch((err) => app.log.error(err));
  }, intervalMs);
}

startOrderImports().catch((err) => app.log.error(err));
