import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';
import { drizzle as drizzleLocal } from 'drizzle-orm/pglite';
import { PGlite } from '@electric-sql/pglite';
import * as schema from './schema';
import path from 'node:path';

/**
 * Database client factory.
 *
 * - If DATABASE_URL is set (e.g. a Vercel Neon connection string), the server
 *   uses the Neon serverless HTTP driver — perfect for serverless deployments.
 * - Otherwise it falls back to an embedded PGlite database (PostgreSQL in
 *   WASM) persisted in ./.pgdata, so the backend runs with zero external
 *   dependencies during local development.
 */

function createDb() {
  const databaseUrl = process.env.DATABASE_URL || '';
  const isPostgresUrl = /^(postgres(ql)?:\/\/)|(postgres(ql)?:)/i.test(databaseUrl.trim());

  if (databaseUrl && isPostgresUrl) {
    const client = neon(databaseUrl.trim());
    return {
      db: drizzleNeon(client, { schema }),
      driver: 'neon' as const,
    };
  }

  const dataDir = process.env.LOCAL_PG_DIR
    ? path.resolve(process.env.LOCAL_PG_DIR)
    : path.resolve(process.cwd(), '.pgdata');

  const client = new PGlite(dataDir);
  return {
    db: drizzleLocal(client, { schema }),
    driver: 'pglite' as const,
  };
}

export const { db, driver } = createDb();
export type Database = typeof db;
