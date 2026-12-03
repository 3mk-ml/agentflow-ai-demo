export type DatabaseConnectionHints = { host?: string; user?: string; port?: string; database?: string };

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { rootCertificates } from 'node:tls';

/** Construct the one stored connection URL without retaining a separate password field. */
export function databaseUrlFromPassword(hints: DatabaseConnectionHints, password: string) {
  const host = hints.host?.trim();
  const user = hints.user?.trim();
  const port = hints.port || '5432';
  const database = hints.database || 'postgres';
  if (!host || !/^[A-Za-z0-9.-]{1,253}$/.test(host) || !user || user.length > 200 || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535 || !database || database.length > 128 || !password || password.length > 300) {
    throw new Error('Saved database connection details are incomplete or invalid.');
  }
  const connection = new URL('postgresql://localhost');
  connection.hostname = host;
  connection.port = port;
  connection.username = encodeURIComponent(user);
  connection.password = encodeURIComponent(password);
  connection.pathname = '/' + encodeURIComponent(database);
  return connection.toString();
}

/** Remote database connections always verify the server certificate. URL flags cannot weaken TLS. */
export function postgresConnectionOptions(databaseUrl: string) {
  const parsed = new URL(databaseUrl);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) throw new Error('A PostgreSQL connection string is required.');
  if (!parsed.hostname) throw new Error('The PostgreSQL connection string requires a hostname.');
  const isLoopback = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(parsed.hostname.toLowerCase());
  // pg-connection-string otherwise replaces the explicit ssl object when these URL options exist.
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (/^ssl/i.test(key) || ['uselibpqcompat', 'host', 'hostaddr'].includes(key.toLowerCase())) parsed.searchParams.delete(key);
  }
  return {
    connectionString: parsed.toString(),
    ssl: isLoopback ? false as const : { rejectUnauthorized: true as const, servername: parsed.hostname },
  };
}

/** Load the project-local Supabase trust anchor for verified remote TLS. */
export async function trustedPostgresConnectionOptions(databaseUrl: string) {
  const options = postgresConnectionOptions(databaseUrl);
  if (options.ssl === false) return options;
  const certificatePath = process.env.SUPABASE_CA_PATH || path.join(process.cwd(), '.agentflow', 'supabase-ca.crt');
  let ca: string;
  try { ca = await readFile(/* turbopackIgnore: true */ certificatePath, 'utf8'); }
  catch { throw new Error('The trusted Supabase CA certificate is unavailable. Download it from Database Settings.'); }
  if (!ca.includes('-----BEGIN CERTIFICATE-----')) throw new Error('The trusted Supabase CA certificate is invalid.');
  return { ...options, ssl: { ...options.ssl, ca: [...rootCertificates,ca] } };
}
