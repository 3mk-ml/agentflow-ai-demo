import { createHmac, timingSafeEqual } from 'node:crypto';

function constantTimeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifySlackSignature(rawBody: string, timestamp: string | null, signature: string | null, secret: string, now = Date.now()) {
  if (!timestamp || !signature || !/^\d+$/.test(timestamp) || !/^v0=[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = `v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${rawBody}`).digest('hex')}`;
  return constantTimeEqual(signature, expected);
}

export function verifyMetaSignature(rawBody: string, signature: string | null, appSecret: string) {
  if (!signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  return constantTimeEqual(signature, expected);
}

export function normalizeWhatsAppNumber(value: string) {
  const normalized = value.replace(/[^0-9]/g, '');
  if (normalized.length < 8 || normalized.length > 15) throw new Error('Use an international WhatsApp number with country code.');
  return normalized;
}

export function channelMessage(value: string) {
  const message = value.trim();
  if (!message) throw new Error('Message cannot be empty.');
  if (message.length > 3000) throw new Error('Message exceeds the 3,000 character limit.');
  return message;
}

export type InboundChannelMessage = {
  externalMessageId: string;
  sender?: string;
  recipient?: string;
  content: string;
  payload: unknown;
};
export type WhatsAppDeliveryStatus = { externalMessageId: string; recipient?: string; status: 'sent'|'delivered'|'read'|'failed'; payload: unknown };

export function parseSlackMessages(payload: any): InboundChannelMessage[] {
  if (payload?.type !== 'event_callback' || payload.event?.type !== 'message' || payload.event?.subtype || payload.event?.bot_id) return [];
  const event = payload.event;
  if (typeof event.event_ts !== 'string' || typeof event.text !== 'string') return [];
  return [{ externalMessageId:event.client_msg_id || event.event_ts, sender:event.user, recipient:event.channel, content:event.text, payload:event }];
}

export function parseWhatsAppMessages(payload: any): InboundChannelMessage[] {
  const output: InboundChannelMessage[] = [];
  for (const entry of Array.isArray(payload?.entry) ? payload.entry : []) for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
    const value = change?.value;
    for (const message of Array.isArray(value?.messages) ? value.messages : []) {
      const content = message?.text?.body || message?.button?.text || message?.interactive?.button_reply?.title || message?.interactive?.list_reply?.title;
      if (typeof message?.id === 'string' && typeof content === 'string') output.push({ externalMessageId:message.id, sender:message.from, recipient:value?.metadata?.display_phone_number, content, payload:message });
    }
  }
  return output;
}

export function parseWhatsAppStatuses(payload: any): WhatsAppDeliveryStatus[] {
  const output: WhatsAppDeliveryStatus[]=[];
  for(const entry of Array.isArray(payload?.entry)?payload.entry:[])for(const change of Array.isArray(entry?.changes)?entry.changes:[])for(const status of Array.isArray(change?.value?.statuses)?change.value.statuses:[]){
    if(typeof status?.id==='string'&&['sent','delivered','read','failed'].includes(status?.status))output.push({externalMessageId:status.id,recipient:status.recipient_id,status:status.status,payload:status});
  }
  return output;
}
