import { z } from 'zod';
import { endpoint,ok,json,ApiError } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { transaction,query } from '@/lib/db';
export const GET=endpoint(async()=>{await requireAdmin();return ok((await query('SELECT * FROM agent_handoffs ORDER BY created_at DESC LIMIT 100')).rows);});
export const PATCH=endpoint(async request=>{await requireAdmin(request);const {id,status}=z.object({id:z.string().uuid(),status:z.enum(['assigned','resolved'])}).parse(await json(request));return ok(await transaction(async client=>{const row=(await client.query('UPDATE agent_handoffs SET status=$2 WHERE id=$1 RETURNING *',[id,status])).rows[0];if(!row)throw new ApiError(404,'Handoff not found.');if(status==='resolved')await client.query("UPDATE conversations SET status='open',updated_at=now() WHERE id=$1",[row.conversation_id]);return row;}));});
