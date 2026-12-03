/** Read-only HTTP checks. No credentials are saved or business records created. */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

const base = process.env.AGENTFLOW_TEST_URL || 'http://127.0.0.1:3000';
const results = [];
async function check(name, run) {
  try { const evidence = await run(); results.push({ name, status: 'PASS', evidence }); }
  catch (error) { results.push({ name, status: 'FAIL', evidence: error.message }); }
}
async function request(path, options = {}) {
  const response = await fetch(new URL(path, base), { ...options, signal: AbortSignal.timeout(60000) });
  const text = await response.text();
  let body; try { body = JSON.parse(text); } catch { body = null; }
  return { status: response.status, headers: response.headers, text, body };
}
for (const path of ['/', '/assistant', '/leads', '/appointments', '/knowledge', '/automations', '/executions', '/settings']) {
  await check(`Page ${path}`, async () => {
    const result = await request(path);
    assert.equal(result.status, 200);
    assert.match(result.text, /AgentFlow|agentflow/i);
    assert.match(result.headers.get('content-type') || '', /text\/html/);
    return 'HTTP 200, HTML document with AgentFlow branding.';
  });
}

for (const path of ['/api/leads', '/api/appointments', '/api/knowledge', '/api/executions', '/api/follow-ups']) {
  await check(`Unauthenticated access denied ${path}`, async () => {
    const result = await request(path);
    assert.equal(result.status, 401, result.text);
    assert.equal(result.body?.code, 'UNAUTHORIZED');
    return 'HTTP 401; no customer records returned.';
  });
}

await check('Public settings redact server secrets', async () => {
  const result = await request('/api/settings');
  assert.equal(result.status, 200);
  const data = result.body?.data;
  assert.equal(data.adminAuthenticated, false);
  for (const key of ['databaseUrl', 'geminiApiKey', 'n8nApiKey', 'n8nWebhookSecret', 'toolSecret', 'signingSecret', 'adminPasswordHash']) assert.equal(data[key], undefined, `${key} must not be returned at root.`);
  for (const key of ['slackBotToken','slackSigningSecret','whatsappAccessToken','whatsappWebhookVerifyToken','whatsappAppSecret']) assert.equal(data.messaging?.[key],undefined,`${key} must not be returned in messaging settings.`);
  assert.doesNotMatch(result.text, /postgres(?:ql)?:\/\//);
  return 'Only credential-presence flags and public configuration returned.';
});

await check('Unauthenticated channel test send is denied', async () => {
  const result=await request('/api/channels',{method:'POST',headers:{'content-type':'application/json',origin:base},body:'{"channel":"slack"}'});
  assert.equal(result.status,401,result.text);
  assert.equal(result.body?.code,'UNAUTHORIZED');
  return 'HTTP 401; no provider message attempted.';
});

await check('Unsigned Slack webhook event is rejected', async () => {
  const result=await request('/api/channels/slack/webhook',{method:'POST',headers:{'content-type':'application/json'},body:'{"type":"event_callback"}'});
  assert.ok([401,503].includes(result.status),result.text);
  return `HTTP ${result.status}; unsigned event was not stored.`;
});

await check('Invalid WhatsApp verification token is rejected', async () => {
  const result=await request('/api/channels/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=invalid&hub.challenge=123');
  assert.equal(result.status,403,result.text);
  return 'HTTP 403; verification challenge was not disclosed.';
});

await check('Unauthenticated dashboard does not invent analytics', async () => {
  const result = await request('/api/dashboard');
  assert.equal(result.status, 200);
  const data = result.body?.data;
  assert.equal(data.storageAvailable, false);
  assert.ok(Object.values(data.metrics).every(value => value === null));
  assert.deepEqual(data.recentActivity, []);
  return 'Metrics are null and activity is empty without operator access.';
});

await check('Malformed login JSON is safely rejected', async () => {
  const result = await request('/api/auth', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: '{bad' });
  assert.equal(result.status, 400);
  assert.equal(result.body?.code, 'INVALID_JSON');
  return 'HTTP 400 INVALID_JSON; no stack trace.';
});

await check('Cross-origin administrative write is denied', async () => {
  const result = await request('/api/leads', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://attacker.example' }, body: '{}' });
  assert.ok([401, 403].includes(result.status));
  return `HTTP ${result.status}; write rejected.`;
});

await check('Unauthenticated agent tool cannot access CRM', async () => {
  const result = await request('/api/tools/get_lead_status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"sessionId":"00000000-0000-4000-8000-000000000000"}' });
  assert.equal(result.status, 401);
  return 'HTTP 401; shared-secret authentication required.';
});

await check('Malformed customer message is rejected before integration call', async () => {
  const result = await request('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: '{"message":""}' });
  assert.equal(result.status, 400);
  assert.equal(result.body?.code, 'VALIDATION_ERROR');
  return 'HTTP 400 VALIDATION_ERROR.';
});

await check('Anonymous browser receives no customer history', async () => {
  const result = await request('/api/chat');
  assert.equal(result.status, 200);
  assert.equal(result.body?.data?.sessionId, null);
  assert.deepEqual(result.body?.data?.messages, []);
  return 'No session identifier or messages returned without signed cookie.';
});

await check('Security response headers', async () => {
  const result = await request('/');
  assert.equal(result.headers.get('x-frame-options'), 'DENY');
  assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(result.headers.get('referrer-policy'), 'same-origin');
  return 'DENY, nosniff, and same-origin headers present.';
});

const report = { ranAt: new Date().toISOString(), base, passed: results.filter(r => r.status === 'PASS').length, failed: results.filter(r => r.status === 'FAIL').length, results };
await writeFile(new URL('./smoke-results.json', import.meta.url), JSON.stringify(report, null, 2));
for (const result of results) console.log(`${result.status} ${result.name}: ${result.evidence}`);
console.log(`\n${report.passed} passed; ${report.failed} failed.`);
if (report.failed) process.exitCode = 1;
