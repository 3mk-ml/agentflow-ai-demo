import { z } from 'zod';
import { endpoint,ok } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { readConfig } from '@/lib/config';
import { n8nApi } from '@/services/integrations';
export const GET=endpoint(async(request,context)=>{await requireAdmin();const {id}=await context.params;z.string().regex(/^[a-zA-Z0-9_-]+$/).max(100).parse(id);const execution=await n8nApi(`executions/${id}?includeData=true`);const config=await readConfig();let serialized=JSON.stringify(execution);for(const value of [config.geminiApiKey,config.n8nApiKey,config.n8nWebhookSecret,config.toolSecret,config.databaseUrl,config.signingSecret,config.adminPasswordHash])if(value)serialized=serialized.split(value).join('[redacted]');return ok(JSON.parse(serialized));});
