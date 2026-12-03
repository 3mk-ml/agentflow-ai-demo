import { z } from 'zod';
import { endpoint,ok,json } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { query } from '@/lib/db';
import { ingestKnowledge } from '@/services/business';
export const maxDuration=300;
export const GET=endpoint(async()=>{await requireAdmin();return ok((await query('SELECT * FROM knowledge_documents ORDER BY created_at DESC LIMIT 200')).rows);});
export const POST=endpoint(async request=>{await requireAdmin(request);const input=z.object({title:z.string().trim().min(2).max(200),content:z.string().trim().min(20).max(100000)}).parse(await json(request));return ok(await ingestKnowledge(input.title,input.content),201);});
