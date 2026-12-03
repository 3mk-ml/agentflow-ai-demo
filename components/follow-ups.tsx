'use client';
import { useEffect, useState } from 'react';
import { FileText, Loader2, RefreshCw } from 'lucide-react';
export default function FollowUps({notify}:{notify:(s:string)=>void}) {
  const [drafts,setDrafts]=useState<Record<string,any>[]>([]);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  async function load(){try{const res=await fetch('/api/follow-ups');const data=await res.json();if(!res.ok)throw new Error(data.error);setDrafts(data.data||[]);setError('');}catch(e){setError((e as Error).message);}}
  useEffect(()=>{load();},[]);
  async function run(){setBusy(true);try{const res=await fetch('/api/automations/follow-up',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});const data=await res.json();if(!res.ok)throw new Error(data.error);notify(`${data.data.draftsCreated} follow-up drafts created. No emails sent.`);await load();}catch(e){notify((e as Error).message);}finally{setBusy(false);}}
  return <section className="panel utility-panel"><div className="followup-header"><div><h2>Follow-up draft queue</h2><p>For consented leads inactive for two days. Each sequence step is recorded once.</p></div><button className="button secondary" disabled={busy} onClick={run}>{busy?<Loader2 size={14} className="spin"/>:<RefreshCw size={14}/>}Generate eligible drafts</button></div><p className="form-note">This action runs the application’s follow-up service. The n8n scheduled workflow calls the same service. Drafts are saved internally; nothing is sent.</p>{error?<p className="subtle">{error}</p>:drafts.length?<div className="draft-list">{drafts.map(d=><article key={d.id}><FileText size={18}/><div><strong>{d.name||d.lead_name||'Customer follow-up'}</strong><p>{d.draft}</p><small>{d.status} · {new Date(d.created_at).toLocaleString()}</small></div></article>)}</div>:<div className="draft-empty"><FileText size={20}/><p>No follow-up drafts recorded yet.</p></div>}</section>;
}
