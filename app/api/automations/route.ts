import { endpoint,ok } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { n8nApi } from '@/services/integrations';

const workflows=[
  {id:'AF-01',name:'AF-01 — Customer AI Agent',description:'Gemini agent with persistent Postgres memory and session-bound business tools.',trigger:'Authenticated customer-chat webhook',implemented:true},
  {id:'AF-02',name:'AF-02 — Lead Qualification',description:'Normalize contacts, score against explicit rules, and save CRM records.',trigger:'AI tool call or operator lead form',implemented:true},
  {id:'AF-03',name:'AF-03 — Appointment Booking',description:'Check real availability and atomically prevent overlapping bookings.',trigger:'AI tool call or operator booking form',implemented:true},
  {id:'AF-04',name:'AF-04 — Human Handoff',description:'Persist an escalation, pause the conversation, and notify explicitly enabled Slack or WhatsApp operator channels.',trigger:'Customer request or agent escalation',implemented:true},
  {id:'AF-05',name:'AF-05 — Automated Follow-up',description:'Create Gemini follow-up drafts for consented leads inactive for two days. Never sends email.',trigger:'Business-morning schedule or authenticated operator webhook',implemented:true},
  {id:'AF-06',name:'AF-06 — Email Triage',description:'Classify authenticated email payloads, route them, and store a Gemini reply draft without sending it.',trigger:'Authenticated email intake webhook',implemented:true},
  {id:'AF-07',name:'AF-07 — Document Processing',description:'Extract explicit fields from authenticated invoice or general-document text and store the structured result.',trigger:'Authenticated document intake webhook',implemented:true},
  {id:'AF-99',name:'AF-99 — Error Monitoring',description:'Store real n8n workflow failures without sending external notifications.',trigger:'n8n Error Trigger',implemented:true},
];
export const GET=endpoint(async()=>{
  await requireAdmin();
  let remote:any[]=[];let integrationError:string|undefined;
  try {remote=(await n8nApi('workflows?limit=100')).data||[];}catch(error){integrationError=(error as Error).message;}
  return ok(workflows.map(workflow=>{const actual=remote.find(item=>item.name?.startsWith(workflow.id+' '));return {...workflow,status:!workflow.implemented?'not_configured':integrationError?'unverified':actual?(actual.active?'active':'inactive'):'not_imported',n8nId:actual?.id,integrationError};}));
});
