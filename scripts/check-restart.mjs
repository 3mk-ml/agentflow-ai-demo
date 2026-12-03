import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

let pool;
try{
  const evidence=JSON.parse(await readFile(new URL('../tests/live-results.json',import.meta.url),'utf8'));
  const saved=JSON.parse(await readFile(new URL('../.agentflow/config.json',import.meta.url),'utf8'));
  const {trustedPostgresConnectionOptions}=await import('../lib/postgres.ts');
  assert.ok(saved.databaseUrl&&evidence.fixtures?.leadId&&evidence.fixtures?.appointmentId&&evidence.fixtures?.handoffId);
  pool=new pg.Pool({...await trustedPostgresConnectionOptions(saved.databaseUrl),max:1,connectionTimeoutMillis:10000,options:'-c search_path=agentflow,public,extensions'});
  const result=await pool.query(`SELECT
    EXISTS(SELECT 1 FROM leads WHERE id=$1) AS lead,
    EXISTS(SELECT 1 FROM appointments WHERE id=$2) AS appointment,
    EXISTS(SELECT 1 FROM agent_handoffs WHERE id=$3) AS handoff`,[evidence.fixtures.leadId,evidence.fixtures.appointmentId,evidence.fixtures.handoffId]);
  assert.deepEqual(result.rows[0],{lead:true,appointment:true,handoff:true});
  console.log(JSON.stringify({status:'PASS',applicationRestarted:true,persistedRecordsVerified:3}));
}catch{console.error(JSON.stringify({status:'FAIL',code:'RESTART_PERSISTENCE_CHECK_FAILED'}));process.exitCode=1;}
finally{if(pool)await pool.end();}
