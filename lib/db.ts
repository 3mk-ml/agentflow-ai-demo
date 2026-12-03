import { Pool, PoolClient } from 'pg';
import { readConfig } from './config';
import { ApiError } from './http';
import { trustedPostgresConnectionOptions } from './postgres';

let active: { url: string; pool: Pool } | undefined;
export async function db() {
  const { databaseUrl } = await readConfig();
  if (!databaseUrl) throw new ApiError(503, 'Supabase is not configured. Add your PostgreSQL connection string in Settings.', 'DATABASE_NOT_CONFIGURED');
  if (!active || active.url !== databaseUrl) {
    if (active) void active.pool.end();
    active = { url: databaseUrl, pool: new Pool({ ...await trustedPostgresConnectionOptions(databaseUrl), max: 5, connectionTimeoutMillis: 8000, idleTimeoutMillis: 20000, statement_timeout: 15000, options: '-c search_path=agentflow,public,extensions' }) };
    active.pool.on('error', () => { /* Query errors are returned through sanitized API errors. */ });
  }
  return active.pool;
}
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const client = await (await db()).connect();
  try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; }
  catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
export async function query(text: string, values: unknown[] = []) { return (await db()).query(text, values); }
