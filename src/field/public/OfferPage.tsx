import { useEffect,useRef,useState,type FormEvent } from 'react';
import { offerActions,offerMode,priceLabel,type Offer } from '../../../shared/offers';
import { templates } from '../../../shared/templates';
import { api,ApiError } from '../api';
import { useLive,useMutation } from '../live';
import { OfferFacts,offerPhoto } from '../OfferCards';
import { Identity,publicOrigin,saveActiveTicket,SkeletonCard } from './Public';
import { formatSlot,resourceEligible } from '../TicketForm';
import { href,ticketHref,wa,type Receipt,type Snapshot } from '../types';

export function OfferPage({slug,id}:{slug:string;id:string}) {
  const path='/public/'+slug;
  const {data,error,loading,load}=useLive<Snapshot>(path,path+'/events');
  const [open,setOpen]=useState(false);
  if (loading&&!data) return <SkeletonCard/>;
  const offer=data?.offers.find(item=>item.id===id);
  if (!data||!offer) return <section className="field-card field-stack" role="alert">
    <h1>{data?'Offre indisponible':'Connexion interrompue'}</h1>
    <p className="field-muted">{data?'Cette offre n’est plus proposée par le commerce.':error}</p>
    <div className="field-row">
      {!data&&<button onClick={()=>void load()}>Réessayer</button>}
      <a className="field-button secondary" href={href(slug)}>Voir le commerce</a>
    </div>
  </section>;
  const {shop}=data;
  const mode=offerMode(shop,offer.action);
  const allowNow=data.isOpen&&!shop.paused&&!shop.closed;
  const slots=data.slots.filter(slot=>data.resources.some(item=>item.id===slot.resource_id&&resourceEligible(item,[offer.service_id])));
  const available=!shop.closed&&(mode==='wajed'?!shop.paused:allowNow||slots.length>0);
  return <div className="field-stack field-brand vitrine-page" data-accent={shop.accent} data-appearance={shop.appearance}>
    <article className="field-card field-stack">
      <a href={href(slug)+location.search}>← {shop.name}</a>
      {offer.has_photo&&<img className="vitrine-photo" src={offerPhoto(path,offer)} alt={offer.title} width="800" height="500"/>}
      <h1>{offer.title}</h1>
      {offer.category&&<p className="field-muted">{offer.category}</p>}
      <OfferFacts item={offer}/>
      {offer.description&&<p className="vitrine-text">{offer.description}</p>}
    </article>
    {!available&&<section className="field-card field-stack">
      <h2>Demandes suspendues pour le moment</h2>
      <p className="field-muted field-tabular">Horaires habituels : {shop.opens} – {shop.closes}. Vous pouvez aussi écrire au commerce.</p>
      <div><a className="field-button secondary" href={wa(shop.whatsapp)}>Écrire sur WhatsApp</a></div>
    </section>}
    {available&&open&&<OrderForm snapshot={data} offer={offer} slots={slots} allowNow={allowNow} nouba={mode==='nouba'} reload={load}/>}
    {available&&!open&&<div className="vitrine-sticky">
      <span className="vitrine-price field-tabular">{priceLabel(offer)}</span>
      <button type="button" onClick={()=>setOpen(true)}>{offerActions[offer.action]}</button>
    </div>}
    <Identity shop={shop} heading="h2"/>
  </div>;
}

function OrderForm({snapshot,offer,slots,allowNow,nouba,reload}:{snapshot:Snapshot;offer:Offer;slots:Snapshot['slots'];allowNow:boolean;nouba:boolean;reload:()=>Promise<void>}) {
  const {shop,resources}=snapshot;
  const [choice,setChoice]=useState<'now'|'later'>('now');
  const later=nouba&&(choice==='later'||!allowNow);
  const [seen,setSeen]=useState(offer.version);
  const changed=seen!==offer.version;
  const request=useRef<{id:string;body:string}>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const {error,busy,run}=useMutation();
  useEffect(()=>{heading.current?.scrollIntoView({block:'start'});heading.current?.focus({preventScroll:true});},[]);
  const hints=templates[shop.template].fields.map(field=>field.label.toLowerCase());
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    const [resourceId,slot]=later?String(values.get('slot')??'').split('|'):[];
    const body={offerId:offer.id,offerVersion:seen,name:values.get('name'),phone:values.get('phone'),note:values.get('note'),
      consent:values.has('consent'),origin:publicOrigin(),resourceId,slot};
    const serialized=JSON.stringify(body);
    if (request.current?.body!==serialized) request.current={id:crypto.randomUUID(),body:serialized};
    void run(async()=>{
      try {
        const receipt=await api<Receipt>(`/public/${shop.slug}/orders`,{...body,requestId:request.current!.id});
        saveActiveTicket(shop.slug,receipt.token);
        location.assign(ticketHref(shop.slug,receipt.token));
      } catch (cause) {
        if (cause instanceof ApiError&&cause.status===409) await reload();
        throw cause;
      }
    });
  }
  return <section className="field-card field-stack">
    <h2 ref={heading} tabIndex={-1}>{offerActions[offer.action]} · {offer.title}</h2>
    <p className="field-muted">Sans compte. Le commerce confirme votre demande avant tout engagement.</p>
    <form className="field-form" onSubmit={submit}>
      {nouba&&<div className="field-segmented" role="group" aria-label="Quand venir">
        <button type="button" className={later?'secondary':''} aria-pressed={!later} disabled={!allowNow} onClick={()=>setChoice('now')}>Daba</button>
        <button type="button" className={later?'':'secondary'} aria-pressed={later} onClick={()=>setChoice('later')}>Men be3d</button>
      </div>}
      {later&&(slots.length?<label>Créneau souhaité<select name="slot" required defaultValue=""><option value="">Choisir un créneau</option>
        {slots.map(slot=><option key={slot.resource_id+slot.starts_at} value={slot.resource_id+'|'+slot.starts_at}>
          {formatSlot(slot.starts_at)} · {resources.find(item=>item.id===slot.resource_id)?.name}</option>)}
      </select></label>:<p className="field-muted">Aucun créneau disponible sur les sept prochains jours.</p>)}
      <label>Prénom<input name="name" autoComplete="given-name" required maxLength={60} placeholder="Ex. Sara"/></label>
      <label>Téléphone<input name="phone" type="tel" autoComplete="tel" required maxLength={40} placeholder="06 00 00 00 00"/></label>
      <label>Note courte (facultatif)<input name="note" maxLength={200} placeholder={hints.length?'Ex. '+hints.join(', '):'Précision utile pour le commerce'}/></label>
      {snapshot.messagingReal
        ? <label className="field-check"><input name="consent" type="checkbox"/> Me prévenir par WhatsApp ou SMS</label>
        : <p className="field-muted field-meta-line">Alertes WhatsApp et SMS en simulation : aucun message ne sera envoyé. La réponse du commerce s’affichera sur votre page de suivi.</p>}
      {changed&&<div className="field-error field-stack-tight" role="alert">
        <span>Le commerce vient de modifier cette offre. Prix actuel : {priceLabel(offer)}. Relisez les conditions ci-dessus.</span>
        <button type="button" className="secondary" onClick={()=>setSeen(offer.version)}>J’ai vérifié, continuer</button>
      </div>}
      {error&&!changed&&<p className="field-error" role="alert">{error}</p>}
      <button disabled={busy||changed||later&&!slots.length}>{busy?'Envoi en cours…':`Envoyer ma demande · ${priceLabel(offer)}`}</button>
    </form>
  </section>;
}
