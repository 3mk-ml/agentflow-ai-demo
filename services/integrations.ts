import { readConfig } from '@/lib/config';
import { query } from '@/lib/db';
import { ApiError, fetchWithRetry } from '@/lib/http';
import { channelDiagnostics } from '@/services/channels';

export type IntegrationStatus = { configured: boolean; connected: boolean; message: string };
export async function diagnostics(check = true) {
  const config = await readConfig();
  const supabase: IntegrationStatus = { configured: Boolean(config.databaseUrl),connected:false,message:config.databaseUrl ? 'Not checked.' : 'PostgreSQL connection string required.' };
  const gemini: IntegrationStatus = { configured: Boolean(config.geminiApiKey),connected:false,message:config.geminiApiKey ? 'Not checked.' : 'Gemini API key required.' };
  const n8n: IntegrationStatus = { configured: Boolean(config.n8nBaseUrl),connected:false,message:'Native n8n has not been checked.' };
  const channels = await channelDiagnostics(config,check);
  if (check) await Promise.allSettled([
    (async () => { if (!supabase.configured) return; try { const result = await query("SELECT bool_and(to_regclass('agentflow.'||name) IS NOT NULL) AND EXISTS(SELECT 1 FROM pg_extension WHERE extname='vector') AS schema_ready FROM unnest(ARRAY['leads','conversations','messages','appointments','knowledge_documents','knowledge_chunks','agent_handoffs','follow_up_actions','workflow_runs','workflow_errors','lead_activities','conversation_leads','channel_messages','email_triage_items','processed_documents']) AS name"); supabase.connected = Boolean(result.rows[0].schema_ready); supabase.message = supabase.connected ? 'Connected; application tables and pgvector found.' : 'Connected; run the database migration.'; } catch { supabase.message = 'Connection failed. Check the host, password, network access, and TLS configuration.'; } })(),
    (async () => { if (!gemini.configured) return; try { const response = await fetchWithRetry(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel || 'gemini-3.8-flash')}`, { headers:{'x-goog-api-key':config.geminiApiKey!} },1,7000); gemini.connected=response.ok; gemini.message=response.ok ? 'API key and model lookup verified; generation quota is checked on use.' : 'API key or model lookup failed.'; } catch { gemini.message='Gemini is unreachable.'; } })(),
    (async () => { try { const response = await fetchWithRetry(`${config.n8nBaseUrl?.replace(/\/$/,'')}/healthz`,{},1,3000); n8n.connected=response.ok; n8n.message=response.ok ? 'Native n8n health check passed. Workflow activation is verified separately.' : 'n8n health check failed.'; } catch { n8n.message='n8n is not reachable at the configured URL.'; } })(),
  ]);
  return { supabase,gemini,n8n,...channels };
}
export async function n8nApi(resource: string) {
  const config = await readConfig();
  if (!config.n8nApiKey) throw new ApiError(503,'n8n API access is not configured. Add an API key in Settings to inspect real executions.','N8N_API_NOT_CONFIGURED');
  const response = await fetchWithRetry(`${config.n8nBaseUrl?.replace(/\/$/,'')}/api/v1/${resource}`,{ headers:{'X-N8N-API-KEY':config.n8nApiKey} },2,10000);
  if (!response.ok) throw new ApiError(503,'n8n API request failed. Verify the API key and local instance.','N8N_API_FAILED');
  return response.json();
}
