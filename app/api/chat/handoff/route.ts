import { z } from 'zod';
import { endpoint,ok,json } from '@/lib/http';
import { sameOrigin,requireSession,rateLimit } from '@/lib/security';
import { ensureSession,handoff } from '@/services/business';
export const POST=endpoint(async request=>{sameOrigin(request);rateLimit(request,'handoff',10);const sessionId=await requireSession();await ensureSession(sessionId);const {reason}=z.object({reason:z.string().trim().min(3).max(2000)}).parse(await json(request));return ok(await handoff(sessionId,reason),201);});
