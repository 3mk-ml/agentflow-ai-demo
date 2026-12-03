import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { readConfig } from '@/lib/config';
import { query } from '@/lib/db';
import { ApiError,fetchWithRetry } from '@/lib/http';
import { signToken,verifyToken } from '@/lib/security';

export async function getSessionId() {
  const config=await readConfig();
  return verifyToken((await cookies()).get('af_session')?.value,config.signingSecret,'customer')?.id;
}
export async function startSession(request:Request) {
  const config=await readConfig();
  if(!config.signingSecret)throw new ApiError(503,'An operator must complete local setup before chat is available.','SETUP_REQUIRED');
  const id=randomUUID();
  await query('INSERT INTO conversations(id) VALUES($1)',[id]);
  (await cookies()).set('af_session',signToken({id,role:'customer',exp:Date.now()+30*86400000},config.signingSecret),{httpOnly:true,sameSite:'lax',secure:new URL(request.url).protocol==='https:',path:'/',maxAge:30*86400});
  return id;
}
export async function sendChat(sessionId:string,message:string) {
  const config=await readConfig();
  if(!config.n8nWebhookUrl||!config.n8nWebhookSecret) throw new ApiError(503,'The AI workflow webhook is not configured. An operator must import, authenticate, and activate AF-01 in n8n.','N8N_WEBHOOK_NOT_CONFIGURED');
  const locked=await query("UPDATE conversations SET processing_until=now()+interval '3 minutes' WHERE id=$1 AND status='open' AND (processing_until IS NULL OR processing_until<now()) RETURNING id",[sessionId]);
  if(!locked.rows[0]) throw new ApiError(409,'This conversation is awaiting a human or processing another message.','CONVERSATION_BUSY');
  let runId:string|undefined;
  try {
    await query("INSERT INTO messages(conversation_id,role,content) VALUES($1,'user',$2)",[sessionId,message]);
    runId=(await query("INSERT INTO workflow_runs(workflow_name,status,details) VALUES('AF-01 — Customer AI Agent','running',$1) RETURNING id",[JSON.stringify({sessionId})])).rows[0].id;
    // Do not retry a mutating workflow automatically: its tools might already have committed.
    const response=await fetchWithRetry(config.n8nWebhookUrl,{method:'POST',headers:{'content-type':'application/json','x-agentflow-webhook':config.n8nWebhookSecret},body:JSON.stringify({sessionId,message,requestId:runId})},1,120000);
    if(!response.ok)throw new ApiError(503,'The n8n AI workflow failed. A tool may have completed before the error; check stored records before retrying.','N8N_WORKFLOW_FAILED');
    let raw=await response.json();
    if(Array.isArray(raw))raw=raw[0];
    const output=z.object({output:z.string().trim().min(1).max(20000),executionId:z.union([z.string(),z.number()]).optional()}).safeParse(raw);
    if(!output.success)throw new ApiError(502,'The n8n workflow returned an invalid response. Expected a nonempty output field.','INVALID_WORKFLOW_RESPONSE');
    const reply=output.data.output;
    await query("INSERT INTO messages(conversation_id,role,content) VALUES($1,'assistant',$2)",[sessionId,reply]);
    await query("UPDATE workflow_runs SET status='success',finished_at=now(),execution_id=$2 WHERE id=$1",[runId,output.data.executionId?.toString()||null]);
    return {reply,sessionId,executionId:output.data.executionId?.toString()};
  } catch(error) {
    const message=error instanceof ApiError?error.message:'AI workflow could not be reached or returned invalid JSON. Check records before retrying.';
    if(runId)await query("UPDATE workflow_runs SET status='failed',finished_at=now(),error=$2 WHERE id=$1",[runId,message]);
    await query("INSERT INTO workflow_errors(workflow_name,message,retryable) VALUES('AF-01 — Customer AI Agent',$1,false)",[message]);
    throw error;
  } finally { await query('UPDATE conversations SET processing_until=NULL,updated_at=now() WHERE id=$1',[sessionId]); }
}
