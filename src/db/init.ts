import { sql } from 'drizzle-orm';
import { db, driver } from './client.js';

/**
 * Idempotent schema bootstrap. Runs on every server start.
 * Works identically on Neon (production) and PGlite (local dev).
 */

const STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id serial PRIMARY KEY,
    email varchar(255) NOT NULL UNIQUE,
    password_hash text NOT NULL,
    first_name varchar(100) NOT NULL,
    last_name varchar(100) NOT NULL DEFAULT '',
    role varchar(20) NOT NULL DEFAULT 'employee',
    position varchar(120) NOT NULL DEFAULT '',
    department varchar(120) NOT NULL DEFAULT '',
    avatar_url text NOT NULL DEFAULT '',
    bio text NOT NULL DEFAULT '',
    phone varchar(40) NOT NULL DEFAULT '',
    birth_date varchar(20) NOT NULL DEFAULT '',
    telegram varchar(100) NOT NULL DEFAULT '',
    balance integer NOT NULL DEFAULT 0,
    total_earned integer NOT NULL DEFAULT 0,
    hire_date varchar(20) NOT NULL DEFAULT '',
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_style varchar(12) NOT NULL DEFAULT ''`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id serial PRIMARY KEY,
    user_id integer NOT NULL,
    amount integer NOT NULL,
    type varchar(40) NOT NULL,
    description text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id serial PRIMARY KEY,
    title varchar(200) NOT NULL,
    description text NOT NULL DEFAULT '',
    reward integer NOT NULL DEFAULT 0,
    category varchar(60) NOT NULL DEFAULT 'Общее',
    difficulty varchar(20) NOT NULL DEFAULT 'easy',
    scope varchar(20) NOT NULL DEFAULT 'public',
    assigned_to_id integer,
    claimed_by_id integer,
    status varchar(20) NOT NULL DEFAULT 'open',
    deadline varchar(30) NOT NULL DEFAULT '',
    created_by_id integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz
  )`,
  `CREATE TABLE IF NOT EXISTS challenges (
    id serial PRIMARY KEY,
    title varchar(200) NOT NULL,
    description text NOT NULL DEFAULT '',
    status varchar(20) NOT NULL DEFAULT 'active',
    start_date varchar(30) NOT NULL DEFAULT '',
    end_date varchar(30) NOT NULL DEFAULT '',
    prize_description text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS challenge_tasks (
    id serial PRIMARY KEY,
    challenge_id integer NOT NULL,
    title varchar(200) NOT NULL,
    reward integer NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS challenge_participations (
    id serial PRIMARY KEY,
    challenge_id integer NOT NULL,
    user_id integer NOT NULL,
    progress integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS wheel_prizes (
    id serial PRIMARY KEY,
    label varchar(60) NOT NULL,
    amount integer NOT NULL DEFAULT 0,
    color varchar(20) NOT NULL DEFAULT '#54d4c3',
    weight integer NOT NULL DEFAULT 10,
    sort_order integer NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS wheel_spins (
    id serial PRIMARY KEY,
    user_id integer NOT NULL,
    prize_id integer,
    prize_label varchar(60) NOT NULL DEFAULT '',
    amount integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS surveys (
    id serial PRIMARY KEY,
    title varchar(200) NOT NULL,
    question text NOT NULL DEFAULT '',
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS survey_options (
    id serial PRIMARY KEY,
    survey_id integer NOT NULL,
    text varchar(300) NOT NULL,
    sort_order integer NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS survey_votes (
    id serial PRIMARY KEY,
    survey_id integer NOT NULL,
    option_id integer NOT NULL,
    user_id integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS auctions (
    id serial PRIMARY KEY,
    title varchar(200) NOT NULL,
    description text NOT NULL DEFAULT '',
    image_url text NOT NULL DEFAULT '',
    start_price integer NOT NULL DEFAULT 0,
    current_price integer NOT NULL DEFAULT 0,
    highest_bidder_id integer,
    status varchar(20) NOT NULL DEFAULT 'active',
    ends_at varchar(30) NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS auction_bids (
    id serial PRIMARY KEY,
    auction_id integer NOT NULL,
    user_id integer NOT NULL,
    amount integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS products (
    id serial PRIMARY KEY,
    title varchar(200) NOT NULL,
    description text NOT NULL DEFAULT '',
    price integer NOT NULL DEFAULT 0,
    image_url text NOT NULL DEFAULT '',
    category varchar(60) NOT NULL DEFAULT 'Прочее',
    stock integer NOT NULL DEFAULT 10,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS cart_items (
    id serial PRIMARY KEY,
    user_id integer NOT NULL,
    product_id integer NOT NULL,
    quantity integer NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id serial PRIMARY KEY,
    user_id integer NOT NULL,
    total integer NOT NULL DEFAULT 0,
    comment text NOT NULL DEFAULT '',
    status varchar(20) NOT NULL DEFAULT 'new',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id serial PRIMARY KEY,
    order_id integer NOT NULL,
    product_id integer NOT NULL,
    title varchar(200) NOT NULL,
    price integer NOT NULL,
    quantity integer NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS quests (
    id serial PRIMARY KEY,
    title varchar(200) NOT NULL,
    description text NOT NULL DEFAULT '',
    reward integer NOT NULL DEFAULT 0,
    sort_order integer NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS quest_completions (
    id serial PRIMARY KEY,
    quest_id integer NOT NULL,
    user_id integer NOT NULL,
    completed_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS badges (
    id serial PRIMARY KEY,
    code varchar(60) NOT NULL UNIQUE,
    title varchar(100) NOT NULL,
    description text NOT NULL DEFAULT '',
    icon varchar(60) NOT NULL DEFAULT 'star',
    color varchar(20) NOT NULL DEFAULT '#54d4c3'
  )`,
  `CREATE TABLE IF NOT EXISTS user_badges (
    id serial PRIMARY KEY,
    user_id integer NOT NULL,
    badge_id integer NOT NULL,
    awarded_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS pomodoro_sessions (
    id serial PRIMARY KEY,
    user_id integer NOT NULL,
    minutes integer NOT NULL DEFAULT 25,
    type varchar(20) NOT NULL DEFAULT 'focus',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS challenge_step_claims (
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    task_id integer NOT NULL REFERENCES challenge_tasks(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, task_id)
  )`,
  `CREATE TABLE IF NOT EXISTS app_migrations (name text PRIMARY KEY)`,
  `WITH first_run AS (
    INSERT INTO app_migrations(name) VALUES ('backfill_challenge_steps_v1')
    ON CONFLICT DO NOTHING RETURNING name
  )
   INSERT INTO challenge_step_claims (user_id, task_id)
   SELECT DISTINCT t.user_id, s.id FROM transactions t
   JOIN users u ON u.id = t.user_id
   JOIN challenge_tasks s ON true JOIN challenges c ON c.id = s.challenge_id
   WHERE EXISTS (SELECT 1 FROM first_run) AND t.type = 'challenge' AND t.description = 'Челлендж «' || c.title || '»: ' || s.title
   ON CONFLICT DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS checkout_receipts (
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_key uuid NOT NULL,
    receipt jsonb NOT NULL,
    PRIMARY KEY (user_id, request_key)
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key varchar(100) PRIMARY KEY,
    value text NOT NULL DEFAULT ''
  )`,
  `WITH first_run AS (
    INSERT INTO app_migrations(name) VALUES ('rename_default_site_gametify')
    ON CONFLICT DO NOTHING RETURNING name
  )
  UPDATE settings SET value = 'gametify'
  WHERE key = 'siteName' AND value = 'Dotify' AND EXISTS (SELECT 1 FROM first_run)`,
];

export async function initDb(): Promise<void> {
  await db.transaction(async tx => {
    if (driver === 'postgres') {
      // Both deployments may start at once. Serialize DDL across hosts, and
      // skip it on warm schema versions to avoid dozens of remote round trips.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(281047641)`);
      const table = await tx.execute(sql`SELECT to_regclass('app_migrations') AS migrations`);
      if (table.rows[0]?.migrations) {
        const version = await tx.execute(sql`SELECT 1 FROM app_migrations WHERE name = 'gametify_schema_v1'`);
        if (version.rows.length) return;
      }
    }
    for (const statement of STATEMENTS) {
      await tx.execute(sql.raw(statement));
    }
    if (driver === 'postgres') {
      await tx.execute(sql`INSERT INTO app_migrations (name) VALUES ('gametify_schema_v1') ON CONFLICT DO NOTHING`);
    }
  });
}
