import { cookies } from 'next/headers';
import { z } from 'zod';
import { readConfig,saveConfig,type Config } from '@/lib/config';
import { endpoint,json,ok,ApiError } from '@/lib/http';
import { hashPassword,isAdmin,localBootstrap,requireAdmin,signToken,rateLimit } from '@/lib/security';
import { diagnostics } from '@/services/integrations';
import { databaseUrlFromPassword } from '@/lib/postgres';

const settingsSchema=z.object({
  adminPassword:z.string().min(12).max(200).optional(), databaseUrl:z.string().url().max(2000).optional(),
  databasePassword:z.string().min(1).max(300).optional(),
  geminiApiKey:z.string().min(10).max(300).optional(),geminiModel:z.string().regex(/^[a-zA-Z0-9._-]+$/).max(100).optional(),
  n8nBaseUrl:z.string().url().max(1000).optional(),n8nWebhookUrl:z.string().url().max(1000).optional(),
  n8nApiKey:z.string().max(3000).optional(),n8nWebhookSecret:z.string().min(16).max(300).optional(),toolSecret:z.string().min(24).max(300).optional(),
  slackBotToken:z.string().min(20).max(300).optional(),slackChannelId:z.string().trim().min(2).max(100).optional(),slackSigningSecret:z.string().min(16).max(300).optional(),slackNotificationsEnabled:z.boolean().optional(),
  whatsappAccessToken:z.string().min(20).max(3000).optional(),whatsappPhoneNumberId:z.string().regex(/^\d{5,30}$/).optional(),whatsappBusinessAccountId:z.string().regex(/^\d{5,30}$/).optional(),
  whatsappGraphVersion:z.string().regex(/^v\d{1,3}\.\d{1,2}$/).optional(),whatsappWebhookVerifyToken:z.string().min(8).max(300).optional(),whatsappAppSecret:z.string().min(16).max(300).optional(),
  whatsappOperatorNumber:z.string().regex(/^\+?[0-9 ()-]{8,24}$/).optional(),whatsappNotificationsEnabled:z.boolean().optional(),
  businessName:z.string().trim().min(2).max(150).optional(), businessTimezone:z.literal('Asia/Riyadh').optional(),
}).strict();
export const GET=endpoint(async request=>{
  const config=await readConfig();
  const authenticated=await isAdmin();
  const shouldCheck=new URL(request.url).searchParams.get('check')==='true';
  if(shouldCheck){await requireAdmin();rateLimit(request,'diagnostics',10);}
  const integrationState=await diagnostics(shouldCheck);
  return ok({setupRequired:!config.adminPasswordHash,adminAuthenticated:authenticated,businessName:config.businessName,businessTimezone:config.businessTimezone,
    geminiModel:config.geminiModel,n8nBaseUrl:authenticated?config.n8nBaseUrl:undefined,n8nWebhookUrl:authenticated?config.n8nWebhookUrl:undefined,
    configured:{databaseUrl:Boolean(config.databaseUrl),geminiApiKey:Boolean(config.geminiApiKey),n8nApiKey:Boolean(config.n8nApiKey),n8nWebhookSecret:Boolean(config.n8nWebhookSecret),toolSecret:Boolean(config.toolSecret),
      slackBotToken:Boolean(config.slackBotToken),slackSigningSecret:Boolean(config.slackSigningSecret),whatsappAccessToken:Boolean(config.whatsappAccessToken),whatsappWebhookVerifyToken:Boolean(config.whatsappWebhookVerifyToken),whatsappAppSecret:Boolean(config.whatsappAppSecret)},
    messaging:{slackChannelId:authenticated?config.slackChannelId:undefined,slackNotificationsEnabled:Boolean(config.slackNotificationsEnabled),
      whatsappPhoneNumberId:authenticated?config.whatsappPhoneNumberId:undefined,whatsappBusinessAccountId:authenticated?config.whatsappBusinessAccountId:undefined,
      whatsappGraphVersion:authenticated?config.whatsappGraphVersion:undefined,whatsappOperatorNumber:authenticated?config.whatsappOperatorNumber:undefined,whatsappNotificationsEnabled:Boolean(config.whatsappNotificationsEnabled),
      slackWebhookPath:'/api/channels/slack/webhook',whatsappWebhookPath:'/api/channels/whatsapp/webhook'},
    databaseConnection:{host:config.supabaseHost,user:config.supabaseUser,port:config.supabasePort||'5432',database:config.supabaseDatabase||'postgres'},
    integrations:integrationState,appointmentSettings:{timezone:'Asia/Riyadh',days:'Sunday–Thursday',hours:'09:00–17:00',discoveryMinutes:30,consultationMinutes:60,technicalMinutes:60},
    externalAdapters:{googleCalendar:'disconnected',hubspot:'disconnected',slack:integrationState.slack.connected?'connected':config.slackBotToken?'configured':'disconnected',email:'disconnected',whatsapp:integrationState.whatsapp.connected?'connected':config.whatsappAccessToken?'configured':'disconnected'},fictionalBusiness:true});
});
export const POST=endpoint(async request=>{
  rateLimit(request,'settings',15);
  const current=await readConfig();
  if(current.adminPasswordHash) await requireAdmin(request); else localBootstrap(request);
  const raw=await json(request);
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new ApiError(400,'Expected a JSON configuration object.','VALIDATION_ERROR');
  for(const key of Object.keys(raw)) if(raw[key]==='') delete raw[key];
  const input=settingsSchema.parse(raw);
  if(!current.adminPasswordHash&&!input.adminPassword) throw new ApiError(400,'Set an operator password of at least 12 characters.','PASSWORD_REQUIRED');
  if(input.databaseUrl&&!/^postgres(ql)?:/.test(input.databaseUrl)) throw new ApiError(400,'Use the Supabase PostgreSQL connection string.');
  for(const value of [input.n8nBaseUrl,input.n8nWebhookUrl]) if(value&&!/^https?:/.test(value)) throw new ApiError(400,'n8n URLs must use HTTP or HTTPS.');
  const {adminPassword,databasePassword,...configuration}=input;
  const update:Config={...configuration};
  if(databasePassword&&!input.databaseUrl){
    try{update.databaseUrl=databaseUrlFromPassword({host:current.supabaseHost,user:current.supabaseUser,port:current.supabasePort,database:current.supabaseDatabase},databasePassword);}
    catch{throw new ApiError(400,'The saved Supabase connection details are incomplete. Provide the full PostgreSQL connection string instead.','DATABASE_CONNECTION_INCOMPLETE');}
  }
  if(adminPassword) update.adminPasswordHash=hashPassword(adminPassword);
  const saved=await saveConfig(update);
  (await cookies()).set('af_admin',signToken({id:'operator',role:'admin',exp:Date.now()+8*3600000},saved.signingSecret!),{httpOnly:true,sameSite:'strict',secure:new URL(request.url).protocol==='https:',path:'/',maxAge:8*3600});
  return ok({saved:true,authenticated:true,message:'Configuration saved securely on this computer. Run connection checks to verify integrations.'});
});
