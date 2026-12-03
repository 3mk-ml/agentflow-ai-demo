import { mkdir, writeFile } from 'node:fs/promises';
const base=process.env.AGENTFLOW_TEST_URL||'http://127.0.0.1:3000';
let version;
for(let n=0;n<40;n++){try{const response=await fetch('http://127.0.0.1:9222/json/version');const text=await response.text();if(text){version=JSON.parse(text);if(version.webSocketDebuggerUrl)break;}}catch{}await new Promise(resolve=>setTimeout(resolve,250));}
if(!version?.webSocketDebuggerUrl)throw new Error('Owned headless browser debugger did not become ready.');
const socket=new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
let counter=0;const pending=new Map();
socket.onmessage=event=>{const message=JSON.parse(event.data);if(message.id&&pending.has(message.id)){const {resolve,reject}=pending.get(message.id);pending.delete(message.id);message.error?reject(new Error(message.error.message)):resolve(message.result);}};
function rpc(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=++counter;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
const reports=[];
try {
  const {targetId}=await rpc('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await rpc('Target.attachToTarget',{targetId,flatten:true});
  const send=(method,params={})=>rpc(method,params,sessionId);
  const evaluate=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
  await send('Page.enable');await send('Runtime.enable');
  await mkdir('.runtime',{recursive:true});
  for(const view of [{name:'desktop',width:1440,height:1100,mobile:false},{name:'mobile',width:390,height:1100,mobile:true}]){
    await send('Emulation.setDeviceMetricsOverride',{width:view.width,height:view.height,deviceScaleFactor:1,mobile:view.mobile});
    await send('Page.navigate',{url:base});
    for(let n=0;n<150;n++){if(await evaluate("document.readyState==='complete'&&!!document.querySelector('h1')"))break;await new Promise(resolve=>setTimeout(resolve,200));}
    await new Promise(resolve=>setTimeout(resolve,2000));
    const dimensions=await evaluate(`({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,heading:document.querySelector('h1')?.textContent,overflow:[...document.querySelectorAll('main *')].filter(e=>{const b=e.getBoundingClientRect();return b.right>innerWidth+2&&b.width>30}).slice(0,8).map(e=>({tag:e.tagName,class:e.className,width:Math.round(e.getBoundingClientRect().width)}))})`);
    if(view.mobile){await evaluate(`document.querySelector('[aria-label="Open navigation"]').click()`);await new Promise(resolve=>setTimeout(resolve,300));dimensions.navigationOpens=await evaluate(`document.querySelector('.sidebar').getBoundingClientRect().left===0`);await evaluate(`document.querySelector('[aria-label="Close navigation"]').click()`);await new Promise(resolve=>setTimeout(resolve,300));}
    const screenshot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(`.runtime/qa-${view.name}.png`,Buffer.from(screenshot.data,'base64'));
    reports.push({view:view.name,...dimensions});
  }
  await send('Page.navigate',{url:base+'/leads'});await new Promise(resolve=>setTimeout(resolve,2000));
  const dialog=await evaluate(`(()=>{const button=[...document.querySelectorAll('button')].find(e=>e.textContent.includes('Add lead'));button?.click();return !!button;})()`);
  await new Promise(resolve=>setTimeout(resolve,250));
  reports.push({name:'Native lead dialog',buttonFound:dialog,open:await evaluate(`!!document.querySelector('dialog[open]')`),focused:await evaluate(`document.activeElement?.tagName`)});
  await writeFile('.runtime/browser-qa.json',JSON.stringify(reports,null,2));console.log(JSON.stringify(reports,null,2));
} finally {try{await rpc('Browser.close');}catch{}socket.close();}
