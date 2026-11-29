import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { initDb } from './db/init';
import { seedIfEmpty } from './db/seed';
import { driver } from './db/client';
import { errorMiddleware } from './lib/helpers';

import authRoutes from './routes/auth';
import usersRoutes from './routes/users';
import tasksRoutes from './routes/tasks';
import challengesRoutes from './routes/challenges';
import wheelRoutes from './routes/wheel';
import leaderboardsRoutes from './routes/leaderboards';
import surveysRoutes from './routes/surveys';
import auctionsRoutes from './routes/auctions';
import pomodoroRoutes from './routes/pomodoro';
import questsRoutes from './routes/quests';
import catalogRoutes from './routes/catalog';
import cartRoutes from './routes/cart';
import ordersRoutes from './routes/orders';
import transactionsRoutes from './routes/transactions';
import settingsRoutes from './routes/settings';
import adminRoutes from './routes/admin';

const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, driver, time: new Date().toISOString() });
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

async function bootstrap() {
  await initDb();
  await seedIfEmpty();
  app.listen(PORT, () => {
    console.log(`[api] Dotify Gamification API listening on http://localhost:${PORT} (driver: ${driver})`);
  });
}

bootstrap().catch((err) => {
  console.error('[api] failed to start:', err);
  process.exit(1);
});
