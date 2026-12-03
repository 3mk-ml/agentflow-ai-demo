import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { query } from '../lib/db';
async function main() {
  const sql=await readFile(path.join(process.cwd(),'database','001_initial.sql'),'utf8');
  try {await query(sql);console.log('AgentFlow database migration completed.');process.exit(0);}
  catch {console.error('Database migration failed. Verify the configured Supabase connection and required extension/schema permissions.');process.exit(1);}
}
void main();
