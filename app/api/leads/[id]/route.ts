import { z } from 'zod';
import { endpoint,ok,json,ApiError } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { query } from '@/lib/db';
import { upsertLead } from '@/services/business';
export const GET=endpoint(async (request,context)=>{await requireAdmin();const {id}=await context.params;z.string().uuid().parse(id);const lead=(await query('SELECT * FROM leads WHERE id=$1',[id])).rows[0];if(!lead)throw new ApiError(404,'Lead not found.');const activities=(await query('SELECT * FROM lead_activities WHERE lead_id=$1 ORDER BY created_at DESC LIMIT 100',[id])).rows;return ok({...lead,activities});});
export const PATCH=endpoint(async (request,context)=>{await requireAdmin(request);const {id}=await context.params;z.string().uuid().parse(id);return ok(await upsertLead(await json(request),undefined,id));});
