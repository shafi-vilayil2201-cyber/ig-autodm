import { drizzle as drizzlePostgres, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import postgres from 'postgres';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema';

export type DB = PostgresJsDatabase<typeof schema>;

const g = globalThis as unknown as { __autodmDb?: Promise<DB> };

/**
 * Postgres when DATABASE_URL is set (Vercel + Neon, Docker, any host).
 * Otherwise an embedded Postgres (PGlite) stored in ./data, so local use needs no database.
 */
export function getDb(): Promise<DB> {
  g.__autodmDb ??= init().catch((e) => {
    g.__autodmDb = undefined; // allow a retry on the next request
    throw e;
  });
  return g.__autodmDb;
}

async function init(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url) {
    // prepare:false keeps it compatible with connection poolers (Neon, Supabase, PgBouncer).
    const client = postgres(url, { max: process.env.VERCEL ? 1 : 5, prepare: false, onnotice: () => {} });
    await client.unsafe(schema.BOOTSTRAP_SQL).simple();
    return drizzlePostgres(client, { schema });
  }

  if (process.env.VERCEL) {
    throw new Error('DATABASE_URL is not set. In Vercel, open Storage → add a Neon Postgres database, then redeploy.');
  }

  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), 'data', 'pglite');
  fs.mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  await client.exec(schema.BOOTSTRAP_SQL);
  return drizzlePglite(client, { schema }) as unknown as DB;
}

export { schema };

/** Null when the database is reachable, otherwise a message for the setup screen. */
export async function databaseProblem(): Promise<string | null> {
  try {
    await getDb();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}
