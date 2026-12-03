import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';

export type Config = {
  adminPasswordHash?: string; signingSecret?: string; databaseUrl?: string;
  supabaseHost?: string; supabaseUser?: string; supabasePort?: string; supabaseDatabase?: string;
  geminiApiKey?: string; geminiModel?: string; n8nBaseUrl?: string; n8nWebhookUrl?: string;
  n8nApiKey?: string; n8nWebhookSecret?: string; toolSecret?: string;
  slackBotToken?: string; slackChannelId?: string; slackSigningSecret?: string; slackNotificationsEnabled?: boolean;
  whatsappAccessToken?: string; whatsappPhoneNumberId?: string; whatsappBusinessAccountId?: string;
  whatsappGraphVersion?: string; whatsappWebhookVerifyToken?: string; whatsappAppSecret?: string;
  whatsappOperatorNumber?: string; whatsappNotificationsEnabled?: boolean;
  businessName?: string; businessTimezone?: string;
};
const dir = path.join(process.cwd(), '.agentflow');
const filename = path.join(dir, 'config.json');
const mappings: Record<keyof Config, string> = {
  adminPasswordHash: 'ADMIN_PASSWORD_HASH', signingSecret: 'SESSION_SECRET', databaseUrl: 'DATABASE_URL',
  supabaseHost: 'SUPABASE_DB_HOST', supabaseUser: 'SUPABASE_DB_USER', supabasePort: 'SUPABASE_DB_PORT', supabaseDatabase: 'SUPABASE_DB_NAME',
  geminiApiKey: 'GEMINI_API_KEY', geminiModel: 'GEMINI_MODEL', n8nBaseUrl: 'N8N_BASE_URL', n8nWebhookUrl: 'N8N_WEBHOOK_URL',
  n8nApiKey: 'N8N_API_KEY', n8nWebhookSecret: 'N8N_WEBHOOK_SECRET', toolSecret: 'AGENTFLOW_TOOL_SECRET',
  slackBotToken: 'SLACK_BOT_TOKEN', slackChannelId: 'SLACK_CHANNEL_ID', slackSigningSecret: 'SLACK_SIGNING_SECRET', slackNotificationsEnabled: 'SLACK_NOTIFICATIONS_ENABLED',
  whatsappAccessToken: 'WHATSAPP_ACCESS_TOKEN', whatsappPhoneNumberId: 'WHATSAPP_PHONE_NUMBER_ID', whatsappBusinessAccountId: 'WHATSAPP_BUSINESS_ACCOUNT_ID',
  whatsappGraphVersion: 'WHATSAPP_GRAPH_VERSION', whatsappWebhookVerifyToken: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN', whatsappAppSecret: 'WHATSAPP_APP_SECRET',
  whatsappOperatorNumber: 'WHATSAPP_OPERATOR_NUMBER', whatsappNotificationsEnabled: 'WHATSAPP_NOTIFICATIONS_ENABLED',
  businessName: 'BUSINESS_NAME', businessTimezone: 'BUSINESS_TIMEZONE',
};
export async function readConfig(): Promise<Config> {
  let local: Config = {};
  try { local = JSON.parse(await readFile(filename, 'utf8')); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Local configuration cannot be read.'); }
  const result: Config = { geminiModel: 'gemini-3.8-flash', n8nBaseUrl: 'http://127.0.0.1:5678', businessName: 'Nexa Digital Solutions', businessTimezone: 'Asia/Riyadh', ...local };
  for (const [key, name] of Object.entries(mappings)) if (process.env[name]) {
    const value = process.env[name]!;
    (result as Record<string, unknown>)[key] = key.endsWith('Enabled') ? value === 'true' : value;
  }
  return result;
}
export async function saveConfig(update: Config) {
  let stored: Config = {};
  try { stored = JSON.parse(await readFile(filename, 'utf8')); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const merged = { ...stored, ...update };
  merged.signingSecret ||= randomBytes(32).toString('hex');
  merged.toolSecret ||= randomBytes(32).toString('hex');
  await mkdir(dir, { recursive: true });
  const temporary = filename + '.' + randomBytes(8).toString('hex') + '.tmp';
  await writeFile(temporary, JSON.stringify(merged, null, 2), { mode: 0o600 });
  await rename(temporary, filename);
  return readConfig();
}
