import { endpoint,ok } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { n8nApi } from '@/services/integrations';
export const GET=endpoint(async()=>{await requireAdmin();const response=await n8nApi('executions?limit=100&includeData=false');const workflows=await n8nApi('workflows?limit=100');return ok((response.data||[]).map((item:any)=>({...item,workflowName:(workflows.data||[]).find((w:any)=>w.id===item.workflowId)?.name||item.workflowId,status:item.status||(item.finished?'success':'running')})));});
