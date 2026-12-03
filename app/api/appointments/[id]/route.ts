import { z } from 'zod';
import { endpoint,ok,json,ApiError } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { query } from '@/lib/db';
export const PATCH=endpoint(async(request,context)=>{await requireAdmin(request);const {id}=await context.params;z.string().uuid().parse(id);const {status}=z.object({status:z.enum(['cancelled','completed'])}).parse(await json(request));const row=(await query('UPDATE appointments SET status=$2 WHERE id=$1 RETURNING *',[id,status])).rows[0];if(!row)throw new ApiError(404,'Appointment not found.');return ok(row);});
