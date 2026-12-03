import { z } from 'zod';
import { endpoint,ok } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { availability,appointmentTypeSchema } from '@/services/business';
export const GET=endpoint(async request=>{await requireAdmin();const params=new URL(request.url).searchParams;const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(params.get('date'));const type=appointmentTypeSchema.parse(params.get('type')||'discovery');return ok(await availability(date,type));});
