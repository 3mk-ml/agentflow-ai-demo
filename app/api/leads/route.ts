import { endpoint,ok,json } from '@/lib/http';
import { requireAdmin } from '@/lib/security';
import { query } from '@/lib/db';
import { upsertLead } from '@/services/business';
export const GET=endpoint(async request=>{await requireAdmin();const params=new URL(request.url).searchParams;const search=(params.get('search')||'').slice(0,200);const status=params.get('status');const result=await query(`SELECT * FROM leads WHERE ($1='' OR name ILIKE '%'||$1||'%' OR email ILIKE '%'||$1||'%' OR company ILIKE '%'||$1||'%') AND ($2::text IS NULL OR qualification_status=$2 OR lifecycle_stage=$2) ORDER BY created_at DESC LIMIT 250`,[search,status&&status!=='all'?status:null]);return ok(result.rows);});
export const POST=endpoint(async request=>{await requireAdmin(request);return ok(await upsertLead(await json(request)),201);});
