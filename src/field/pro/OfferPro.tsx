import { useRef,useState,type FormEvent } from 'react';
import { offerActions,offerKinds,offerMode,orderLabel,priceLabel,priceTypes,type Offer,type OfferAction,type OfferKind,type PriceType } from '../../../shared/offers';
import { TERMINAL_STATUSES } from '../../../shared/templates';
import { api } from '../api';
import { useLive,useMutation } from '../live';
import { OfferFacts,offerPhoto } from '../OfferCards';
import { formatSlot,resourceEligible } from '../TicketForm';
import { time,wa,type Commercial,type ProSnapshot,type Service,type Shop,type Snapshot } from '../types';

type ProOffer=Offer&{available:boolean};
const PHOTO_LIMIT=450_000;

/** Réduit la photo du téléphone avant envoi. */
async function shrink(file:File) {
  const bitmap=await createImageBitmap(file).catch(()=>{throw new Error('Cette image ne peut pas être lue. Choisissez une photo JPEG, PNG ou WebP.');});
  const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(bitmap.width*scale);
  canvas.height=Math.round(bitmap.height*scale);
  const context=canvas.getContext('2d')!;
  context.fillStyle='#FFFFFF';
  context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  for (const quality of [0.82,0.6,0.4]) {
    const value=canvas.toDataURL('image/jpeg',quality);
    if (value.length<=PHOTO_LIMIT) return value;
  }
  throw new Error('Cette photo reste trop lourde. Choisissez-en une autre.');
}

function OfferForm({shop,services,offer,save,cancel,busy}:{shop:Shop;services:Service[];offer?:ProOffer;busy:boolean;
  save:(offer:object)=>void;cancel:()=>void}) {
  const choices=(Object.keys(offerActions) as OfferAction[]).filter(key=>key===offer?.action||offerMode(shop,key));
  const natural=(kind:OfferKind):OfferAction=>kind==='produit'?'commander':offerMode(shop,'reserver')?'reserver':'deposer';
  const [kind,setKind]=useState<OfferKind>(offer?.kind??'service');
  const [action,setAction]=useState<OfferAction>(offer?.action??natural('service'));
  const [priceType,setPriceType]=useState<PriceType>(offer?.price_type??'fixe');
  const [photo,setPhoto]=useState<string|null>();
  const [photoError,setPhotoError]=useState('');
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    const words=(key:string)=>String(values.get(key)??'');
    save({
      title:words('title'),kind,action,price_type:priceType,price_mad:priceType==='sur_devis'?null:Number(words('price')),
      category:words('category'),description:words('description'),conditions:words('conditions'),lead_time:words('lead_time'),
      duration_minutes:words('duration')?Number(words('duration')):null,service_id:words('service')||undefined,active:offer?.active??true,photo,
    });
  }
  return <form className="field-card field-stack" onSubmit={submit}>
    <h2>{offer?'Modifier l’offre':'Nouvelle offre'}</h2>
    <label>Titre<input name="title" required maxLength={80} defaultValue={offer?.title} placeholder="Ex. Coupe et barbe" autoFocus/></label>
    <div className="field-form-grid">
      <label>Type<select value={kind} onChange={event=>{const next=event.target.value as OfferKind;setKind(next);if(!offer)setAction(natural(next));}}>
        {Object.entries(offerKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Bouton client<select value={action} onChange={event=>setAction(event.target.value as OfferAction)}>
        {choices.map(key=><option key={key} value={key}>{offerActions[key]}</option>)}</select></label>
      <label>Type de prix<select value={priceType} onChange={event=>setPriceType(event.target.value as PriceType)}>
        {Object.entries(priceTypes).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      {priceType!=='sur_devis'&&<label>Prix (MAD)<input name="price" type="number" inputMode="decimal" required min={0} max={1000000} step="0.01" defaultValue={offer?.price_mad??undefined}/></label>}
    </div>
    <label>Conditions visibles avant commande<textarea name="conditions" rows={3} maxLength={600} defaultValue={offer?.conditions} placeholder="Annulation, acompte, garantie, éléments non inclus…"/></label>
    <label>Photo (facultatif)<input type="file" accept="image/*" onChange={event=>{
      const file=event.target.files?.[0];
      setPhotoError('');
      if (file) void shrink(file).then(setPhoto,(cause:Error)=>setPhotoError(cause.message));
    }}/></label>
    {photoError&&<p className="field-error" role="alert">{photoError}</p>}
    {(photo||offer?.has_photo&&photo!==null)&&<div className="field-row">
      <img className="field-logo" src={photo||offerPhoto('/pro/'+shop.slug,offer!)} alt="Aperçu de la photo"/>
      <button type="button" className="secondary" onClick={()=>setPhoto(null)}>Retirer la photo</button>
    </div>}
    <details open={Boolean(offer)}><summary>Description, durée, délai et catégorie</summary>
      <div className="field-stack">
        <label>Description<textarea name="description" rows={3} maxLength={600} defaultValue={offer?.description}/></label>
        <div className="field-form-grid">
          <label>Durée (min)<input name="duration" type="number" min={1} max={480} defaultValue={offer?.duration_minutes??undefined}/></label>
          <label>Délai<input name="lead_time" maxLength={80} defaultValue={offer?.lead_time} placeholder="Ex. Prêt sous 24 h"/></label>
          <label>Catégorie<input name="category" maxLength={40} defaultValue={offer?.category} placeholder="Ex. Soins"/></label>
          {services.length>1&&<label>Prestation du planning<select name="service" defaultValue={offer?.service_id??''}>
            {!offer&&<option value="">Automatique</option>}
            {services.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
        </div>
      </div>
    </details>
    <div className="field-row">
      <button disabled={busy}>{busy?'Enregistrement…':offer?'Enregistrer':'Publier l’offre'}</button>
      <button type="button" className="secondary" onClick={cancel}>Annuler</button>
    </div>
  </form>;
}

export function OfferManager({data}:{data:ProSnapshot}) {
  const {shop,services}=data;
  const root='/pro/'+shop.slug;
  const {data:offers,error,load}=useLive<ProOffer[]>(root+'/offers',root+'/events');
  const [editing,setEditing]=useState<string>();
  const mutation=useMutation();
  const send=(body:object,after?:()=>void)=>void mutation.run(async()=>{await api(root+'/offers',body);after?.();await load();});
  if (!offers) return <p role={error?'alert':'status'}>{error||'Chargement des offres…'}</p>;
  function move(index:number,step:number) {
    const ids=offers!.map(offer=>offer.id);
    [ids[index],ids[index+step]]=[ids[index+step],ids[index]];
    send({action:'reorder',ids});
  }
  const form=(offer?:ProOffer)=><OfferForm key={offer?.id??'new'} shop={shop} services={services} offer={offer} busy={mutation.busy}
    cancel={()=>setEditing(undefined)} save={value=>send({action:'save',id:offer?.id,offer:value},()=>setEditing(undefined))}/>;
  return <div className="field-stack">
    <section className="field-card field-row-between">
      <div><h2>Offres</h2><p className="field-muted">Visibles sur votre page QR. Les trois premières sont mises en avant.</p></div>
      {editing!=='new'&&<button type="button" onClick={()=>setEditing('new')}>Ajouter une offre</button>}
    </section>
    {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    {editing==='new'&&form()}
    {!offers.length&&editing!=='new'&&<p className="field-card field-muted">Aucune offre pour le moment. Un titre et un prix suffisent pour commencer.</p>}
    {offers.map((offer,index)=>editing===offer.id?form(offer):<article className="field-card field-stack" key={offer.id} aria-label={offer.title}>
      <div className="vitrine-offer-row">
        {offer.has_photo&&<img src={offerPhoto(root,offer)} alt=""/>}
        <div className="field-stack-tight">
          <div className="field-status-line"><strong>{offer.title}</strong>
            <span className={'field-badge'+(offer.active?'':' field-badge-accent')}>{offer.active?'Active':'Masquée'}</span></div>
          <p className="field-muted field-meta-line field-tabular">{[offerKinds[offer.kind],offer.category,priceLabel(offer),
            offer.duration_minutes&&offer.duration_minutes+' min',offer.lead_time,'bouton '+offerActions[offer.action]].filter(Boolean).join(' · ')}</p>
          {offer.active&&!offer.available&&<p className="field-status-warn">Invisible pour les clients : le module nécessaire est désactivé.</p>}
        </div>
      </div>
      <div className="field-row">
        <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setEditing(offer.id)}>Modifier</button>
        <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>send({action:'visibility',id:offer.id,active:!offer.active})}>{offer.active?'Masquer':'Afficher'}</button>
        <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>send({action:'duplicate',id:offer.id})}>Dupliquer</button>
        <button type="button" className="secondary" disabled={mutation.busy||!index} aria-label={'Monter '+offer.title} onClick={()=>move(index,-1)}>↑</button>
        <button type="button" className="secondary" disabled={mutation.busy||index===offers.length-1} aria-label={'Descendre '+offer.title} onClick={()=>move(index,1)}>↓</button>
      </div>
    </article>)}
  </div>;
}

function messageLabel(message:NonNullable<Commercial['order']>['message'],real:boolean) {
  if (message?.simulated||!real) return 'Simulation : aucun message envoyé. Réponse visible sur le lien de suivi du client.';
  if (!message||['pending','leased'].includes(message.state)) return 'Message au client en attente d’envoi.';
  if (['sent','delivered'].includes(message.state)) return `Client prévenu par ${message.channel==='whatsapp'?'WhatsApp':message.channel==='sms'?'SMS':'sa page de suivi'}.`;
  if (message.state==='skipped_no_consent') return 'Client sans alertes : réponse visible sur son lien de suivi.';
  return 'Message non envoyé. Contactez le client directement.';
}

export function OrderBoard({data,refresh}:{data:ProSnapshot;refresh:()=>Promise<void>}) {
  const {shop,tickets,resources,vitrine}=data;
  const [panel,setPanel]=useState<{id:string;kind:'refuse'|'propose'}>();
  const [slots,setSlots]=useState<Snapshot['slots']>();
  const latest=useRef('');
  const mutation=useMutation();
  const orders=tickets.filter(ticket=>ticket.order).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
  const decide=(ticket:Commercial,body:object)=>void mutation.run(async()=>{
    await api(`/pro/${shop.slug}/orders`,{...body,id:ticket.id,expectedVersion:ticket.version});
    setPanel(undefined);
    await refresh();
  });
  function openProposal(ticket:Commercial) {
    setPanel({id:ticket.id,kind:'propose'});
    setSlots(undefined);
    latest.current=ticket.id;
    if (ticket.mode==='nouba') void mutation.run(async()=>{
      const snapshot=await api<Snapshot>('/public/'+shop.slug);
      if (latest.current===ticket.id) setSlots(snapshot.slots.filter(slot=>resources.some(item=>item.id===slot.resource_id&&resourceEligible(item,[ticket.service_id]))));
    });
  }
  const row=(ticket:Commercial)=>{
    const order=ticket.order!;
    const requested=ticket.status==='requested';
    const waiting=requested&&Boolean(order.proposed_at);
    const cancellable=ticket.mode==='nouba'?['reserved','route','present','late','called'].includes(ticket.status):ticket.status==='waiting';
    return <article className="field-divider field-stack" key={ticket.id} aria-label={`Commande de ${ticket.name}`}>
      <div className="field-stack-tight">
        <div className="field-status-line"><strong>{ticket.name}</strong>
          <span className="field-badge">{orderLabel(ticket.status,ticket.mode!,order.action)}</span></div>
        <p className="field-tabular">{order.title} · {priceLabel(order)}</p>
        <p className="field-muted field-meta-line field-tabular">Reçue {time(ticket.created_at)}
          {ticket.slot_start?` · créneau ${time(ticket.slot_start)}`:order.proposed_at?` · rendez-vous ${time(order.proposed_at)}`:ticket.mode==='nouba'?' · Daba':''}</p>
        {order.note&&<p>Note : {order.note}</p>}
        {order.refusal_reason&&<p>Motif : {order.refusal_reason}</p>}
        {waiting&&<p className="field-status">En attente de la réponse du client au créneau proposé.</p>}
        {(waiting||order.decided_at)&&<p className="field-muted field-meta-line">{messageLabel(order.message,vitrine.messagingReal)}</p>}
        <details><summary>Prix et conditions figés</summary><OfferFacts item={order}/></details>
      </div>
      <div className="field-row">
        {requested&&!waiting&&<button type="button" disabled={mutation.busy} onClick={()=>decide(ticket,{action:'confirm'})}>Confirmer</button>}
        {requested&&<button type="button" className="secondary" disabled={mutation.busy} onClick={()=>openProposal(ticket)}>Proposer un autre créneau</button>}
        {(requested||cancellable)&&<button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setPanel({id:ticket.id,kind:'refuse'})}>{requested?'Refuser':'Annuler la commande'}</button>}
        {ticket.phone?<><a className="field-button secondary" href={'tel:'+ticket.phone}>Appeler</a><a className="field-button secondary" href={wa(ticket.phone)}>WhatsApp</a></>:<span className="field-muted field-meta-line">Numéro masqué pour votre rôle</span>}
      </div>
      {panel?.id===ticket.id&&<form className="field-inline-form field-form" onSubmit={event=>{
        event.preventDefault();
        const values=new FormData(event.currentTarget);
        if (panel.kind==='refuse') return decide(ticket,{action:'refuse',reason:values.get('reason')});
        const [at,resourceId]=String(values.get('at')).split('|');
        decide(ticket,{action:'propose',at:new Date(at).toISOString(),resourceId});
      }}>
        {panel.kind==='refuse'?<label>Motif transmis au client<input name="reason" required minLength={3} maxLength={200} autoFocus/></label>
          :ticket.mode==='wajed'?<label>Date et heure proposées<input name="at" type="datetime-local" required/></label>
          :!slots?<p role="status">Chargement des créneaux…</p>
          :slots.length?<label>Créneau proposé<select name="at" required defaultValue=""><option value="">Choisir un créneau</option>
            {slots.map(slot=><option key={slot.resource_id+slot.starts_at} value={slot.starts_at+'|'+slot.resource_id}>{formatSlot(slot.starts_at)} · {resources.find(item=>item.id===slot.resource_id)?.name}</option>)}</select></label>
          :<p>Aucun créneau libre sur les sept prochains jours.</p>}
        <div className="field-row">
          <button disabled={mutation.busy||panel.kind==='propose'&&ticket.mode==='nouba'&&!slots?.length}>{panel.kind==='refuse'?(requested?'Confirmer le refus':'Confirmer l’annulation'):'Envoyer la proposition'}</button>
          <button type="button" className="secondary" onClick={()=>setPanel(undefined)}>Fermer</button>
        </div>
      </form>}
    </article>;
  };
  const pending=orders.filter(ticket=>ticket.status==='requested').reverse();
  const closed=orders.filter(ticket=>TERMINAL_STATUSES.includes(ticket.status));
  const current=orders.filter(ticket=>ticket.status!=='requested'&&!TERMINAL_STATUSES.includes(ticket.status));
  return <div className="field-stack">
    {!vitrine.messagingReal&&<p className="field-card" role="status"><strong>Notifications en simulation.</strong> Aucun WhatsApp ni SMS n’est envoyé. Vos réponses s’affichent sur la page de suivi du client.</p>}
    {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    <section className="field-card field-stack"><h2>À confirmer ({pending.length})</h2>
      {pending.length?pending.map(row):<p className="field-muted">Aucune commande en attente de réponse.</p>}</section>
    {!!current.length&&<section className="field-card field-stack"><h2>En cours ({current.length})</h2>
      <p className="field-muted">Faites avancer ces commandes depuis le tableau de bord.</p>{current.map(row)}</section>}
    {!!closed.length&&<details className="field-card"><summary>Clôturées ({closed.length})</summary>{closed.map(row)}</details>}
  </div>;
}
