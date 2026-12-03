import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { endpoint,ok } from '@/lib/http';
import { requireAdmin,rateLimit } from '@/lib/security';
import { ingestKnowledge } from '@/services/business';
export const POST=endpoint(async request=>{await requireAdmin(request);rateLimit(request,'demo-ingestion',3);const demo=JSON.parse(await readFile(path.join(process.cwd(),'database','demo-business.json'),'utf8'));return ok(await ingestKnowledge(demo.title,demo.content),201);});
