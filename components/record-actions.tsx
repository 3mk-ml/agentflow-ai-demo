'use client';
import { useState, type FormEvent } from 'react';
import { Check, Loader2, Trash2, X } from 'lucide-react';

export default function RecordActions({ section, record, onDone, notify }: { section: string; record: Record<string, any>; onDone: () => void; notify: (s: string) => void }) {
  const [busy,setBusy]=useState(false);
  async function mutate(url:string,method:string,body?:unknown) {
    setBusy(true);
    try {
      const res=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
      const data=await res.json();if(!res.ok)throw new Error(data.error||'Unable to update record.');
      notify('Record updated.');onDone();
    } catch(e){notify((e as Error).message);}finally{setBusy(false);}
  }
  async function edit(e:FormEvent<HTMLFormElement>){e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));await mutate(`/api/leads/${record.id}`,'PATCH',fields);}
  if(section==='leads')return <form className="form-stack record-edit" onSubmit={edit}><h3>Edit lead</h3><div className="form-grid"><label className="field">Name<input name="name" required defaultValue={record.name}/></label><label className="field">Email<input name="email" type="email" required defaultValue={record.email}/></label><label className="field">Company<input name="company" defaultValue={record.company||''}/></label><label className="field">Phone<input name="phone" defaultValue={record.phone||''}/></label></div><label className="field">Service interest<input name="serviceInterest" defaultValue={record.service_interest||''}/></label><div className="form-grid"><label className="field">Budget (USD)<input name="budget" type="number" min="0" defaultValue={record.budget||''}/></label><label className="field">Timeline<input name="timeline" defaultValue={record.timeline||''}/></label></div><label className="field">Lifecycle stage<select name="lifecycleStage" defaultValue={record.lifecycle_stage}><option value="new">New</option><option value="contacted">Contacted</option><option value="qualified">Qualified</option><option value="won">Won</option><option value="lost">Lost</option></select></label><div className="dialog-actions"><button disabled={busy} className="button primary">{busy?<Loader2 className="spin" size={14}/>:<Check size={14}/>}Save changes</button></div></form>;
  if(section==='knowledge')return <div className="dialog-actions"><button disabled={busy} className="button secondary danger-button" onClick={()=>{if(window.confirm('Remove this document and its vector chunks?'))mutate(`/api/knowledge/${record.id}`,'DELETE');}}><Trash2 size={14}/>Remove document</button></div>;
  if(section==='appointments'&&record.status==='confirmed')return <div className="dialog-actions"><button disabled={busy} className="button secondary" onClick={()=>mutate(`/api/appointments/${record.id}`,'PATCH',{status:'cancelled'})}><X size={14}/>Cancel appointment</button></div>;
  return null;
}
