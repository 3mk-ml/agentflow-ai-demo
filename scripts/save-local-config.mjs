/** Node 24 local utility. Secrets enter through hidden stdin, never CLI arguments. */
import { saveConfig, readConfig } from '../lib/config.ts';
import { stdin, stdout } from 'node:process';
if (stdin.isTTY) stdin.setRawMode(true);
stdin.setEncoding('utf8');
stdout.write('Ready for hidden configuration JSON on stdin.\n');
let buffer='';
stdin.on('data',async chunk=>{
  if(chunk.includes('\u0003'))process.exit(1);
  buffer+=chunk;
  if(!buffer.includes('\n')&&!buffer.includes('\r'))return;
  stdin.pause();
  try {
    const input=JSON.parse(buffer.trim());
    const allowed=['geminiApiKey','geminiModel','supabaseHost','supabaseUser','supabasePort','supabaseDatabase','databasePassword'];
    if(Object.keys(input).some(key=>!allowed.includes(key)))throw new Error('Unsupported field.');
    const {databasePassword,...configuration}=input;
    if(databasePassword){
      const current={...await readConfig(),...configuration};
      if(!current.supabaseHost||!current.supabaseUser)throw new Error('Connection hints required.');
      const url=new URL('postgresql://localhost');
      url.hostname=current.supabaseHost;url.port=current.supabasePort||'5432';
      url.username=current.supabaseUser;url.password=databasePassword;url.pathname='/'+(current.supabaseDatabase||'postgres');
      configuration.databaseUrl=url.toString();
    }
    await saveConfig(configuration);
    stdout.write('Configuration saved locally. No credentials printed.\n');
    process.exit(0);
  } catch {stdout.write('Configuration could not be saved.\n');process.exit(1);}
});
