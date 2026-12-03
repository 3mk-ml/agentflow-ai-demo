import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '@/lib/db';
import { endpoint,ok } from '@/lib/http';
import { requireAdmin,rateLimit } from '@/lib/security';

export const POST=endpoint(async request=>{
  await requireAdmin(request); rateLimit(request,'migrate',3);
  const sql=await readFile(path.join(process.cwd(),'database','001_initial.sql'),'utf8');
  const client=await (await db()).connect();
  try { await client.query(sql); return ok({migrated:true,message:'AgentFlow database schema installed.'}); }
  catch(error){ await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
});
