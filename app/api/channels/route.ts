import { z } from 'zod';
import { endpoint,json,ok } from '@/lib/http';
import { rateLimit,requireAdmin } from '@/lib/security';
import { sendChannelMessage } from '@/services/channels';

const schema=z.object({channel:z.enum(['slack','whatsapp'])}).strict();

export const POST=endpoint(async request=>{
  await requireAdmin(request);
  rateLimit(request,'channel-test',5);
  const {channel}=schema.parse(await json(request));
  return ok(await sendChannelMessage(channel,`AgentFlow ${channel==='slack'?'Slack':'WhatsApp'} connection test. This message was sent by the signed-in operator.`,{explicitTest:true}));
});
