import { production } from './lib/environment.js';
import express from 'express';
import { sql } from 'drizzle-orm';
import { frontendCors } from './lib/cors.js';
import { initDb } from './db/init.js';
import { seedIfEmpty } from './db/seed.js';
import { db, driver } from './db/client.js';
import { errorMiddleware } from './lib/helpers.js';

import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import tasksRoutes from './routes/tasks.js';
import challengesRoutes from './routes/challenges.js';
import wheelRoutes from './routes/wheel.js';
import leaderboardsRoutes from './routes/leaderboards.js';
import surveysRoutes from './routes/surveys.js';
import auctionsRoutes from './routes/auctions.js';
import pomodoroRoutes from './routes/pomodoro.js';
import questsRoutes from './routes/quests.js';
import catalogRoutes from './routes/catalog.js';
import cartRoutes from './routes/cart.js';
import ordersRoutes from './routes/orders.js';
import transactionsRoutes from './routes/transactions.js';
import settingsRoutes from './routes/settings.js';
import adminRoutes from './routes/admin.js';

const app = express();
app.disable('x-powered-by');
if (process.env.TRUSTED_PROXIES) app.set('trust proxy', process.env.TRUSTED_PROXIES.split(',').map(ip => ip.trim()));

app.use(frontendCors(process.env.CORS_ORIGIN, production));
app.use(express.json({ limit: '2mb' }));

let ready: Promise<void> | undefined;
function initialize() {
  ready ??= initDb().then(async () => {
    if (!production && driver === 'pglite') await seedIfEmpty();
  }).catch(error => {
    ready = undefined;
    throw error;
  });
  return ready;
}

// Serverless instances initialize once. Preflights never wake the database.
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  initialize().then(() => next(), () => res.status(503).json({ error: 'База данных недоступна' }));
});

app.get('/api/health', async (_req, res) => {
  try {
    await db.execute(sql`SELECT 1`);
    res.json({ ok: true, driver, time: new Date().toISOString() });
  } catch {
    res.status(503).json({ ok: false, error: 'База данных недоступна' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/tasks', tasksRoutes);
app.use('/api/challenges', challengesRoutes);
app.use('/api/wheel', wheelRoutes);
app.use('/api/leaderboards', leaderboardsRoutes);
app.use('/api/surveys', surveysRoutes);
app.use('/api/auctions', auctionsRoutes);
app.use('/api/pomodoro', pomodoroRoutes);
app.use('/api/quests', questsRoutes);
app.use('/api/products', catalogRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/transactions', transactionsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/admin', adminRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'Маршрут не найден' });
});

app.use(errorMiddleware);

const PORT = Number(process.env.PORT || 3001);

export default app;

if (process.env.VERCEL !== '1') {
  initialize().then(() => {
    const host = process.env.HOST || (production ? '0.0.0.0' : '127.0.0.1');
    app.listen(PORT, host, () => {
      console.log(`[api] gametify API listening on ${host}:${PORT} (driver: ${driver})`);
    });
  }).catch((err) => {
    console.error('[api] failed to start:', err);
    process.exit(1);
  });
}
