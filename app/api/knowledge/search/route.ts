import { z } from 'zod';
import { endpoint,ok,json } from '@/lib/http';
import { requireAdmin,rateLimit } from '@/lib/security';
import { searchKnowledge } from '@/services/business';
export const POST=endpoint(async request=>{await requireAdmin(request);rateLimit(request,'retrieval',30);const {query}=z.object({query:z.string().trim().min(2).max(2000)}).parse(await json(request));return ok(await searchKnowledge(query));});
