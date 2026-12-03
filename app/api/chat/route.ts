import { z } from 'zod';
import { endpoint,ok,json } from '@/lib/http';
import { sameOrigin,rateLimit } from '@/lib/security';
import { query } from '@/lib/db';
import { getSessionId,startSession,sendChat } from '@/services/chat';
import { ensureSession } from '@/services/business';
export const maxDuration=180;
export const GET=endpoint(async()=>{const sessionId=await getSessionId();if(!sessionId)return ok({sessionId:null,status:null,messages:[],handoffs:[]});const session=await ensureSession(sessionId);const messages=(await query('SELECT id,role,content,created_at,tool_details FROM (SELECT * FROM messages WHERE conversation_id=$1 ORDER BY created_at DESC LIMIT 100) m ORDER BY created_at ASC',[sessionId])).rows;const handoffs=(await query('SELECT id,reason,status,created_at FROM agent_handoffs WHERE conversation_id=$1 ORDER BY created_at DESC',[sessionId])).rows;return ok({sessionId,status:session.status,messages,handoffs});});
export const POST=endpoint(async request=>{sameOrigin(request);rateLimit(request,'chat',30);const {message}=z.object({message:z.string().trim().min(1).max(4000)}).parse(await json(request));const sessionId=await getSessionId()||await startSession(request);return ok(await sendChat(sessionId,message));});
