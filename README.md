# Dotify Gamification — Backend

REST API корпоративной платформы геймификации на **Node.js + Express.js + TypeScript** с **Drizzle ORM** и базой данных **Vercel Neon (PostgreSQL)**.

## Стек

- **Express 4** — HTTP-сервер и REST API
- **TypeScript** — строгая типизация
- **Drizzle ORM** — доступ к данным (без Prisma)
- **Vercel Neon** — serverless PostgreSQL (драйвер `@neondatabase/serverless` / `neon-http`)
- **PGlite** — встроенный Postgres-WASM для локальной разработки без внешней БД
- **JWT** (jsonwebtoken) + **bcryptjs** — аутентификация
- Дополнительно: `cors`, `dotenv`

## Быстрый старт

### 1. Установка

```bash
cd backend
bun install        # или: npm install
```

### 2. Подключение базы данных

Скопируйте `.env.example` в `.env` и укажите строку подключения Neon:

```env
DATABASE_URL=postgresql://USER:PASSWORD@ep-xxxx-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require
JWT_SECRET=любая-длинная-случайная-строка
PORT=3001
```

Строка подключения берётся из консоли Vercel Neon:
**Neon Dashboard → ваш проект → Dashboard → Connection string → PostgreSQL**.

> **Локальный режим без Neon:** если `DATABASE_URL` пуст (или не является postgres-URL),
> сервер автоматически поднимает встроенную базу **PGlite** (папка `./.pgdata`).
> Никаких внешних сервисов не нужно — идеально для разработки.

### 3. Запуск

```bash
bun run dev        # bun --hot (автоперезапуск)
# или
npm run dev        # tsx watch (Node.js)
# или продакшен:
npm run build && npm start
```

Сервер поднимется на `http://localhost:3001`.

**При первом запуске таблицы создаются автоматически** (`CREATE TABLE IF NOT EXISTS`) и
заполняются демо-данными, если база пуста. Дополнительно можно синхронизировать схему через Drizzle Kit:

```bash
npm run db:push    # drizzle-kit push (требует DATABASE_URL)
```

## Демо-аккаунты

| Роль | Email | Пароль |
|------|-------|--------|
| Администратор | `admin@dotify.local` | `admin123` |
| Сотрудник | `demo@dotify.local` | `demo123` |
| Остальные сотрудники | `alexey@dotify.local`, `maria@…`, `olga@…` и т.д. | `demo123` |

## API

Все маршруты начинаются с `/api`. Авторизация — `Authorization: Bearer <JWT>`.

| Группа | Маршруты |
|--------|----------|
| `auth` | `POST /register`, `POST /login`, `GET /me`, `PUT /me` |
| `users` | `GET /`, `GET /:id` (публичный профиль: бейджи, активности, статистика), `GET /:id/badges` |
| `tasks` | `GET /`, `POST /` (admin), `POST /:id/claim`, `POST /:id/submit`, `POST /:id/review` (admin), `DELETE /:id` (admin) |
| `challenges` | `GET /`, `GET /:id`, `POST /:id/join`, `POST /:id/tasks/:taskId/complete`, CRUD (admin) |
| `wheel` | `GET /` (призы, canSpin, история), `POST /spin` (раз в день, взвешенный рандом) |
| `leaderboards` | `GET /`, `GET /:slug` (bonuses, balance, tasks, focus) |
| `surveys` | `GET /`, `POST /:id/vote` (+25 коинов), CRUD (admin) |
| `auctions` | `GET /`, `GET /:id`, `POST /:id/bid`, CRUD (admin), авто-закрытие по `endsAt` |
| `pomodoro` | `GET /stats`, `POST /sessions` |
| `quests` | `GET /` (адаптационный квест), `POST /:id/complete` (+награда) |
| `products` | `GET /?category=&search=`, `GET /:id`, CRUD (admin) |
| `cart` | `GET /`, `POST /`, `PUT /:itemId`, `DELETE /:itemId` |
| `orders` | `GET /`, `POST /checkout` (списание + кэшбек), `PUT /:id/status` (admin) |
| `transactions` | `GET /my` |
| `settings` | `GET /` (публичные настройки сайта), `PUT /` (admin) |
| `admin` | `GET /stats`, `GET/PUT/DELETE /users/:id` (в т.ч. корректировка баланса), `GET /orders`, `GET /tasks` |
| `health` | `GET /api/health` |

Начисления и списания коинов централизованы в `changeBalance()` (lib/money.ts) — атомарное
обновление баланса + запись в историю транзакций.

## Структура

```
backend/
├── src/
│   ├── index.ts          # bootstrap Express-приложения
│   ├── config            # (env через dotenv)
│   ├── db/
│   │   ├── schema.ts     # Drizzle-схема (23 таблицы)
│   │   ├── client.ts     # Neon / PGlite фабрика
│   │   ├── init.ts       # идемпотентное создание таблиц
│   │   └── seed.ts       # демо-данные при первом запуске
│   ├── lib/
│   │   ├── auth.ts       # JWT, bcrypt, authRequired/adminRequired
│   │   ├── helpers.ts    # asyncHandler, ошибки, валидация
│   │   └── money.ts      # changeBalance (коиновый кошелёк)
│   └── routes/           # 16 роутеров
├── drizzle.config.ts
├── .env.example
└── package.json
```

## Развертывание

Backend требует постоянно работающий Node-процесс (Railway, Fly.io, VPS, Render и т.п.).
База — Neon: создайте проект на vercel.com/neon и подставьте `DATABASE_URL`.

```bash
npm run build && npm start   # PORT из .env
```

CORS открыт для всех origin (для разработки). Для продакшена ограничьте
`origin` в `src/index.ts` доменом вашего фронтенда.
