'use client';
import { useState } from 'react';
import { ArrowRight, Check, FileText, Loader2, MessageSquare, Sparkles } from 'lucide-react';
export function HandoffQueue({rows}:{rows:Record<string,any>[]}) {
  const [resolved,setResolved]=useState<string[]>([]);const [busy,setBusy]=useState('');const [error,setError]=useState('');
  if(!rows.length)return null;
  return <section className="panel utility-panel handoff-queue"><h2>Human handoff queue</h2><p>Customers waiting for an operator</p>{rows.filter(r=>!resolved.includes(r.id)).map(r=><div className="handoff-row" key={r.id}><span className="activity-icon"><MessageSquare size={17}/></span><div><strong>{r.reason}</strong><small>{r.status} · {new Date(r.created_at).toLocaleString()}</small></div><button disabled={busy===r.id} className="button secondary" onClick={async()=>{setBusy(r.id);setError('');try{const res=await fetch(`/api/handoffs`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,status:'resolved'})});const data=await res.json();if(!res.ok)throw new Error(data.error);setResolved(prev=>[...prev,r.id]);}catch(e){setError((e as Error).message);}finally{setBusy('');}}}>{busy===r.id?<Loader2 size={13} className="spin"/>:<Check size={13}/>}Mark resolved</button></div>)}{error&&<p role="alert" className="inline-error">{error}</p>}</section>;
}
export function DemoKnowledge({onDone,notify}:{onDone:()=>void,notify:(s:string)=>void}) {
  const [busy,setBusy]=useState(false);
  return <div className="demo-knowledge panel"><span className="feature-icon"><FileText size={21}/></span><div><h3>Start with the Nexa handbook.</h3><p>Index the included fictional services, FAQs, policies, and appointment types using real Gemini embeddings.</p></div><button className="button secondary" disabled={busy} onClick={async()=>{setBusy(true);try{const res=await fetch('/api/knowledge/demo',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});const data=await res.json();if(!res.ok)throw new Error(data.error);notify('Fictional Nexa knowledge ingested and indexed.');onDone();}catch(e){notify((e as Error).message);}finally{setBusy(false);}}}>{busy?<Loader2 size={14} className="spin"/>:<Sparkles size={14}/>}Ingest demo handbook</button></div>;
}
export function Conversion({rows}:{rows:Record<string,any>[]}) {
  if(!rows.length)return null;const total=rows.reduce((sum,r)=>sum+Number(r.count),0);
  return <section className="panel utility-panel conversion-panel"><h2>Lead lifecycle overview</h2><p>Current stage distribution across {total} stored leads</p><div className="conversion-bars">{rows.map(r=><div key={r.stage}><span>{r.stage}</span><div><span style={{width:`${total?Number(r.count)*100/total:0}%`}}/></div><strong>{r.count}</strong></div>)}</div></section>;
}
export function DatabaseConnection({config}:{config:Record<string,any>|null}) {
  const hint=config?.databaseConnection;
  if(!hint?.host)return null;
  return <div className="database-connection"><span className="eyebrow">YOUR SUPABASE SESSION POOLER</span><dl><div><dt>Host</dt><dd>{hint.host}:{hint.port||'5432'}</dd></div><div><dt>Database</dt><dd>{hint.database||'postgres'}</dd></div><div><dt>User</dt><dd>{hint.user}</dd></div></dl><label className="field">Database password<input type="password" name="databasePassword" autoComplete="new-password" placeholder={config?.configured?.databaseUrl?'Saved — leave blank to keep':'Enter your Supabase database password'}/></label><p className="form-note">The connection details are already filled in. Enter only the database password; the server builds and securely stores the connection string.</p></div>;
}
