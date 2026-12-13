import { production } from '../lib/environment.js';
import { drizzle as drizzlePostgres } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { drizzle as drizzleLocal } from 'drizzle-orm/pglite';
import { PGlite } from '@electric-sql/pglite';
import { AsyncLocalStorage } from 'node:async_hooks';
import * as schema from './schema.js';
import path from 'node:path';

function createDb() {
  const url = process.env.DATABASE_URL?.trim();
  if (url && !/^postgres(ql)?:\/\//i.test(url)) throw new Error('Invalid DATABASE_URL');
  if (url) {
    const client = new Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 10000 });
    return { db: drizzlePostgres(client, { schema }), driver: 'postgres' as const };
  }
  if (production) throw new Error('Production requires DATABASE_URL');
  return { db: drizzleLocal(new PGlite(path.resolve(process.env.LOCAL_PG_DIR || '.pgdata')), { schema }), driver: 'pglite' as const };
}
const connection = createDb();
const baseDb = connection.db;
export const driver = connection.driver;
export type Database = typeof baseDb;
const context = new AsyncLocalStorage<Database>();
// All helpers in a request share its transaction, including wallet operations.
export const db = new Proxy(baseDb, {
  get(_target, key) {
    const active = context.getStore() ?? baseDb;
    const value = Reflect.get(active, key);
    return typeof value === 'function' ? value.bind(active) : value;
  },
});
function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return;
  if ('code' in error) return String(error.code);
  return 'cause' in error ? errorCode(error.cause) : undefined;
}
/** Serializable isolation protects read-check-write workflows across processes.
 * Callbacks must only perform database work; external effects belong after commit.
 */
export async function withTransaction<T>(work: () => Promise<T>): Promise<T> {
  if (context.getStore()) return work();
  for (let attempt = 0; ; attempt++) {
    try {
      return await baseDb.transaction(tx => context.run(tx as unknown as Database, work), { isolationLevel: 'serializable' });
    } catch (error) {
      if (!['40001', '40P01'].includes(errorCode(error) ?? '') || attempt >= 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 10 * (attempt + 1)));
    }
  }
}
