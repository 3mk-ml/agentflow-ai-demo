import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

// Node 24 imports these erasable TypeScript modules natively; no tsx process is needed.
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
process.chdir(projectRoot);

function safeCode(error) {
  if(typeof error?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code))return error.code;
  const message=String(error?.message||'').toLowerCase();
  if(message.includes('certificate')||message.includes('ssl')||message.includes('tls'))return 'TLS_CONNECTION_FAILED';
  if(message.includes('password authentication'))return 'DATABASE_AUTH_FAILED';
  if(message.includes('timeout')||message.includes('timed out'))return 'DATABASE_TIMEOUT';
  if(message.includes('getaddrinfo')||message.includes('name resolution'))return 'DATABASE_DNS_FAILED';
  return 'DATABASE_CHECK_FAILED';
}
function failure(code) { const error = new Error(); error.code = code; return error; }

let pool;
let client;
try {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--migrate') || args.length > 1) throw failure('INVALID_ARGUMENTS');
  const migrate = args.includes('--migrate');
  const { readConfig } = await import('../lib/config.ts');
  const { trustedPostgresConnectionOptions } = await import('../lib/postgres.ts');
  const config = await readConfig();
  if (!config.databaseUrl) throw failure('DATABASE_NOT_CONFIGURED');

  const connection = await trustedPostgresConnectionOptions(config.databaseUrl);
  pool = new pg.Pool({
    ...connection,
    max: 1,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 1000,
    statement_timeout: 30000,
    query_timeout: 30000,
    lock_timeout: 10000,
    options: '-c search_path=agentflow,public,extensions',
  });
  pool.on('error', () => { /* Individual operations report only sanitized codes below. */ });
  client = await pool.connect();
  const stream = client.connection?.stream;
  const tlsVerified = Boolean(stream?.encrypted && stream?.authorized);
  if (connection.ssl !== false && !tlsVerified) throw failure('TLS_NOT_VERIFIED');
  await client.query({ text: 'SELECT 1', query_timeout: 30000 });

  if (migrate) {
    const sql = await readFile(new URL('../database/001_initial.sql', import.meta.url), 'utf8');
    await client.query({ text: sql, query_timeout: 30000 });
  }

  const result = await client.query({
    text: `WITH required(name) AS (VALUES
      ('conversations'),('leads'),('conversation_leads'),('lead_activities'),('messages'),
      ('appointments'),('knowledge_documents'),('knowledge_chunks'),('agent_handoffs'),
      ('follow_up_actions'),('workflow_runs'),('workflow_errors'),('channel_messages'),
      ('email_triage_items'),('processed_documents'),('application_settings')
    ) SELECT count(*)::integer AS required_tables,
      count(to_regclass('agentflow.'||name))::integer AS present_tables,
      EXISTS(SELECT 1 FROM pg_extension WHERE extname='vector') AS vector_ready,
      to_regclass('public.n8n_chat_histories') IS NOT NULL AS memory_table_ready,
      EXISTS(SELECT 1 FROM pg_constraint WHERE conname='appointments_no_overlap'
        AND connamespace=(SELECT oid FROM pg_namespace WHERE nspname='agentflow')) AS conflict_guard_ready
      FROM required`,
    query_timeout: 30000,
  });
  const ready = result.rows[0];
  const schemaReady = ready.present_tables === ready.required_tables && ready.vector_ready && ready.memory_table_ready && ready.conflict_guard_ready;
  if (migrate && !schemaReady) throw failure('MIGRATION_INCOMPLETE');
  console.log(JSON.stringify({
    status: 'connected', migrationApplied: migrate, tlsVerified,
    schemaReady, requiredTables: ready.required_tables, presentTables: ready.present_tables,
    vectorReady: ready.vector_ready, memoryTableReady: ready.memory_table_ready,
    conflictGuardReady: ready.conflict_guard_ready,
  }));
} catch (error) {
  // Never print an exception message, stack, connection URL, credential, or configuration.
  console.error(JSON.stringify({ status: 'failed', code: safeCode(error) }));
  process.exitCode = 1;
} finally {
  if (client) client.release(true);
  if (pool) await pool.end();
}
