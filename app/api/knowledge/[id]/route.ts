import { z } from 'zod';
import { endpoint,ok,ApiError } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { query } from '@/lib/db';
export const DELETE=endpoint(async(request,context)=>{await requireAdmin(request);const {id}=await context.params;z.string().uuid().parse(id);const result=await query('DELETE FROM knowledge_documents WHERE id=$1 RETURNING id',[id]);if(!result.rows[0])throw new ApiError(404,'Document not found.');return ok({deleted:true,id});});
