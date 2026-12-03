import { endpoint,ok } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { query } from '@/lib/db';
export const GET=endpoint(async()=>{await requireAdmin();return ok((await query('SELECT f.*,l.name AS customer_name,l.email AS customer_email FROM follow_up_actions f JOIN leads l ON l.id=f.lead_id ORDER BY f.created_at DESC LIMIT 100')).rows);});
