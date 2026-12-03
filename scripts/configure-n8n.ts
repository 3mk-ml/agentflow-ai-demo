import { readFile, writeFile, unlink, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readConfig, saveConfig } from '../lib/config.ts';

const root = process.cwd();
const runtime = path.join(root, '.runtime');
const modules = path.join(runtime, 'n8n/node_modules');
const entry = path.join(modules, 'n8n/bin/n8n');
const supabaseCa = path.join(root, '.agentflow', 'supabase-ca.crt');
const require = createRequire(path.join(modules, 'n8n/package.json'));
let stage = 'startup';

async function personalProjectId() {
  const sqlite3 = require('sqlite3') as { OPEN_READONLY:number; Database:new(path:string,mode:number,callback:(error:Error|null)=>void)=>any };
  const filename = path.join(runtime,'n8n-state','.n8n','database.sqlite');
  return new Promise<string>((resolve,reject)=>{
    const database=new sqlite3.Database(filename,sqlite3.OPEN_READONLY,(openError:Error|null)=>{
      if(openError){reject(openError);return;}
      database.get("SELECT id FROM project WHERE type='personal' ORDER BY createdAt LIMIT 1",(queryError:Error|null,row:{id?:string}|undefined)=>{
        database.close();
        if(queryError||!row?.id)reject(queryError||new Error('No personal n8n project exists. Complete owner setup first.'));else resolve(row.id);
      });
    });
  });
}

function inspectCredential(packageName: string, filename: string, exported: string, expectedType: string, data: Record<string, unknown>) {
  const source = path.join(modules, packageName, 'dist/credentials', filename);
  const Credential = require(source)[exported];
  const credential = new Credential();
  if (credential.name !== expectedType) throw new Error('Installed n8n credential type does not match the expected schema.');
  const allowed = new Set(credential.properties.map((property: {name:string}) => property.name));
  for (const field of Object.keys(data)) if (!allowed.has(field)) throw new Error(`Installed ${expectedType} credential does not support field ${field}.`);
}

function cli(args: string[]) {
  const result = spawnSync(process.execPath, [entry, ...args], {
    cwd: root, env: { ...process.env, NODE_EXTRA_CA_CERTS: supabaseCa, N8N_USER_FOLDER: path.join(runtime, 'n8n-state'), N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false', N8N_PERSONALIZATION_ENABLED: 'false' },
    encoding: 'utf8', stdio: ['ignore','pipe','pipe'], timeout: 180_000, maxBuffer: 4_000_000,
  });
  // CLI diagnostics are deliberately not echoed: credential import output must not expose secrets.
  if (result.error || result.status !== 0) {
    const diagnostic = `${result.stdout || ''}\n${result.stderr || ''}`.toLowerCase();
    const reason = diagnostic.includes('owner') || diagnostic.includes('user') ? 'OWNER_REQUIRED'
      : diagnostic.includes('project') ? 'PROJECT_REQUIRED'
      : diagnostic.includes('credential') || diagnostic.includes('invalid') ? 'CREDENTIAL_FORMAT'
      : diagnostic.includes('sqlite') || diagnostic.includes('database') ? 'N8N_DATABASE'
      : 'CLI_FAILURE';
    stage += ` [${reason}]`;
    throw new Error('Native n8n CLI configuration failed.');
  }
}

async function main() {
  stage = 'read configuration';
  await readFile(path.join(modules, 'n8n/package.json'), 'utf8');
  let config = await readConfig();
  const missing = ['databaseUrl','geminiApiKey'].filter((key) => !config[key as keyof typeof config]);
  if (missing.length) { console.error(`BLOCKED: enter ${missing.join(' and ')} through local Settings first.`); process.exitCode = 2; return; }
  const database = new URL(config.databaseUrl!);
  if (!['postgres:','postgresql:'].includes(database.protocol)) throw new Error('A PostgreSQL connection URL is required.');
  if (!database.username || !database.password) throw new Error('A Supabase database URL with its authenticated username and password is required.');
  const postgres = {
    host: database.hostname, port: Number(database.port || '5432'), database: decodeURIComponent(database.pathname.slice(1) || 'postgres'),
    user: decodeURIComponent(database.username), password: decodeURIComponent(database.password), ssl: 'require', allowUnauthorizedCerts: false, maxConnections:1,
  };
  const gemini = { apiKey: config.geminiApiKey!, host:'https://generativelanguage.googleapis.com' };
  const headerTemplate = { name: 'x-agentflow-secret', value: 'schema-validation-only' };
  stage = 'validate installed credential schemas';
  inspectCredential('n8n-nodes-base','Postgres.credentials.js','Postgres','postgres',postgres);
  inspectCredential('@n8n/n8n-nodes-langchain','GooglePalmApi.credentials.js','GooglePalmApi','googlePalmApi',gemini);
  inspectCredential('n8n-nodes-base','HttpHeaderAuth.credentials.js','HttpHeaderAuth','httpHeaderAuth',headerTemplate);
  const n8nBase = new URL(config.n8nBaseUrl || 'http://127.0.0.1:5678');
  if (!['127.0.0.1','localhost','[::1]'].includes(n8nBase.hostname)) throw new Error('This setup script configures the native loopback n8n instance only.');
  config = await saveConfig({
    n8nWebhookSecret: config.n8nWebhookSecret || randomBytes(32).toString('hex'),
    toolSecret: config.toolSecret || randomBytes(32).toString('hex'),
    n8nWebhookUrl: new URL('/webhook/agentflow/chat', n8nBase).toString(),
  });
  const credentials = [
    { id:'afGeminiCredential', name:'AgentFlow Gemini', type:'googlePalmApi', data:gemini },
    { id:'afPostgresCredential', name:'AgentFlow Postgres', type:'postgres', data:postgres },
    { id:'afInternalCredential', name:'AgentFlow internal API', type:'httpHeaderAuth', data:{name:'x-agentflow-secret',value:config.toolSecret} },
    { id:'afWebhookCredential', name:'AgentFlow chat webhook', type:'httpHeaderAuth', data:{name:'x-agentflow-webhook',value:config.n8nWebhookSecret} },
  ];
  await mkdir(runtime, {recursive:true});
  stage = 'protect temporary credential directory';
  const privateDirectory = path.join(runtime, 'n8n-credential-import');
  await mkdir(privateDirectory, {recursive:true,mode:0o700});
  if (process.platform === 'win32') {
    const actualAccount=spawnSync('whoami.exe',[],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).stdout.trim();
    const interactiveAccount = `${process.env.USERDOMAIN ? process.env.USERDOMAIN + '\\' : ''}${process.env.USERNAME}`;
    const accounts=[...new Set([actualAccount,interactiveAccount])].filter(account=>/^[A-Za-z0-9_. -]+\\[A-Za-z0-9_. -]+$/.test(account));
    if(!accounts.length)throw new Error('Could not identify the current Windows account for credential-file protection.');
    const grants=accounts.flatMap(account=>['/grant:r',`${account}:(OI)(CI)F`]);
    const locked = spawnSync('icacls.exe', [privateDirectory,'/inheritance:r',...grants], {encoding:'utf8',stdio:'pipe'});
    if (locked.status !== 0) throw new Error('Could not restrict the temporary credential directory to the current Windows account.');
  }
  const temporary = path.join(privateDirectory, `credentials-${randomBytes(10).toString('hex')}.json`);
  try {
    stage = 'write protected temporary credential file';
    await writeFile(temporary, JSON.stringify(credentials), { mode:0o600, flag:'wx' });
    stage = 'discover native n8n personal project';
    const projectId=await personalProjectId();
    stage = 'import encrypted credentials';
    cli(['import:credentials',`--input=${temporary}`,`--projectId=${projectId}`]);
  } finally {
    await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw new Error('Could not remove the protected temporary credential file.');
    });
  }
  stage = 'generate workflow exports';
  const generated = spawnSync(process.execPath, [path.join(root,'scripts/generate-workflows.mjs'),`--model=${config.geminiModel || 'gemini-3.8-flash'}`], {cwd:root,stdio:'pipe',encoding:'utf8'});
  if (generated.status !== 0) throw new Error('Workflow regeneration failed.');
  stage = 'import inactive workflows';
  cli(['import:workflow','--separate',`--input=${path.join(root,'workflows')}`]);
  console.log('Configured four native n8n credentials and imported eight inactive workflows. No secret values were printed.');
  console.log('Complete the owner account if needed; activate AF-01 after migration and knowledge ingestion. Configure the n8n API key in AgentFlow Settings for execution monitoring.');
}
main().catch(() => { console.error(`Native n8n setup failed safely during: ${stage}. Verify local setup and retry. Credential values were not logged.`); process.exitCode = 1; });
