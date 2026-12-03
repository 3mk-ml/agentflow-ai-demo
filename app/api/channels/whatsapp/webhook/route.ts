import { readConfig } from '@/lib/config';
import { parseWhatsAppMessages,parseWhatsAppStatuses,verifyMetaSignature } from '@/lib/channels';
import { ApiError,endpoint } from '@/lib/http';
import { secureEqual } from '@/lib/security';
import { storeInboundMessages,updateWhatsAppStatuses } from '@/services/channels';

export const GET=endpoint(async request=>{
  const config=await readConfig();
  const url=new URL(request.url);
  const mode=url.searchParams.get('hub.mode');
  const token=url.searchParams.get('hub.verify_token')||'';
  const challenge=url.searchParams.get('hub.challenge');
  if(mode!=='subscribe'||!challenge||!config.whatsappWebhookVerifyToken||!secureEqual(token,config.whatsappWebhookVerifyToken))throw new ApiError(403,'WhatsApp webhook verification failed.','INVALID_VERIFY_TOKEN');
  return new Response(challenge,{status:200,headers:{'Content-Type':'text/plain; charset=utf-8'}});
});

export const POST=endpoint(async request=>{
  const config=await readConfig();
  if(!config.whatsappAppSecret)throw new ApiError(503,'WhatsApp inbound messaging is not configured.','WHATSAPP_NOT_CONFIGURED');
  const raw=await request.text();
  if(raw.length>400000)throw new ApiError(413,'Request exceeds the 400 KB limit.');
  if(!verifyMetaSignature(raw,request.headers.get('x-hub-signature-256'),config.whatsappAppSecret))throw new ApiError(401,'WhatsApp signature verification failed.','INVALID_SIGNATURE');
  let payload:any;try{payload=JSON.parse(raw);}catch{throw new ApiError(400,'Expected valid JSON.','INVALID_JSON');}
  const messages=parseWhatsAppMessages(payload);
  const stored=await storeInboundMessages('whatsapp',messages);
  const statuses=await updateWhatsAppStatuses(parseWhatsAppStatuses(payload));
  return Response.json({ok:true,stored,statuses});
});
