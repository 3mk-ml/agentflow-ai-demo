import { z } from 'zod';
import { endpoint,ok,json,ApiError } from '@/lib/http';
import { requireTool,rateLimit } from '@/lib/security';
import { query } from '@/lib/db';
import { ensureSession,upsertLead,availability,appointmentTypeSchema,bookAppointment,handoff,searchKnowledge,createFollowups,triageEmail,processDocument } from '@/services/business';

export const maxDuration=300;
export const POST=endpoint(async(request,context)=>{
  await requireTool(request);rateLimit(request,'tools',120);
  const {tool}=await context.params;
  const input=await json(request);
  if(tool==='record_error') {
    const data=z.object({workflowName:z.string().max(200),executionId:z.union([z.string().max(200),z.number()]).optional(),message:z.string().max(4000),retryable:z.boolean().default(false)}).parse(input);
    const record=(await query('INSERT INTO workflow_errors(workflow_name,execution_id,message,retryable) VALUES($1,$2,$3,$4) RETURNING id,created_at',[data.workflowName,data.executionId?.toString()||null,data.message,data.retryable])).rows[0];
    return ok(record,201);
  }
  if(tool==='follow_up')return ok(await createFollowups());
  if(tool==='email_triage')return ok(await triageEmail(input),201);
  if(tool==='process_document')return ok(await processDocument(input),201);
  const {sessionId}=z.object({sessionId:z.string().uuid()}).parse(input);
  const session=await ensureSession(sessionId);
  if(session.status!=='open'&&['create_or_update_lead','book_appointment'].includes(tool))throw new ApiError(409,'This conversation is awaiting an operator. Business changes are paused until the handoff is resolved.','HANDOFF_ACTIVE');
  switch(tool) {
    case 'search_knowledge_base': {const {query}=z.object({query:z.string().trim().min(2).max(2000)}).parse(input);return ok(await searchKnowledge(query));}
    case 'create_or_update_lead':return ok(await upsertLead(input,sessionId));
    case 'check_appointment_availability':{const data=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),type:appointmentTypeSchema.default('discovery')}).parse(input);return ok(await availability(data.date,data.type));}
    case 'book_appointment':return ok(await bookAppointment(input,sessionId),201);
    case 'request_human_handoff':{const {reason}=z.object({reason:z.string().trim().min(3).max(2000)}).parse(input);return ok(await handoff(sessionId,reason),201);}
    case 'get_lead_status':{const lead=(await query('SELECT l.id,l.name,l.service_interest,l.score,l.qualification_status,l.lifecycle_stage FROM leads l JOIN conversation_leads cl ON cl.lead_id=l.id WHERE cl.conversation_id=$1',[sessionId])).rows[0];if(!lead)throw new ApiError(404,'No lead is associated with this conversation.','NOT_FOUND');return ok(lead);}
    default:throw new ApiError(404,'This tool is not implemented.','TOOL_NOT_FOUND');
  }
});
