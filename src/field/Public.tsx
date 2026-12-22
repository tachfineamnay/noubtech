import { useEffect,useState,type FormEvent } from 'react';
import { label,presenceLabels } from '../../shared/templates';
import { api } from './api';
import { ShopMonogram } from './Brand';
import { useLive,useMutation } from './live';
import { TicketForm } from './TicketForm';
import { ReviewScreen } from './ReviewClient';
import { href,range,ticketHref,time,wa,type PublicTicket,type Shop,type Snapshot,type Timing } from './types';

export function Identity({shop}:{shop:Shop}) {
  return <div className="field-row field-identity">
    {shop.logo ? <img className="field-logo" src={shop.logo} alt="" /> : <ShopMonogram name={shop.name} />}
    <div><h1>{shop.name}</h1><p className="field-muted">{shop.city}</p></div>
  </div>;
}
function Timings({timing,wajed}:{timing:Timing;wajed:boolean}) {
  const reason = timing.reason === 'stale'
    ? 'Estimation non confirmée (aucun passage récent).'
    : timing.reason === 'paused'
      ? 'File en pause actuellement.'
      : timing.reason === 'unavailable'
        ? 'Aucune ressource disponible pour ce service.'
        : '';
  return <div className="field-stack">
    <dl className="field-grid field-metrics">
      <div><dt>Devant vous</dt><dd>{timing.ahead}</dd></div>
      {!wajed && timing.presentAhead !== undefined && <div><dt>Présents / en route</dt><dd>{timing.presentAhead} / {timing.remoteAhead ?? 0}</dd></div>}
      <div><dt>{wajed?'Début estimé':'Attente estimée'}</dt><dd>{range(timing.start)}</dd></div>
      {wajed && <div><dt>Prêt dans environ</dt><dd>{range(timing.ready)}</dd></div>}
    </dl>
    {timing.reliable === false && reason && <p className="field-muted">{reason}</p>}
  </div>;
}
function RecoverForm({slug}:{slug:string}) {
  const [phone,setPhone] = useState('');
  const [notice,setNotice] = useState('');
  const mutation = useMutation();
  function submit(event:FormEvent) {
    event.preventDefault();
    void mutation.run(async()=>{
      const result = await api<{message:string}>(`/public/${slug}/tickets/recover`,{phone});
      setNotice(result.message);
      setPhone('');
    });
  }
  return <details className="field-card"><summary>Retrouver mon ticket</summary>
    <form className="field-form" onSubmit={submit}>
      <label>Numéro utilisé lors de la prise de ticket<input type="tel" required maxLength={40} value={phone} onChange={event=>setPhone(event.target.value)} /></label>
      {mutation.error && <p role="alert" className="field-error">{mutation.error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button className="secondary" disabled={mutation.busy}>Recevoir un nouveau lien</button>
    </form>
  </details>;
}
export function PublicShop({slug}:{slug:string}) {
  const path = '/public/'+slug;
  const initial = new URLSearchParams(location.search);
  const qrResource = initial.get('resource') || '';
  const [resource,setResource] = useState(qrResource);
  const [service,setService] = useState('');
  const query = new URLSearchParams();
  if (resource) query.set('resourceId',resource);
  if (service) query.set('serviceId',service);
  const {data,error,load} = useLive<Snapshot>(path+'?'+query,path+'/events');
  useEffect(() => {
    if (new URLSearchParams(location.search).get('qr') === '1') void api(path+'/scan',{}).catch(()=>{});
  },[path]);
  if (!data) return <p role={error?'alert':'status'}>{error || 'Chargement du commerce…'}</p>;
  const {shop,isOpen,timing,count,lastPassage,slots,ad}=data;
  const allowNow = isOpen && !shop.paused && !shop.closed;
  const accepts = !shop.closed && (shop.mode==='nouba' ? allowNow || !!slots.length : isOpen && !shop.paused && shop.self_drop);
  const formPath = path+'/tickets';
  return <div className="field-stack field-brand" data-accent={shop.accent} data-appearance={shop.appearance}>
    <section className="field-card">
      <Identity shop={shop}/>
      <p className="field-status">{shop.closed?'Fermé actuellement':shop.paused?'En pause':isOpen?'Ouvert':'Fermé actuellement'}</p>
      <p>{count} {shop.mode==='wajed'?'dépôt(s) en cours ou en attente':'personne(s) dans la file'}</p>
      <Timings timing={timing} wajed={shop.mode==='wajed'} />
      <p className="field-muted">Dernier passage {lastPassage?time(lastPassage):'non enregistré'}</p>
      <a className="field-button secondary" href={wa(shop.whatsapp)}>Écrire sur WhatsApp</a>
    </section>
    {error && <p role="alert" className="field-error">{error} <button onClick={()=>void load()}>Actualiser</button></p>}
    {accepts && <section className="field-card">
      <h2>{shop.mode==='nouba'?'Prendre un ticket':'Déposer quelque chose'}</h2>
      {!allowNow && shop.mode==='nouba' && <p>{shop.paused?'La file Daba est en pause. Choisissez Men be3d pour réserver.':'La file Daba est fermée. Choisissez Men be3d pour réserver.'}</p>}
      {slots[0]&&<p>Prochain créneau disponible le {time(slots[0].starts_at)}.</p>}
      <TicketForm shop={shop} services={data.services} resources={data.resources} path={formPath} slots={slots} initialResource={qrResource} publicForm allowNow={allowNow}
        onReceipt={receipt=>location.assign(ticketHref(slug,receipt.token))} onSelect={(resourceId,serviceId)=>{setResource(resourceId);setService(serviceId);}}/>
    </section>}
    {shop.mode==='wajed' && isOpen && !shop.self_drop && !shop.paused && <p className="field-card">Présentez-vous au comptoir pour recevoir votre ticket de suivi.</p>}
    <RecoverForm slug={slug} />
    {ad && <aside className="field-card"><small>Publicité locale</small><h2>{ad.title}</h2><p>{ad.body}</p></aside>}
  </div>;
}
export function PublicFollow({slug,token}:{slug:string;token:string}) {
  const publicPath='/public/'+slug;
  const path=publicPath+'/t/'+token;
  const {data,error,load}=useLive<PublicTicket>(path,publicPath+'/events?ticket='+encodeURIComponent(token));
  const mutation=useMutation();
  const [distance,setDistance]=useState(10);
  if (!data) return <p role={error?'alert':'status'}>{error || 'Chargement du ticket…'}</p>;
  const {shop,ticket}=data;
  if (data.review) return <ReviewScreen key={data.review.id} shop={shop} review={data.review} onClose={load}/>;
  const status=ticket.status;
  const wait=ticket.timing?.start;
  const leave=Math.max(0,(wait?.[0]??0)-distance);
  const editable=['route','present','late','reserved'].includes(status) && ticket.mode==='nouba';
  const act=(action:string)=>mutation.run(async()=>{await api(path,{action,expectedVersion:ticket.version});await load();});
  return <div className="field-stack field-brand" data-accent={shop.accent} data-appearance={shop.appearance}>
    <section className="field-card field-ticket-hero field-stack" aria-live="polite">
      <Identity shop={shop} />
      <h2>Ticket de {ticket.name}</h2>
      <p className="field-status">{label(status,shop.template)}</p>
      {ticket.presence && <p className="field-muted">{presenceLabels[ticket.presence]}</p>}
      <p>{ticket.service} · {ticket.resource}</p>
      {ticket.reservation && <p className="field-tabular">Créneau {time(ticket.reservation.starts_at)} – {time(ticket.reservation.ends_at)}</p>}
      {ticket.position && <p className="field-tabular">Position {ticket.position}</p>}
      {ticket.timing && <Timings timing={ticket.timing} wajed={ticket.mode==='wajed'} />}
      {ticket.pickupCode && <div className="field-code-box"><span>Code de retrait</span><strong className="field-code">{ticket.pickupCode}</strong></div>}
      {status==='unclaimed' && <p className="field-muted">Votre dépôt reste conservé par le commerce jusqu’au retrait validé.</p>}
      {ticket.pickupUntil && ['ready','unclaimed'].includes(status) && <p>Fenêtre de récupération jusqu’au {time(ticket.pickupUntil)}. Vérifiez les horaires du commerce.</p>}
      {ticket.mode==='nouba' && wait && ['route','late'].includes(status) && <div className="field-form">
        <label>Temps de trajet<select value={distance} onChange={event=>setDistance(Number(event.target.value))}>
          {[10,20,30].map(value=><option key={value} value={value}>{value} min</option>)}
        </select></label>
        <strong>{leave>0?`Pars dans ${leave} min`:'Pars daba'}</strong>
      </div>}
    </section>
    {(error || mutation.error) && <p role="alert" className="field-error">{error || mutation.error}</p>}
    {editable && <section className="field-row">
      {status!=='present' && <button disabled={mutation.busy} onClick={()=>void act('check-in')}>Je suis là</button>}
      {!['late','reserved'].includes(status) && <button className="secondary" disabled={mutation.busy} onClick={()=>void act('delay')}>Je retarde</button>}
      <button className="secondary" disabled={mutation.busy} onClick={()=>{if (confirm('Annuler ce ticket ?')) void act('cancel');}}>J’annule</button>
    </section>}
    <a href={href(slug)}>Retour au commerce</a>
  </div>;
}
