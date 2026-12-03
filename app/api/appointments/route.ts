import { endpoint,ok,json } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { query } from '@/lib/db';
import { bookAppointment } from '@/services/business';
export const GET=endpoint(async()=>{await requireAdmin();return ok((await query('SELECT a.*,l.name AS customer_name,l.email AS customer_email FROM appointments a JOIN leads l ON l.id=a.lead_id ORDER BY a.starts_at DESC LIMIT 250')).rows);});
export const POST=endpoint(async request=>{await requireAdmin(request);return ok(await bookAppointment(await json(request)),201);});
