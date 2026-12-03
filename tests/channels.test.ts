import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { channelMessage,normalizeWhatsAppNumber,parseSlackMessages,parseWhatsAppMessages,parseWhatsAppStatuses,verifyMetaSignature,verifySlackSignature } from '../lib/channels';

test('Slack signatures require a matching HMAC and a fresh timestamp',()=>{
  const body=JSON.stringify({type:'event_callback'}), secret='slack-test-signing-secret', timestamp='1793221200';
  const signature=`v0=${createHmac('sha256',secret).update(`v0:${timestamp}:${body}`).digest('hex')}`;
  const now=Number(timestamp)*1000;
  assert.equal(verifySlackSignature(body,timestamp,signature,secret,now),true);
  assert.equal(verifySlackSignature(body,timestamp,signature,secret,now+301000),false);
  assert.equal(verifySlackSignature(body+' ',timestamp,signature,secret,now),false);
  assert.equal(verifySlackSignature(body,timestamp,'v0=bad',secret,now),false);
});

test('Meta signatures verify the exact raw request body',()=>{
  const body=JSON.stringify({object:'whatsapp_business_account'}), secret='meta-test-app-secret';
  const signature=`sha256=${createHmac('sha256',secret).update(body).digest('hex')}`;
  assert.equal(verifyMetaSignature(body,signature,secret),true);
  assert.equal(verifyMetaSignature(body+'\n',signature,secret),false);
  assert.equal(verifyMetaSignature(body,null,secret),false);
});

test('channel messages and WhatsApp recipients are normalized with limits',()=>{
  assert.equal(channelMessage('  hello operator  '),'hello operator');
  assert.equal(normalizeWhatsAppNumber('+966 50 123 4567'),'966501234567');
  assert.throws(()=>channelMessage('   '),/empty/);
  assert.throws(()=>channelMessage('x'.repeat(3001)),/3,000/);
  assert.throws(()=>normalizeWhatsAppNumber('123'),/international/);
});

test('Slack parser accepts only human message events',()=>{
  const message={type:'event_callback',event:{type:'message',event_ts:'123.456',client_msg_id:'client-1',user:'U1',channel:'C1',text:'Need help'}};
  assert.deepEqual(parseSlackMessages(message).map(item=>({id:item.externalMessageId,content:item.content})),[{id:'client-1',content:'Need help'}]);
  assert.deepEqual(parseSlackMessages({...message,event:{...message.event,bot_id:'B1'}}),[]);
  assert.deepEqual(parseSlackMessages({type:'url_verification',challenge:'abc'}),[]);
});

test('WhatsApp parser extracts text and interactive replies without trusting other payload fields',()=>{
  const payload={entry:[{changes:[{value:{metadata:{display_phone_number:'15550000000'},messages:[
    {id:'wamid.1',from:'966500000000',text:{body:'Hello'}},
    {id:'wamid.2',from:'966500000000',interactive:{button_reply:{title:'Talk to human'}}},
    {id:'wamid.3',from:'966500000000',image:{id:'media-1'}},
  ]}}]}]};
  assert.deepEqual(parseWhatsAppMessages(payload).map(item=>[item.externalMessageId,item.content]),[['wamid.1','Hello'],['wamid.2','Talk to human']]);
  assert.deepEqual(parseWhatsAppMessages({entry:[]}),[]);
});

test('WhatsApp status parser accepts only known delivery states',()=>{
  const payload={entry:[{changes:[{value:{statuses:[{id:'wamid.1',recipient_id:'966500000000',status:'delivered'},{id:'wamid.2',status:'unknown'}]}}]}]};
  assert.deepEqual(parseWhatsAppStatuses(payload).map(item=>[item.externalMessageId,item.status]),[['wamid.1','delivered']]);
});
