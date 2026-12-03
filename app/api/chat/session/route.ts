import { endpoint,ok } from '@/lib/http';
import { sameOrigin,rateLimit } from '@/lib/security';
import { startSession } from '@/services/chat';
export const POST=endpoint(async request=>{sameOrigin(request);rateLimit(request,'chat-session',20);return ok({sessionId:await startSession(request),status:'open',messages:[]},201);});
