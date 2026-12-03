import { readConfig, type Config } from '@/lib/config';
import { channelMessage, normalizeWhatsAppNumber, type InboundChannelMessage, type WhatsAppDeliveryStatus } from '@/lib/channels';
import { query } from '@/lib/db';
import { ApiError, fetchWithRetry } from '@/lib/http';

export type ChannelName = 'slack' | 'whatsapp';
export type DeliveryResult = { channel: ChannelName; delivered: boolean; message: string; externalMessageId?: string };

async function responseJson(response: Response) {
  try { return await response.json(); } catch { return {}; }
}

async function recordMessage(channel: ChannelName, direction: 'inbound'|'outbound', data: { externalMessageId?: string; conversationId?: string; sender?: string; recipient?: string; content: string; status: string; payload?: unknown }) {
  try {
    await query(`INSERT INTO channel_messages(channel,direction,external_message_id,conversation_id,sender,recipient,content,status,payload)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT(channel,external_message_id) WHERE external_message_id IS NOT NULL DO UPDATE SET status=EXCLUDED.status,payload=EXCLUDED.payload`,
      [channel,direction,data.externalMessageId||null,data.conversationId||null,data.sender||null,data.recipient||null,data.content,data.status,JSON.stringify(data.payload||{})]);
  } catch { /* A provider send must not be misreported as failed only because audit storage is unavailable. */ }
}

export async function channelDiagnostics(config: Config, check: boolean) {
  const slackConfigured = Boolean(config.slackBotToken && config.slackChannelId);
  const whatsappConfigured = Boolean(config.whatsappAccessToken && config.whatsappPhoneNumberId && config.whatsappGraphVersion);
  const slack = { configured:slackConfigured, connected:false, message:slackConfigured?'Not checked.':'Bot token and target channel ID required.' };
  const whatsapp = { configured:whatsappConfigured, connected:false, message:whatsappConfigured?'Not checked.':'Access token, phone-number ID, and Graph API version required.' };
  if (!check) return { slack,whatsapp };
  await Promise.allSettled([
    (async()=>{
      if (!slackConfigured) return;
      try {
        const response=await fetchWithRetry('https://slack.com/api/auth.test',{method:'POST',headers:{Authorization:`Bearer ${config.slackBotToken}`}},1,7000);
        const body=await responseJson(response);
        slack.connected=Boolean(response.ok && body.ok);
        slack.message=slack.connected ? `Slack API verified${config.slackSigningSecret?' with signed inbound webhooks.':'; add a signing secret for inbound webhooks.'}` : 'Slack rejected the bot token.';
      } catch { slack.message='Slack is unreachable.'; }
    })(),
    (async()=>{
      if (!whatsappConfigured) return;
      try {
        const version=encodeURIComponent(config.whatsappGraphVersion!);
        const phone=encodeURIComponent(config.whatsappPhoneNumberId!);
        const response=await fetchWithRetry(`https://graph.facebook.com/${version}/${phone}?fields=display_phone_number,verified_name`,{headers:{Authorization:`Bearer ${config.whatsappAccessToken}`}},1,7000);
        whatsapp.connected=response.ok;
        whatsapp.message=response.ok ? `WhatsApp phone identity verified${config.whatsappAppSecret&&config.whatsappWebhookVerifyToken?' with signed inbound webhooks.':'; add webhook tokens for inbound messages.'}` : 'WhatsApp rejected the saved phone identity or access token.';
      } catch { whatsapp.message='WhatsApp Cloud API is unreachable.'; }
    })(),
  ]);
  return { slack,whatsapp };
}

async function sendSlack(config: Config, content: string, conversationId?: string): Promise<DeliveryResult> {
  if (!config.slackBotToken || !config.slackChannelId) throw new ApiError(503,'Slack is not configured.','SLACK_NOT_CONFIGURED');
  const response=await fetchWithRetry('https://slack.com/api/chat.postMessage',{method:'POST',headers:{Authorization:`Bearer ${config.slackBotToken}`,'Content-Type':'application/json'},body:JSON.stringify({channel:config.slackChannelId,text:content})},1,10000);
  const body=await responseJson(response);
  if (!response.ok || !body.ok) throw new ApiError(502,'Slack did not accept the message. Check the bot scope and target channel.','SLACK_SEND_FAILED');
  await recordMessage('slack','outbound',{externalMessageId:body.ts,conversationId,recipient:config.slackChannelId,content,status:'sent',payload:{channel:body.channel,ts:body.ts}});
  return { channel:'slack',delivered:true,message:'Slack accepted the message.',externalMessageId:body.ts };
}

async function sendWhatsApp(config: Config, content: string, conversationId?: string): Promise<DeliveryResult> {
  if (!config.whatsappAccessToken || !config.whatsappPhoneNumberId || !config.whatsappGraphVersion || !config.whatsappOperatorNumber) throw new ApiError(503,'WhatsApp is not fully configured.','WHATSAPP_NOT_CONFIGURED');
  let recipient: string;
  try { recipient=normalizeWhatsAppNumber(config.whatsappOperatorNumber); } catch (error) { throw new ApiError(400,(error as Error).message,'WHATSAPP_NUMBER_INVALID'); }
  const version=encodeURIComponent(config.whatsappGraphVersion);
  const phone=encodeURIComponent(config.whatsappPhoneNumberId);
  const response=await fetchWithRetry(`https://graph.facebook.com/${version}/${phone}/messages`,{method:'POST',headers:{Authorization:`Bearer ${config.whatsappAccessToken}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:recipient,type:'text',text:{preview_url:false,body:content}})},1,10000);
  const body=await responseJson(response);
  const messageId=body?.messages?.[0]?.id;
  if (!response.ok || typeof messageId!=='string') throw new ApiError(502,'WhatsApp did not accept the message. Check the recipient opt-in, conversation window, token, and phone ID.','WHATSAPP_SEND_FAILED');
  await recordMessage('whatsapp','outbound',{externalMessageId:messageId,conversationId,recipient,content,status:'accepted',payload:{messageId}});
  return { channel:'whatsapp',delivered:true,message:'WhatsApp accepted the message.',externalMessageId:messageId };
}

export async function sendChannelMessage(channel: ChannelName, rawContent: string, options: { conversationId?: string; explicitTest?: boolean } = {}) {
  let content: string;
  try { content=channelMessage(rawContent); } catch (error) { throw new ApiError(400,(error as Error).message,'INVALID_MESSAGE'); }
  const config=await readConfig();
  const enabled=channel==='slack' ? config.slackNotificationsEnabled : config.whatsappNotificationsEnabled;
  if (!enabled && !options.explicitTest) return { channel,delivered:false,message:`${channel==='slack'?'Slack':'WhatsApp'} notifications are disabled.` } satisfies DeliveryResult;
  return channel==='slack' ? sendSlack(config,content,options.conversationId) : sendWhatsApp(config,content,options.conversationId);
}

export async function notifyHandoff(conversationId: string, reason: string) {
  const content=`AgentFlow human handoff requested\nConversation: ${conversationId}\nReason: ${channelMessage(reason).slice(0,1000)}`;
  const channels: ChannelName[]=['slack','whatsapp'];
  return Promise.all(channels.map(async channel=>{
    try { return await sendChannelMessage(channel,content,{conversationId}); }
    catch (error) { return {channel,delivered:false,message:error instanceof ApiError?error.message:'Notification failed.'} satisfies DeliveryResult; }
  }));
}

export async function storeInboundMessages(channel: ChannelName, messages: InboundChannelMessage[]) {
  for (const message of messages) await query(`INSERT INTO channel_messages(channel,direction,external_message_id,sender,recipient,content,status,payload)
    VALUES($1,'inbound',$2,$3,$4,$5,'received',$6)
    ON CONFLICT(channel,external_message_id) WHERE external_message_id IS NOT NULL DO NOTHING`,
    [channel,message.externalMessageId,message.sender||null,message.recipient||null,message.content,JSON.stringify(message.payload)]);
  return messages.length;
}

export async function updateWhatsAppStatuses(statuses: WhatsAppDeliveryStatus[]) {
  let updated=0;
  for(const status of statuses){const result=await query(`UPDATE channel_messages SET status=$2,payload=payload||$3::jsonb WHERE channel='whatsapp' AND external_message_id=$1`,[status.externalMessageId,status.status,JSON.stringify({deliveryStatus:status.payload})]);updated+=result.rowCount||0;}
  return updated;
}
