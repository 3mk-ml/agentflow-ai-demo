import { endpoint,ok } from '@/lib/http';
import { requireAdmin,rateLimit } from '@/lib/security';
import { createFollowups } from '@/services/business';
export const maxDuration=300;
export const POST=endpoint(async request=>{await requireAdmin(request);rateLimit(request,'follow-up',3);return ok(await createFollowups());});
