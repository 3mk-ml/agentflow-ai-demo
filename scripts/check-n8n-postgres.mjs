import pg from '../.runtime/n8n/node_modules/pg/esm/index.mjs';
import { readFile } from 'node:fs/promises';

let client;
try{
  const config=JSON.parse(await readFile('.agentflow/config.json','utf8'));
  const url=new URL(config.databaseUrl);
  client=new pg.Client({host:url.hostname,port:Number(url.port||5432),database:decodeURIComponent(url.pathname.slice(1)),user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),ssl:true,connectionTimeoutMillis:15000});
  await client.connect();await client.query('SELECT 1');console.log(JSON.stringify({status:'PASS',mode:'n8n-compatible-ssl'}));
}catch(error){console.error(JSON.stringify({status:'FAIL',code:error.code||'N8N_POSTGRES_SSL_FAILED'}));process.exitCode=1;}
finally{if(client)await client.end().catch(()=>{});}
