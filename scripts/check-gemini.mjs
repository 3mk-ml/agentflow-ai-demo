/** Three bounded live checks; no keys, model responses, or private business content are printed. */
import { readConfig, saveConfig } from '../lib/config.ts';
import { readFile, writeFile } from 'node:fs/promises';
const config=await readConfig();
const generationOnly=process.argv.includes('--generation-only');
const chosenModel=process.argv.find(arg=>arg.startsWith('--model='))?.slice(8)||config.geminiModel||'gemini-3.8-flash';
if(!config.geminiApiKey){console.log('BLOCKED: Gemini key not configured.');process.exit(1);}
const headers={'Content-Type':'application/json','x-goog-api-key':config.geminiApiKey};
const base='https://generativelanguage.googleapis.com/v1beta/models/';
const results=[];
async function check(name,path,body,validate){
  try {const response=await fetch(base+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)});const data=await response.json();results.push({name,status:response.ok&&validate(data)?'PASS':'FAIL',http:response.status,reason:response.ok?undefined:data.error?.status||'API_REQUEST_FAILED'});}
  catch{results.push({name,status:'BLOCKED',reason:'Network request failed or timed out.'});}
}
if(!generationOnly)await check('Gemini model lookup',chosenModel,null,data=>typeof data.name==='string');
await check('Gemini real text generation',chosenModel+':generateContent',{contents:[{parts:[{text:'For a local integration test, reply only with AGENTFLOW_OK.'}]}],generationConfig:{maxOutputTokens:256,temperature:0}},data=>data.candidates?.some(c=>c.content?.parts?.some(p=>typeof p.text==='string'&&p.text.includes('AGENTFLOW_OK'))));
if(!generationOnly)await check('Gemini 768-dimensional embedding','gemini-embedding-001:embedContent',{model:'models/gemini-embedding-001',content:{parts:[{text:'Fictional Nexa Digital Solutions offers business workflow automation.'}]},taskType:'RETRIEVAL_DOCUMENT',outputDimensionality:768},data=>data.embedding?.values?.length===768&&data.embedding.values.every(Number.isFinite));
if(process.argv.includes('--save-model')&&results.every(r=>r.status==='PASS'))await saveConfig({geminiModel:chosenModel});
let previous=[];try{const old=JSON.parse(await readFile('.runtime/gemini-checks.json','utf8'));previous=old.runs||[old];}catch{}
const run={ranAt:new Date().toISOString(),model:chosenModel,results};
await writeFile('.runtime/gemini-checks.json',JSON.stringify({runs:[...previous,run],...run},null,2));
console.log(JSON.stringify(results,null,2));
if(results.some(r=>r.status!=='PASS'))process.exitCode=1;
