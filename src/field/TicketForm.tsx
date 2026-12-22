import { useRef,useState,type FormEvent } from 'react';
import { templates } from '../../shared/templates';
import { api,ApiError } from './api';
import { useMutation } from './live';
import { time,type Receipt,type Resource,type Service,type Shop,type Slot } from './types';

export function TicketForm({shop,services,resources,path,slots=[],publicForm=false,onReceipt,onSelect,initialResource='',allowNow=true}:{
  shop:Shop;services:Service[];resources:Resource[];path:string;slots?:Slot[];publicForm?:boolean;onReceipt:(receipt:Receipt)=>void;
  onSelect?:(resourceId:string,serviceId:string)=>void;initialResource?:string;allowNow?:boolean;
}) {
  const [choice,setChoice] = useState<'now'|'later'>(allowNow?'now':'later');
  const kind=allowNow?choice:'later';
  const [resource,setResource] = useState(initialResource);
  const [service,setService] = useState(services[0]?.id ?? '');
  const request = useRef<{id:string;body:string}>(null);
  const {error,busy,run} = useMutation();
  const selectedSlots = slots.filter(slot => !resource || resource === slot.resource_id);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const selection = kind === 'later' ? String(values.get('slot') ?? '').split('|') : [];
    const detail = Object.fromEntries(templates[shop.template].fields.map(field => [field.key,values.get(field.key)]));
    const body = {name:values.get('name'),phone:values.get('phone'),consent:values.get('consent') === 'on',resourceId:(selection[0] ?? resource) || undefined,
      serviceId:service,slot:selection[1],detail};
    const serialized = JSON.stringify(body);
    if (!request.current || request.current.body !== serialized) request.current={id:crypto.randomUUID(),body:serialized};
    await run(async () => {
      try {
        const receipt = await api<Receipt>(path,{...body,requestId:request.current!.id});
        request.current=null;
        form.reset();
        onReceipt(receipt);
      } catch (cause) {
        if (cause instanceof ApiError && cause.status && cause.status < 500) request.current=null;
        throw cause;
      }
    });
  }
  return <form className="field-form" onSubmit={submit}>
    {publicForm && shop.mode === 'nouba' && <div className="field-row">
      <button type="button" className={kind==='now'?'':'secondary'} aria-pressed={kind==='now'} disabled={!allowNow} onClick={()=>setChoice('now')}>Daba</button>
      <button type="button" className={kind==='later'?'':'secondary'} aria-pressed={kind==='later'} onClick={()=>setChoice('later')}>Men be3d</button>
    </div>}
    <label>Ressource<select value={resource} onChange={event=>{setResource(event.target.value);onSelect?.(event.target.value,service);}}>
      <option value="">Premier poste disponible</option>{resources.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label>Service<select value={service} required onChange={event=>{setService(event.target.value);onSelect?.(resource,event.target.value);}}>
      {services.map(item=><option key={item.id} value={item.id}>{item.name} · {item.minutes} min</option>)}</select></label>
    {kind==='later' && <label>Créneau disponible<select name="slot" required defaultValue=""><option value="">Choisir</option>
      {selectedSlots.map(slot=><option key={slot.resource_id+slot.starts_at} value={slot.resource_id+'|'+slot.starts_at}>
        {time(slot.starts_at)} · {resources.find(item=>item.id===slot.resource_id)?.name} · {slot.available} place(s)
      </option>)}</select></label>}
    {kind==='later' && !selectedSlots.length && <p>Aucun créneau disponible sur les sept prochains jours.</p>}
    <label>Prénom<input name="name" autoComplete="given-name" required maxLength={60} /></label>
    <label>Téléphone facultatif<input name="phone" type="tel" autoComplete="tel" maxLength={40} /></label>
    {templates[shop.template].fields.map(field=><label key={field.key}>{field.label}<input required name={field.key} maxLength={field.max} inputMode={field.kind==='integer'?'numeric':'text'} pattern={field.kind==='integer'?'[1-9][0-9]*':undefined} /></label>)}
    <label className="field-check"><input name="consent" type="checkbox" /> Recevoir les alertes utiles par SMS</label>
    {error && <p className="field-error" role="alert">{error}</p>}
    <button disabled={busy || !service || kind==='later' && !selectedSlots.length}>{kind==='later'?'Réserver':shop.mode==='wajed'?'Créer le dépôt':'Rejoindre la file'}</button>
  </form>;
}
