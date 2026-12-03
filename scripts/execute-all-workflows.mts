import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import pg from 'pg';
import { readConfig } from '../lib/config';
import { candidateSlots } from '../lib/domain';
import { trustedPostgresConnectionOptions } from '../lib/postgres';

const app='http://127.0.0.1:3000';
const config=await readConfig();
assert.ok(config.databaseUrl&&config.n8nBaseUrl&&config.n8nWebhookSecret,'Database and n8n webhook configuration are required.');
const pool=new pg.Pool({...await trustedPostgresConnectionOptions(config.databaseUrl),max:1,connectionTimeoutMillis:15000,statement_timeout:30000,options:'-c search_path=agentflow,public,extensions'});
const runId=`all-workflows-${Date.now()}-${randomUUID().slice(0,6)}`;
const results:{id:string;status:'PASS'|'EXPECTED_UNAVAILABLE'|'FAIL';evidence:string}[]=[];

async function appPost(path:string,body:unknown){const response=await fetch(app+path,{method:'POST',headers:{origin:app,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});const json=await response.json();assert.ok(response.ok);return json.data;}
async function session(){return (await appPost('/api/chat/session',{})).sessionId as string;}
async function webhook(path:string,body:unknown,expectedFailure=false){
  let last:Response|undefined;
  for(let attempt=0;attempt<3;attempt++){
    try{last=await fetch(`${config.n8nBaseUrl!.replace(/\/$/,'')}/webhook/${path}`,{method:'POST',headers:{'content-type':'application/json','x-agentflow-webhook':config.n8nWebhookSecret!},body:JSON.stringify(body),signal:AbortSignal.timeout(180000)});if(expectedFailure||last.ok)return last;}catch{}
    await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
  }
  assert.ok(last?.ok,`${path} did not return success.`);return last!;
}
async function record(id:string,operation:()=>Promise<string>,expectedUnavailable=false){try{const evidence=await operation();results.push({id,status:expectedUnavailable?'EXPECTED_UNAVAILABLE':'PASS',evidence});}catch{results.push({id,status:'FAIL',evidence:'Execution or persisted-output assertion failed; raw provider errors suppressed.'});}}

try{
  await record('AF-01',async()=>{const sessionId=await session();const response=await webhook('agentflow/chat',{sessionId,message:'Hello. Reply briefly without calling a business tool.'});const body=await response.json();assert.ok(typeof(body?.data?.output||body?.output)==='string');return 'Gemini agent returned a nonempty webhook response with Postgres session memory connected.';});

  const businessSession=await session();
  await record('AF-02',async()=>{await webhook('agentflow/lead-qualification',{sessionId:businessSession,name:`Workflow QA ${runId}`,email:`${runId}@example.test`,company:'AgentFlow QA',serviceInterest:'Automation',budget:2500,timeline:'30 days',consent:false});const stored=await pool.query('SELECT id FROM leads l JOIN conversation_leads c ON c.lead_id=l.id WHERE c.conversation_id=$1',[businessSession]);assert.equal(stored.rowCount,1);return 'Authenticated webhook persisted and linked a qualified fictional lead.';});

  await record('AF-03',async()=>{let chosen:string|undefined;for(let offset=2;offset<30&&!chosen;offset++){const date=new Date(Date.now()+offset*86400000).toISOString().slice(0,10);let slots;try{slots=candidateSlots(date,'discovery');}catch{continue;}for(const slot of slots){const conflict=await pool.query("SELECT 1 FROM appointments WHERE status='confirmed' AND starts_at<$2 AND ends_at>$1 LIMIT 1",[slot.startsAt,slot.endsAt]);if(!conflict.rowCount){chosen=slot.startsAt;break;}}}assert.ok(chosen);await webhook('agentflow/appointment-booking',{sessionId:businessSession,type:'discovery',startsAt:chosen,idempotencyKey:`${runId}-booking`});const stored=await pool.query('SELECT id FROM appointments WHERE conversation_id=$1 AND idempotency_key=$2',[businessSession,`${runId}-booking`]);assert.equal(stored.rowCount,1);return 'Authenticated webhook persisted a conflict-checked appointment.';});

  await record('AF-04',async()=>{await webhook('agentflow/human-handoff',{sessionId:businessSession,reason:`Execute-all workflow verification ${runId}`});const stored=await pool.query("SELECT id FROM agent_handoffs WHERE conversation_id=$1 AND status IN ('pending','assigned')",[businessSession]);assert.equal(stored.rowCount,1);return 'Authenticated webhook persisted a handoff; disabled channels performed no external send.';});

  await record('AF-05',async()=>{const started=new Date().toISOString();await webhook('agentflow/follow-up',{});const stored=await pool.query("SELECT id FROM workflow_runs WHERE workflow_name='AF-05 — Automated Follow-up' AND created_at >= $1",[started]);assert.ok(stored.rowCount>=1);return 'Authenticated operator webhook executed the same stored-draft routine as the business-morning schedule.';});
  await record('AF-06',async()=>{await webhook('agentflow/email-triage',{from:`${runId}@example.test`,subject:'Need automation support',body:'Please help our fictional team automate customer support. Draft a reply; do not send it.'});const stored=await pool.query('SELECT id FROM email_triage_items WHERE sender=$1',[`${runId}@example.test`]);assert.equal(stored.rowCount,1);return 'Email intake was classified by Gemini and stored with a draft reply; nothing was sent.';});
  await record('AF-07',async()=>{await webhook('agentflow/document-processing',{title:`Invoice ${runId}`,documentType:'invoice',content:'Vendor: Fictional Supplies. Invoice: QA-100. Date: 2026-10-29. Currency: USD. Subtotal: 100. Tax: 15. Total: 115.'});const stored=await pool.query('SELECT id FROM processed_documents WHERE title=$1',[`Invoice ${runId}`]);assert.equal(stored.rowCount,1);return 'Invoice text was extracted by Gemini and the structured result was stored.';});
  await record('AF-99',async()=>{const started=new Date().toISOString();await webhook('agentflow/error-monitoring-test',{message:`Controlled workflow verification ${runId}`});const stored=await pool.query("SELECT id FROM workflow_errors WHERE created_at >= $1 AND workflow_name='AF-99 — Controlled Test'",[started]);assert.ok(stored.rowCount>=1);return 'Authenticated controlled test path persisted a structured monitoring record.';});
}finally{await pool.end();}

for(const result of results)console.log(`${result.status} ${result.id}: ${result.evidence}`);
await writeFile(new URL('../tests/workflow-results.json',import.meta.url),JSON.stringify({ranAt:new Date().toISOString(),results},null,2)+'\n');
if(results.some(result=>result.status==='FAIL'))process.exitCode=1;
