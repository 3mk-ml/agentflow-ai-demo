import sqlite3 from '../.runtime/n8n/node_modules/sqlite3/lib/sqlite3.js';
import { resolve } from 'node:path';

const database=new sqlite3.Database(resolve('.runtime/n8n-state/.n8n/database.sqlite'),sqlite3.OPEN_READONLY);
const all=(sql)=>new Promise((resolve,reject)=>database.all(sql,(error,rows)=>error?reject(error):resolve(rows)));
try{
  const tables=await all("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('credentials_entity','shared_credentials','project') ORDER BY name");
  const credentials=await all("SELECT id,name,type FROM credentials_entity WHERE id LIKE 'af%Credential' OR name LIKE 'AgentFlow %' ORDER BY name");
  const projects=await all("SELECT id,name,type FROM project ORDER BY createdAt LIMIT 10");
  console.log(JSON.stringify({tables:tables.map(row=>row.name),credentials,projects}));
}catch(error){console.error(JSON.stringify({status:'FAIL',code:error.code||'N8N_STATE_CHECK_FAILED'}));process.exitCode=1;}
finally{database.close();}
