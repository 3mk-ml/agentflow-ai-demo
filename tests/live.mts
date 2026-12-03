/** Credentialed local integration checks. Creates clearly marked fictional QA records only. */
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { trustedPostgresConnectionOptions } from '../lib/postgres';

type RecordData = Record<string, any>;
type Result = { name: string; status: 'PASS' | 'FAIL' | 'BLOCKED'; actual: string; evidence?: RecordData };
const base = process.env.AGENTFLOW_TEST_URL || 'http://127.0.0.1:3000';
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(base).hostname)) throw new Error('Live tests run against a local application only.');
for (const file of ['.env.local', '.env']) { try { process.loadEnvFile(file); } catch { /* Optional local environment files. Never print contents. */ } }
let saved: RecordData = {};
try { saved = JSON.parse(await readFile(path.join(process.cwd(), '.agentflow', 'config.json'), 'utf8')); } catch { /* Missing setup is reported as blocked below. */ }
const config = {
  databaseUrl: process.env.DATABASE_URL || saved.databaseUrl,
  signingSecret: process.env.SESSION_SECRET || saved.signingSecret,
  geminiApiKey: process.env.GEMINI_API_KEY || saved.geminiApiKey,
  toolSecret: process.env.AGENTFLOW_TOOL_SECRET || saved.toolSecret,
  n8nApiKey: process.env.N8N_API_KEY || saved.n8nApiKey,
  n8nBaseUrl: process.env.N8N_BASE_URL || saved.n8nBaseUrl || 'http://127.0.0.1:5678',
};
const runId = `qa-${Date.now()}-${randomUUID().slice(0, 6)}`;
const names = ['Business knowledge', 'Hallucination prevention', 'Lead qualification', 'Lead persistence', 'Appointment booking', 'Conflict prevention', 'Conversation memory', 'Conversation isolation', 'Human handoff', 'Follow-up automation', 'Error handling', 'Workflow import', 'Application restart', 'Security'];
const acceptance: Result[] = names.map(name => ({ name, status: 'BLOCKED', actual: 'Required live prerequisites or this scenario have not been exercised.' }));
const backendChecks: Result[] = [];
const fixtures: RecordData = { runId, fictional: true, retained: false };
let pool: pg.Pool | undefined;

function token(payload: RecordData) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${createHmac('sha256', config.signingSecret).update(body).digest('base64url')}`;
}
const adminCookie = config.signingSecret ? `af_admin=${token({ id: 'operator', role: 'admin', exp: Date.now() + 3600000 })}` : '';
async function request(route: string, method = 'GET', body?: unknown, cookie = adminCookie, extraHeaders: Record<string, string> = {}) {
  const response = await fetch(new URL(route, base), {
    method, headers: { origin: base, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(180000),
  });
  let value: RecordData = {};
  try { value = await response.json(); } catch { /* HTML errors are never copied into evidence. */ }
  return { status: response.status, data: value.data, code: value.code, cookie: response.headers.getSetCookie().find(item => item.startsWith('af_session='))?.split(';')[0] };
}
async function checked(name: string, operation: () => Promise<RecordData | void>) {
  try { const evidence = await operation(); backendChecks.push({ name, status: 'PASS', actual: 'Executed assertions passed.', evidence: evidence || undefined }); return true; }
  catch { backendChecks.push({ name, status: 'FAIL', actual: 'Executed assertions failed or an integration request failed. No secret or raw upstream error is recorded.' }); return false; }
}
function accepted(number: number, actual: string, evidence?: RecordData) { acceptance[number - 1] = { name: names[number - 1], status: 'PASS', actual, evidence }; }
function blocked(number: number, actual: string) { acceptance[number - 1] = { name: names[number - 1], status: 'BLOCKED', actual }; }
async function query(sql: string, values: unknown[] = []) { return pool!.query(sql, values); }
async function tool(name: string, payload: RecordData) { return request(`/api/tools/${name}`, 'POST', payload, '', { 'x-agentflow-secret': config.toolSecret || '' }); }
async function session() { const result = await request('/api/chat/session', 'POST', {}, ''); assert.equal(result.status, 201); assert.ok(result.cookie); return { id: result.data.sessionId as string, cookie: result.cookie! }; }
async function chat(cookie: string, message: string) { const result = await request('/api/chat', 'POST', { message }, cookie); assert.equal(result.status, 200); assert.ok(result.data.reply?.length); return result.data; }
async function observedTool(executionId: string | undefined, expected: string) {
  if (!executionId || !config.n8nApiKey) return false;
  const result = await fetch(`${config.n8nBaseUrl.replace(/\/$/, '')}/api/v1/executions/${encodeURIComponent(executionId)}?includeData=true`, { headers: { 'X-N8N-API-KEY': config.n8nApiKey }, signal: AbortSignal.timeout(15000) });
  if (!result.ok) return false;
  const execution = await result.json();
  const nodes = Object.keys(execution.data?.resultData?.runData || {});
  return nodes.some(node => node.toLowerCase().replaceAll(' ', '_').includes(expected));
}

async function run() {
  if (!config.signingSecret || !config.databaseUrl) {
    for (const result of acceptance) result.actual = 'Local setup, signing secret, and Supabase database configuration are required. No credentials were entered or changed by the test.';
    return;
  }
  try {
    const workflowEvidence = JSON.parse(await readFile(path.join(process.cwd(), '.runtime', 'workflow-schema-validation.json'), 'utf8'));
    if (workflowEvidence.installedN8n === '2.45.4' && workflowEvidence.workflows?.length === 8 && workflowEvidence.errors?.length === 0) {
      accepted(12, 'All eight inactive exports matched the installed n8n 2.45.4 node schemas; native CLI credential/workflow import and execution smoke checks passed.', { installedN8n: workflowEvidence.installedN8n, workflows: 8 });
    }
  } catch { /* Native workflow evidence is optional for this database-focused runner. */ }
  try {
    const smokeEvidence = JSON.parse(await readFile(path.join(process.cwd(), 'tests', 'smoke-results.json'), 'utf8'));
    if (smokeEvidence.passed === 24 && smokeEvidence.failed === 0) accepted(14, 'All 24 production HTTP/security checks passed; unit security cases are recorded separately.', { httpChecks: 24 });
  } catch { /* HTTP evidence is optional for this database-focused runner. */ }
  pool = new pg.Pool({ ...await trustedPostgresConnectionOptions(config.databaseUrl), max: 1, connectionTimeoutMillis: 10000, statement_timeout: 15000, options: '-c search_path=agentflow,public,extensions' });
  const storageReady = await checked('Supabase application schema', async () => { const schema = await query("SELECT to_regclass('agentflow.leads') AS leads,to_regclass('agentflow.appointments') AS appointments,to_regclass('agentflow.channel_messages') AS channel_messages"); assert.ok(schema.rows[0].leads && schema.rows[0].appointments && schema.rows[0].channel_messages); });
  if (!storageReady) { for (const result of acceptance) if (result.status !== 'PASS') result.actual = 'Supabase connection or migrated schema unavailable; no downstream action attempted.'; return; }

  let firstLead: RecordData | undefined;
  let secondLead: RecordData | undefined;
  const leadReady = await checked('Create qualified fictional CRM lead', async () => {
    const result = await request('/api/leads', 'POST', { name: `Ahmed ${runId}`, email: `${runId}@example.test`, company: 'QA Fictional Retail', serviceInterest: 'Customer support automation', budget: 2000, timeline: 'Within 30 days', consent: false });
    assert.equal(result.status, 201); assert.equal(result.data.qualification_status, 'qualified'); assert.equal(result.data.score, 95);
    firstLead = result.data; fixtures.leadId = firstLead!.id;
    const second = await request('/api/leads', 'POST', { name: `Sara ${runId}`, email: `second-${runId}@example.test`, consent: false });
    assert.equal(second.status, 201); secondLead = second.data; fixtures.secondLeadId = secondLead!.id;
    return { leadId: firstLead!.id, secondLeadId: secondLead!.id, score: firstLead!.score };
  });
  if (leadReady && firstLead) {
    await checked('Persisted lead read through independent PostgreSQL connection and CRM API', async () => {
      const independent = new pg.Pool({ ...await trustedPostgresConnectionOptions(config.databaseUrl), max: 1, connectionTimeoutMillis: 10000, options: '-c search_path=agentflow,public,extensions' });
      try { const stored = await independent.query('SELECT id,email,score FROM leads WHERE id=$1', [firstLead!.id]); assert.equal(stored.rows[0].email, `${runId}@example.test`); assert.equal(stored.rows[0].score, 95); } finally { await independent.end(); }
      const result = await request(`/api/leads/${firstLead!.id}`); assert.equal(result.status, 200); assert.equal(result.data.id, firstLead!.id); assert.ok(result.data.activities.length);
      accepted(4, 'Fictional operator-created lead persisted and was read through a new DB connection and CRM API; AI-created lead checked separately when AF-01 is active.', { leadId: firstLead!.id });
      return { leadId: firstLead!.id };
    });
    await checked('Partial lead resubmission preserves enrichment', async () => {
      const result = await request('/api/leads', 'POST', { name: firstLead!.name, email: firstLead!.email, company: '', budget: '', timeline: '' });
      assert.equal(result.status, 201); assert.equal(result.data.company, 'QA Fictional Retail'); assert.equal(result.data.score, 95);
    });
    let slot: string | undefined;
    await checked('Database-backed booking and conflicting booking', async () => {
      for (let offset = 7; offset <= 21 && !slot; offset++) {
        const day = new Date(Date.now() + offset * 86400000 + 3 * 3600000).toISOString().slice(0, 10);
        const available = await request(`/api/appointments/availability?date=${day}&type=discovery`);
        assert.equal(available.status, 200); slot = available.data.slots[0]?.startsAt;
      }
      assert.ok(slot, 'A future slot is required.');
      const booking = await request('/api/appointments', 'POST', { leadId: firstLead!.id, startsAt: slot, type: 'discovery', idempotencyKey: `${runId}-booking` });
      assert.equal(booking.status, 201); fixtures.appointmentId = booking.data.id;
      const duplicate = await request('/api/appointments', 'POST', { leadId: firstLead!.id, startsAt: slot, type: 'discovery', idempotencyKey: `${runId}-booking` });
      assert.equal(duplicate.status, 201); assert.equal(duplicate.data.id, booking.data.id);
      const conflict = await request('/api/appointments', 'POST', { leadId: secondLead!.id, startsAt: slot, type: 'discovery', idempotencyKey: `${runId}-conflict` });
      assert.equal(conflict.status, 409);
      const stored = await query('SELECT id FROM appointments WHERE id=$1 AND status=$2', [booking.data.id, 'confirmed']); assert.equal(stored.rowCount, 1);
      const listed = await request('/api/appointments'); assert.ok(listed.data.some((item: RecordData) => item.id === booking.data.id));
      accepted(5, 'Real operator booking persisted and appeared in Appointments API; AI booking is tested separately when AF-01 is active.', { appointmentId: booking.data.id, startsAt: slot });
      accepted(6, 'Second customer’s overlapping booking returned 409; repeated idempotent booking returned the original ID.', { appointmentId: booking.data.id, conflictStatus: conflict.status });
      return { appointmentId: booking.data.id, conflictStatus: conflict.status };
    });
  }

  let firstSession: Awaited<ReturnType<typeof session>> | undefined;
  let secondSession: Awaited<ReturnType<typeof session>> | undefined;
  await checked('Independent customer sessions cannot read or select another history', async () => {
    firstSession = await session(); secondSession = await session();
    assert.notEqual(firstSession.id, secondSession.id); fixtures.sessionId = firstSession.id; fixtures.secondSessionId = secondSession.id;
    const marker = `Private fictional session marker ${runId}`;
    await query("INSERT INTO messages(conversation_id,role,content) VALUES($1,'user',$2)", [firstSession.id, marker]);
    const own = await request('/api/chat', 'GET', undefined, firstSession.cookie); assert.ok(own.data.messages.some((message: RecordData) => message.content === marker));
    const other = await request(`/api/chat?sessionId=${firstSession.id}`, 'GET', undefined, secondSession.cookie); assert.equal(other.data.sessionId, secondSession.id); assert.ok(!other.data.messages.some((message: RecordData) => message.content === marker));
    const stranger = await request(`/api/chat?sessionId=${firstSession.id}`, 'GET', undefined, ''); assert.equal(stranger.data.sessionId, null); assert.deepEqual(stranger.data.messages, []);
    accepted(8, 'Two signed sessions were created; another cookie and forged query parameter could not read the first history.', { sessionId: firstSession.id, secondSessionId: secondSession.id });
    return { sessionId: firstSession.id, secondSessionId: secondSession.id };
  });

  if (config.geminiApiKey) {
    await checked('Gemini embeddings and pgvector retrieval', async () => {
      const demo = JSON.parse(await readFile(path.join(process.cwd(), 'database', 'demo-business.json'), 'utf8'));
      const ingestion = await request('/api/knowledge', 'POST', { title: `${runId} — ${demo.title}`, content: demo.content });
      assert.equal(ingestion.status, 201); assert.equal(ingestion.data.status, 'indexed'); assert.ok(ingestion.data.chunk_count > 0); fixtures.documentId = ingestion.data.id;
      const dimensions = await query('SELECT vector_dims(embedding) AS dimensions FROM knowledge_chunks WHERE document_id=$1', [ingestion.data.id]); assert.ok(dimensions.rows.length); assert.ok(dimensions.rows.every((row: RecordData) => row.dimensions === 768));
      const retrieval = await request('/api/knowledge/search', 'POST', { query: 'What AI automation services does Nexa Digital Solutions offer?' }); assert.equal(retrieval.status, 200); assert.ok(retrieval.data.sources.length); assert.ok(retrieval.data.sources.every((source: RecordData) => source.document_id && source.content));
      return { documentId: ingestion.data.id, chunks: ingestion.data.chunk_count, retrievalMatches: retrieval.data.sources.length };
    });
  } else blocked(1, 'Gemini key not configured; no real embeddings or grounded AI answer executed.');

  let agentActive = false;
  try { const automations = await request('/api/automations'); agentActive = automations.status === 200 && automations.data.some((workflow: RecordData) => String(workflow.id).startsWith('AF-01') && workflow.status === 'active'); } catch { /* Missing workflow API is blocked, never assumed live. */ }
  if (agentActive && config.geminiApiKey && firstSession) {
    const customer = firstSession;
    await checked('Live AF-01 grounded business answer', async () => {
      const answer = await chat(customer.cookie, 'What AI automation services does Nexa Digital Solutions offer? Cite the knowledge source you retrieve.');
      assert.match(answer.reply, /automation|CRM|chatbot/i);
      assert.ok(await observedTool(answer.executionId, 'search_knowledge_base'), 'n8n execution must show actual retrieval tool invocation.');
      accepted(1, 'Live AI answer generated; n8n execution showed knowledge tool retrieval.', { executionId: answer.executionId });
      return { executionId: answer.executionId };
    });
    await checked('Live AF-01 unsupported hosting policy', async () => {
      const answer = await chat(customer.cookie, 'Does your company provide lifetime free website hosting?');
      assert.match(answer.reply, /cannot confirm|can.t confirm|not (?:specified|documented|mentioned|confirmed)|no (?:information|evidence)|don.t have (?:information|confirmation)/i);
      accepted(2, 'Live model explicitly declined to confirm the unsupported lifetime hosting claim.', { executionId: answer.executionId });
      return { executionId: answer.executionId };
    });
    await checked('Live agent lead capture and persistent conversation memory', async () => {
      const email = `agent-${runId}@example.test`;
      const answer = await chat(customer.cookie, `My name is Ahmed ${runId}. I own QA Fictional Retail and want to automate customer support. My email is ${email}; my budget is 2000 USD and timeline is within 30 days. Please save my lead details. Do not send external messages.`);
      const captured = await query('SELECT l.id,l.email,l.score FROM leads l JOIN conversation_leads c ON c.lead_id=l.id WHERE c.conversation_id=$1', [customer.id]);
      assert.equal(captured.rows[0]?.email, email); assert.ok(captured.rows[0].score >= 65); fixtures.agentLeadId = captured.rows[0].id;
      assert.ok(await observedTool(answer.executionId, 'create_or_update_lead'));
      accepted(3, 'Real AI tool call created a session-linked qualified lead.', { leadId: captured.rows[0].id, executionId: answer.executionId });
      const memory = await chat(customer.cookie, 'What name and company did I give you earlier?'); assert.ok(memory.reply.includes(runId)); assert.match(memory.reply, /retail/i);
      accepted(7, 'Later model turn recalled the fictional customer details within the persistent session.', { sessionId: customer.id, executionId: memory.executionId });
      return { leadId: captured.rows[0].id, executionId: answer.executionId };
    });
  } else for (const number of [1, 2, 3, 7]) blocked(number, 'AF-01 activation, Gemini, and execution inspection were not all verified. Direct backend checks do not prove a live conversational agent.');

  if (secondSession) await checked('Customer human handoff is persisted and visible to operator', async () => {
    const result = await request('/api/chat/handoff', 'POST', { reason: `Customer explicitly requested human assistance — ${runId}` }, secondSession!.cookie); assert.equal(result.status, 201); fixtures.handoffId = result.data.id;
    assert.equal(result.data.notifications?.length,2);assert.ok(result.data.notifications.every((item:RecordData)=>item.delivered===false));
    const conversation = await request('/api/chat', 'GET', undefined, secondSession!.cookie); assert.equal(conversation.data.status, 'handoff'); assert.ok(conversation.data.handoffs.some((item: RecordData) => item.id === result.data.id));
    const dashboard = await request('/api/dashboard'); assert.equal(dashboard.status, 200); assert.ok(dashboard.data.handoffs.some((item: RecordData) => item.id === result.data.id));
    accepted(9, 'Explicit customer handoff created a record and appeared in the operator dashboard.', { handoffId: result.data.id, sessionId: secondSession!.id });
    return { handoffId: result.data.id };
  });

  if (firstLead && config.geminiApiKey) {
    const others = await query("SELECT count(*)::integer AS count FROM leads l WHERE l.id!=$1 AND l.consent=true AND l.lifecycle_stage IN ('new','contacted','qualified') AND l.updated_at<now()-interval '2 days' AND NOT EXISTS(SELECT 1 FROM follow_up_actions a WHERE a.lead_id=l.id AND a.sequence_step=1)", [firstLead.id]);
    if (others.rows[0].count === 0) await checked('Follow-up creates one stored draft without duplicate or outbound email', async () => {
      await query("UPDATE leads SET consent=true,updated_at=now()-interval '3 days' WHERE id=$1 AND email=$2", [firstLead!.id, `${runId}@example.test`]);
      const first = await request('/api/automations/follow-up', 'POST', {}); assert.equal(first.status, 200); assert.equal(first.data.externalEmailsSent, 0);
      const second = await request('/api/automations/follow-up', 'POST', {}); assert.equal(second.status, 200); assert.equal(second.data.draftsCreated, 0);
      const drafts = await query('SELECT id,draft FROM follow_up_actions WHERE lead_id=$1 AND sequence_step=1', [firstLead!.id]); assert.equal(drafts.rowCount, 1); assert.ok(drafts.rows[0].draft.length);
      accepted(10, 'Backend follow-up action generated one real Gemini draft; rerun created none and no external email was sent. Scheduled n8n trigger remains a separate runtime check.', { draftId: drafts.rows[0].id });
      return { draftId: drafts.rows[0].id };
    }); else blocked(10, 'Other non-QA leads are eligible; follow-up test skipped to avoid modifying unrelated records. Use an isolated test database.');
  }

  if (config.toolSecret) await checked('Structured error persistence endpoint', async () => {
    const error = await tool('record_error', { workflowName: `QA controlled error ${runId}`, executionId: runId, message: 'Controlled fictional verification event; no production workflow was failed.', retryable: false }); assert.equal(error.status, 201);
    const stored = await query('SELECT workflow_name,retryable FROM workflow_errors WHERE id=$1', [error.data.id]); assert.equal(stored.rows[0].retryable, false);
    fixtures.errorId = error.data.id;
    blocked(11, 'Error storage endpoint passed, but a real n8n Error Trigger failure was not caused by this script.');
    return { errorId: error.data.id };
  });
  if (acceptance[11].status !== 'PASS') blocked(12, 'Workflow import must be verified with the installed n8n CLI and import/schema evidence; this HTTP script does not claim it.');
  blocked(13, 'Independent DB connection verified persistence, but this script does not stop or restart operator-owned services. Perform documented restart check.');
  await checked('Live malformed input and unauthorized administration', async () => {
    const unauthorized = await request('/api/leads', 'GET', undefined, ''); assert.equal(unauthorized.status, 401);
    const malformed = await request('/api/leads', 'POST', { name: 'QA', email: 'invalid' }); assert.equal(malformed.status, 400);
    const wrongTool = await request('/api/tools/get_lead_status', 'POST', { sessionId: firstSession?.id }, '', { 'x-agentflow-secret': 'wrong-test-only-value' }); assert.equal(wrongTool.status, 401);
    const publicSettings = await request('/api/settings', 'GET', undefined, '');
    for (const key of ['databaseUrl', 'signingSecret', 'geminiApiKey', 'toolSecret', 'adminPasswordHash','slackBotToken','slackSigningSecret','whatsappAccessToken','whatsappAppSecret']) assert.equal(publicSettings.data[key], undefined);
    accepted(14, 'Malformed lead rejected; anonymous admin and wrong-secret tool requests denied; public settings omitted raw secrets. Unit and read-only smoke suites provide additional evidence.');
  });
}

try { await run(); } catch { backendChecks.push({ name: 'Live runner precondition or dependency', status: 'FAIL', actual: 'Runner could not finish. Raw exceptions are suppressed to avoid exposing connection credentials.' }); }
finally {
  if (pool) await pool.end().catch(() => {});
  fixtures.retained = Object.keys(fixtures).some(key => key !== 'runId' && key.endsWith('Id'));
  const report = { ranAt: new Date().toISOString(), base, fixtures, backendChecks, acceptance };
  await writeFile(new URL('./live-results.json', import.meta.url), JSON.stringify(report, null, 2));
  for (const result of backendChecks) console.log(`${result.status} backend: ${result.name}`);
  for (let index = 0; index < acceptance.length; index++) console.log(`${acceptance[index].status} acceptance ${index + 1}: ${acceptance[index].name} — ${acceptance[index].actual}`);
  console.log(`Sanitized evidence saved to tests/live-results.json. ${fixtures.retained ? 'Fictional QA fixtures remain stored for inspection.' : 'No business fixtures were created.'}`);
  if (backendChecks.some(result => result.status === 'FAIL')) process.exitCode = 1;
}
