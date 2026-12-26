import { t } from './lang';
import { useRef,useState,type FormEvent } from 'react';
import { REMOTE_ORIGINS,originLabels,templates,type Mode,type TicketOrigin } from '../../shared/templates';
import { api,ApiError } from './api';
import { useMutation } from './live';
import { slotTime,type Receipt,type Resource,type Service,type Shop,type Slot } from './types';

const publicOrigins: TicketOrigin[] = ['onsite_qr','remote','whatsapp','instagram'];
const proOrigins: TicketOrigin[] = ['counter','whatsapp','instagram','remote'];

function resourceEligible(resource: Resource, serviceIds: string[]): boolean {
  if (resource.available === false) return false;
  if (!resource.skills?.length || !serviceIds.length) return true;
  return serviceIds.every(id => resource.skills!.includes(id));
}

export function TicketForm({shop,services,resources,path,slots=[],publicForm=false,onReceipt,onSelect,initialResource='',initialOrigin,lockMode,allowNow=true}:{
  shop:Shop;services:Service[];resources:Resource[];path:string;slots?:Slot[];publicForm?:boolean;onReceipt:(receipt:Receipt)=>void;
  onSelect?:(resourceId:string,serviceId:string,serviceIds:string[])=>void;
  initialResource?:string;initialOrigin?:TicketOrigin;lockMode?:Mode;allowNow?:boolean;
}) {
  const noubaOn = shop.nouba_enabled !== false && (shop.nouba_enabled || shop.mode === 'nouba');
  const wajedOn = shop.wajed_enabled !== false && (shop.wajed_enabled || shop.mode === 'wajed');
  const canNouba = !lockMode ? noubaOn : lockMode === 'nouba';
  const canWajed = !lockMode ? (wajedOn && (!publicForm || shop.self_drop)) : lockMode === 'wajed';
  const initialMode: Mode = lockMode ?? (
    shop.mode === 'wajed' && canWajed ? 'wajed' : canNouba ? 'nouba' : 'wajed'
  );
  const [ticketMode,setTicketMode] = useState<Mode>(initialMode);
  const effectiveMode: Mode = canNouba && canWajed ? ticketMode : canNouba ? 'nouba' : 'wajed';

  const [choice,setChoice] = useState<'now'|'later'>(allowNow?'now':'later');
  const kind = effectiveMode === 'nouba' ? (allowNow ? choice : 'later') : 'now';
  const [selectedServices,setSelectedServices] = useState<string[]>(services[0] ? [services[0].id] : []);
  const [resource,setResource] = useState(() => {
    if (!initialResource) return '';
    const match = resources.find(item => item.id === initialResource);
    return match && resourceEligible(match, services[0] ? [services[0].id] : []) ? initialResource : '';
  });
  const allowedOrigins = publicForm ? publicOrigins : proOrigins;
  const fallbackOrigin: TicketOrigin = publicForm ? 'onsite_qr' : 'counter';
  const [origin,setOrigin] = useState<TicketOrigin>(
    initialOrigin && allowedOrigins.includes(initialOrigin) ? initialOrigin : fallbackOrigin,
  );
  const [consent,setConsent] = useState(false);

  const [askDistinct,setAskDistinct] = useState(false);

  const request = useRef<{id:string;body:string}>(null);
  const {error,busy,run} = useMutation();
  const eligibleResources = resources.filter(item => resourceEligible(item, selectedServices));
  const selectedResourceObj = resources.find(item => item.id === resource);
  const selectedSlots = slots.filter(slot =>
    (!resource || resource === slot.resource_id) &&
    eligibleResources.some(item => item.id === slot.resource_id),
  );
  const phoneRequired = REMOTE_ORIGINS.has(origin) || consent;
  const showDetailFields = effectiveMode === 'wajed' || templates[shop.template].pattern === 'nouba';
  const totalMinutes = services
    .filter(item => selectedServices.includes(item.id))
    .reduce((sum, item) => sum + item.minutes, 0);
  const qrPresetName = initialResource ? resources.find(item => item.id === initialResource)?.name : undefined;

  function applyResourceFallback(nextServices: string[]) {
    if (!resource) return '';
    const current = resources.find(item => item.id === resource);
    if (!current || !resourceEligible(current, nextServices)) {
      setResource('');
      return '';
    }
    return resource;
  }

  function toggleService(id: string) {
    setSelectedServices(prev => {
      const next = prev.includes(id)
        ? (prev.length > 1 ? prev.filter(item => item !== id) : prev)
        : [...prev, id];
      const nextResource = applyResourceFallback(next);
      if (next[0]) onSelect?.(nextResource, next[0], next);
      return next;
    });
  }

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedServices.length || !eligibleResources.length) return;
    const form = event.currentTarget;
    const newJourney = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'newJourney' || undefined;
    const values = new FormData(form);
    const selection = kind === 'later' ? String(values.get('slot') ?? '').split('|') : [];
    const detail = showDetailFields
      ? Object.fromEntries(templates[shop.template].fields.map(field => [field.key,String(values.get(field.key) ?? '')]))
      : {};
    const phoneValue = String(values.get('phone') ?? '').trim();
    const body = {
      name:values.get('name'),
      phone:phoneValue || undefined,
      consent,
      origin,
      mode:effectiveMode,
      resourceId:(selection[0] ?? resource) || undefined,
      serviceId:selectedServices[0],
      serviceIds:selectedServices,
      slot:selection[1] || undefined,
      detail,
      newJourney,
    };
    const serialized = JSON.stringify(body);
    if (!request.current || request.current.body !== serialized) request.current={id:crypto.randomUUID(),body:serialized};
    await run(async () => {
      try {
        const receipt = await api<Receipt>(path,{...body,requestId:request.current!.id});
        request.current=null;
        form.reset();
        setConsent(false);
        setAskDistinct(false);
        onReceipt(receipt);
      } catch (cause) {
        if (cause instanceof ApiError && cause.status && cause.status < 500) request.current=null;
        setAskDistinct(cause instanceof ApiError && cause.code === 'ACTIVE_TICKET');
        throw cause;
      }
    });
  }

  const submitLabel = busy
    ? t('Envoi en cours…')
    : kind==='later'
      ? t('Réserver')
      : effectiveMode==='wajed'
        ? t('Créer le dépôt')
        : t('Rejoindre la file');

  return <form className="field-form" onSubmit={submit}>
    {canNouba && canWajed && <div className="field-segmented" role="group" aria-label={t('Mode du ticket')}>
      <button type="button" className={effectiveMode==='nouba'?'':'secondary'} aria-pressed={effectiveMode==='nouba'} onClick={()=>setTicketMode('nouba')}>{t('Prendre mon tour')}</button>
      <button type="button" className={effectiveMode==='wajed'?'':'secondary'} aria-pressed={effectiveMode==='wajed'} onClick={()=>setTicketMode('wajed')}>{t('Déposer')}</button>
    </div>}
    {publicForm && effectiveMode === 'nouba' && <div className="field-segmented" role="group" aria-label={t('Quand venir')}>
      <button type="button" className={kind==='now'?'':'secondary'} aria-pressed={kind==='now'} disabled={!allowNow} onClick={()=>setChoice('now')}>{t('Daba')}<small>{t('Maintenant')}</small></button>
      <button type="button" className={kind==='later'?'':'secondary'} aria-pressed={kind==='later'} onClick={()=>setChoice('later')}>{t('Men be3d')}<small>{t('Choisir un créneau')}</small></button>
    </div>}
    {publicForm && qrPresetName && resource === initialResource && (
      <p className="field-muted field-meta-line">{t('Poste scanné : {v1}', { v1: qrPresetName })}</p>
    )}
    {services.length > 1 ? <fieldset className="field-service-list">
      <legend>{t('Prestations')}{selectedServices.length > 1 && <span className="field-tabular">{' '}{t('({v1} min au total)', { v1: totalMinutes })}</span>}</legend>
      <div className="field-stack-tight">
        {services.map(item=><label className="field-check field-check-row" key={item.id}>
          <input type="checkbox" checked={selectedServices.includes(item.id)} onChange={()=>toggleService(item.id)} />
          <span className="field-check-main">{item.name}</span>
          <span className="field-muted field-tabular">{t('{v1} min', { v1: item.minutes })}</span>
        </label>)}
      </div>
    </fieldset> : <label>{t('Prestation')}<select value={selectedServices[0] ?? ''} required onChange={event=>{const id=event.target.value;setSelectedServices([id]);const nextResource=applyResourceFallback([id]);onSelect?.(nextResource,id,[id]);}}>
      {services.map(item=><option key={item.id} value={item.id}>{t('{v1} · {v2} min', { v1: item.name, v2: item.minutes })}</option>)}</select></label>}
    {resources.length > 1 && <label>{t('Avec qui ou à quel poste ? (facultatif)')}<select value={resource} onChange={event=>{setResource(event.target.value);if(selectedServices[0])onSelect?.(event.target.value,selectedServices[0],selectedServices);}}>
      <option value="">{t('Le premier disponible')}</option>
      {resources.map(item=>{
        const eligible = resourceEligible(item, selectedServices);
        const suffix = item.available === false ? t(' · Indisponible') : !eligible ? t(' · Autres prestations') : '';
        return <option key={item.id} value={item.id} disabled={!eligible}>{item.name}{suffix}</option>;
      })}
    </select></label>}
    {!eligibleResources.length && (
      <p className="field-error" role="alert">{t('Aucun poste disponible pour la combinaison sélectionnée. Retirez une prestation ou réessayez plus tard.')}</p>
    )}
    {kind==='later' && <label>{t('Créneau disponible')}<select name="slot" required defaultValue=""><option value="">{t('Choisir un créneau')}</option>
      {selectedSlots.map(slot=><option key={slot.resource_id+slot.starts_at} value={slot.resource_id+'|'+slot.starts_at}>{t('{v1} · {v2} · {v3} place(s)', { v1: slotTime(slot.starts_at), v2: resources.find(item=>item.id===slot.resource_id)?.name, v3: slot.available })}</option>)}</select></label>}
    {kind==='later' && selectedSlots.length > 0 && selectedResourceObj && (
      <p className="field-muted field-meta-line">{t('Créneaux filtrés pour {v1} · prochain : {v2}', { v1: selectedResourceObj.name, v2: slotTime(selectedSlots[0].starts_at) })}</p>
    )}
    {kind==='later' && !selectedSlots.length && <p className="field-muted">{t('Aucun créneau disponible sur les sept prochains jours pour cette sélection.')}</p>}
    {publicForm ? <div className="field-stack-tight">
      <span className="field-group-label" id="where-label">{t('Où êtes-vous ?')}</span>
      <div className="field-segmented" role="group" aria-labelledby="where-label">
        <button type="button" className={origin==='onsite_qr'?'':'secondary'} aria-pressed={origin==='onsite_qr'} onClick={()=>setOrigin('onsite_qr')}>{t('Sur place')}</button>
        <button type="button" className={origin==='onsite_qr'?'secondary':''} aria-pressed={origin!=='onsite_qr'}
          onClick={()=>setOrigin(initialOrigin && REMOTE_ORIGINS.has(initialOrigin) ? initialOrigin : 'remote')}>{t('Pas encore arrivé')}</button>
      </div>
    </div> : <label>{t('Origine')}<select value={origin} onChange={event=>setOrigin(event.target.value as TicketOrigin)}>
      {allowedOrigins.map(item=><option key={item} value={item}>{t(originLabels[item])}</option>)}
    </select></label>}
    <label>{t('Prénom')}<input name="name" autoComplete="given-name" required maxLength={60} placeholder={t('Ex. Sara')} /></label>
    <label>{phoneRequired ? t('Téléphone obligatoire') : t('Téléphone facultatif')}
      <input name="phone" type="tel" autoComplete="tel" required={phoneRequired} maxLength={40} placeholder="06 00 00 00 00" />
    </label>
    {REMOTE_ORIGINS.has(origin) && (
      <p className="field-muted field-meta-line">{t('Le numéro permet de vous prévenir et de retrouver votre ticket à distance.')}</p>
    )}
    {showDetailFields && templates[shop.template].fields.map(field=><label key={field.key}>{t(field.label)}<input required name={field.key} maxLength={field.max} inputMode={field.kind==='integer'?'numeric':'text'} pattern={field.kind==='integer'?'[1-9][0-9]*':undefined} /></label>)}
    <label className="field-check"><input name="consent" type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)} />{' '}{t('Recevoir les alertes utiles par SMS')}</label>
    {error && <p className="field-error" role="alert">{error}</p>}
    <button disabled={busy || !selectedServices.length || !eligibleResources.length || kind==='later' && !selectedSlots.length}>{submitLabel}</button>
    {askDistinct && <button type="submit" name="newJourney" className="secondary" disabled={busy}>{t('Créer un nouveau ticket distinct')}</button>}
  </form>;
}
