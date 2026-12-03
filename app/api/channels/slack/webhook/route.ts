import { readConfig } from '@/lib/config';
import { parseSlackMessages,verifySlackSignature } from '@/lib/channels';
import { ApiError,endpoint } from '@/lib/http';
import { storeInboundMessages } from '@/services/channels';

export const POST=endpoint(async request=>{
  const config=await readConfig();
  if(!config.slackSigningSecret)throw new ApiError(503,'Slack inbound messaging is not configured.','SLACK_NOT_CONFIGURED');
  const raw=await request.text();
  if(raw.length>400000)throw new ApiError(413,'Request exceeds the 400 KB limit.');
  if(!verifySlackSignature(raw,request.headers.get('x-slack-request-timestamp'),request.headers.get('x-slack-signature'),config.slackSigningSecret))throw new ApiError(401,'Slack signature verification failed.','INVALID_SIGNATURE');
  let payload:any;try{payload=JSON.parse(raw);}catch{throw new ApiError(400,'Expected valid JSON.','INVALID_JSON');}
  if(payload?.type==='url_verification'&&typeof payload.challenge==='string')return Response.json({challenge:payload.challenge});
  const messages=parseSlackMessages(payload);
  const stored=await storeInboundMessages('slack',messages);
  return Response.json({ok:true,stored});
});
