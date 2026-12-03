import { endpoint,ok } from '@/lib/http';
import { isAdmin } from '@/lib/security';
import { query } from '@/lib/db';
import { diagnostics } from '@/services/integrations';

const emptyMetrics={totalLeads:null,qualifiedLeads:null,appointmentsBooked:null,aiConversations:null,workflowExecutions:null,successfulAutomations:null,failedAutomations:null};
export const GET=endpoint(async()=>{
  const authenticated=await isAdmin();
  const integrations=await diagnostics(authenticated);
  const base={integrations,adminAuthenticated:authenticated,storageAvailable:integrations.supabase.connected,metrics:emptyMetrics,recentActivity:[],leadConversion:[],appointmentTrends:[],handoffs:[]};
  if(!authenticated||!integrations.supabase.connected)return ok(base);
  const metrics=(await query(`SELECT (SELECT count(*)::integer FROM leads) AS "totalLeads",(SELECT count(*)::integer FROM leads WHERE qualification_status='qualified') AS "qualifiedLeads",(SELECT count(*)::integer FROM appointments WHERE status='confirmed') AS "appointmentsBooked",(SELECT count(*)::integer FROM conversations) AS "aiConversations",(SELECT count(*)::integer FROM workflow_runs) AS "workflowExecutions",(SELECT count(*)::integer FROM workflow_runs WHERE status='success') AS "successfulAutomations",(SELECT count(*)::integer FROM workflow_runs WHERE status='failed') AS "failedAutomations"`)).rows[0];
  const recentActivity=(await query(`SELECT id,type,description,created_at FROM lead_activities UNION ALL SELECT id,'handoff',reason,created_at FROM agent_handoffs ORDER BY created_at DESC LIMIT 12`)).rows;
  const leadConversion=(await query('SELECT lifecycle_stage AS stage,count(*)::integer AS count FROM leads GROUP BY lifecycle_stage')).rows;
  const appointmentTrends=(await query("SELECT (starts_at AT TIME ZONE 'Asia/Riyadh')::date::text AS date,count(*)::integer AS count FROM appointments WHERE starts_at >= now()-interval '30 days' AND status!='cancelled' GROUP BY 1 ORDER BY 1")).rows;
  const handoffs=(await query("SELECT id,conversation_id,reason,status,created_at FROM agent_handoffs WHERE status!='resolved' ORDER BY created_at DESC LIMIT 20")).rows;
  return ok({...base,metrics,recentActivity,leadConversion,appointmentTrends,handoffs});
});
