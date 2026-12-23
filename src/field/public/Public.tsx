import { useEffect,useState,type FormEvent } from 'react';
import { label,originLabels,presenceLabels,type Status,type TicketOrigin } from '../../../shared/templates';
import { orderLabel,orderStep,orderSteps,priceLabel,type OrderView } from '../../../shared/offers';
import { api } from '../api';
import { ShopMonogram } from '../Brand';
import { useLive,useMutation } from '../live';
import { OfferFacts,OfferList } from '../OfferCards';
import { TicketForm } from '../TicketForm';
import { CopyValue,ReviewScreen } from './ReviewClient';
import { href,range,ticketHref,time,wa,type PublicTicket,type Shop,type Snapshot,type Timing } from '../types';

const validOrigins: ReadonlySet<string> = new Set(['onsite_qr','remote','whatsapp','instagram']);
const terminalStatuses: ReadonlySet<Status> = new Set(['done','picked_up','absent','cancelled','no_show']);
const activeTicketKey = (slug: string) => 'noubtech-active-ticket:' + slug;

function readSavedTicket(slug: string): string | null {
  try {
    const value = sessionStorage.getItem(activeTicketKey(slug));
    return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}
export function saveActiveTicket(slug: string, token: string) {
  try { sessionStorage.setItem(activeTicketKey(slug), token); } catch {}
}
function clearActiveTicket(slug: string) {
  try { sessionStorage.removeItem(activeTicketKey(slug)); } catch {}
}

export function publicOrigin(): TicketOrigin | undefined {
  const query = new URLSearchParams(location.search);
  const value = (query.get('origin') || query.get('source') || '').toLowerCase();
  return validOrigins.has(value) ? (value as TicketOrigin) : undefined;
}

export function Identity({shop,heading:Heading='h1'}:{shop:Shop;heading?:'h1'|'h2'}) {
  return <div className="field-row field-identity">
    {shop.logo ? <img className="field-logo" src={shop.logo} alt="" referrerPolicy="no-referrer" /> : <ShopMonogram name={shop.name} />}
    <div><Heading>{shop.name}</Heading><p className="field-muted">{shop.city}</p></div>
  </div>;
}

function Timings({timing,wajed}:{timing:Timing;wajed:boolean}) {
  const reason = timing.reason === 'stale'
    ? 'Estimation non confirmée (aucun passage récent).'
    : timing.reason === 'paused'
      ? 'File en pause actuellement.'
      : timing.reason === 'unavailable'
        ? 'Aucune ressource disponible pour cette prestation.'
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

function LifecycleStepper({mode,status,order}:{mode:'nouba'|'wajed';status:Status;order?:OrderView}) {
  if (['absent','cancelled','no_show'].includes(status)) return null;
  const steps = order ? orderSteps(mode,order.action).map(text => ({key:text,text})) : mode === 'wajed'
    ? [{key:'deposited',text:'Déposé'},{key:'active',text:'En cours'},{key:'ready',text:'Prêt'},{key:'picked_up',text:'Récupéré'}]
    : [{key:'route',text:'Pris'},{key:'present',text:'Présent'},{key:'called',text:'Appelé'},{key:'active',text:'En cours'},{key:'done',text:'Terminé'}];
  const index = (() => {
    if (order) return orderStep(status);
    if (mode === 'wajed') {
      if (status === 'deposited' || status === 'waiting') return 0;
      if (status === 'active' || status === 'soon') return 1;
      if (status === 'ready' || status === 'unclaimed') return 2;
      return 3;
    }
    if (status === 'reserved' || status === 'route' || status === 'late') return 0;
    if (status === 'present') return 1;
    if (status === 'called') return 2;
    if (status === 'active') return 3;
    return 4;
  })();
  return <ol className="field-stepper" aria-label="Progression du ticket">
    {steps.map((step, idx) => (
      <li key={step.key} className={idx < index ? 'is-done' : idx === index ? 'is-current' : ''} aria-current={idx === index ? 'step' : undefined}>
        <span className="field-step-dot" aria-hidden="true" />
        <span className="field-step-label">{step.text}</span>
      </li>
    ))}
  </ol>;
}

export function SkeletonCard({dark = false}:{dark?:boolean}) {
  return <section className={`field-card field-stack${dark ? ' field-ticket-hero' : ''}`} aria-busy="true" aria-live="polite">
    <span className="field-skeleton field-skeleton-title" />
    <span className="field-skeleton field-skeleton-line" />
    <span className="field-skeleton field-skeleton-block" />
    <p className="field-muted" role="status">{dark ? 'Chargement de votre ticket…' : 'Chargement du commerce…'}</p>
  </section>;
}

function RecoverForm({slug,defaultOpen=false}:{slug:string;defaultOpen?:boolean}) {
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
  const content = <form className="field-form" onSubmit={submit}>
    <p className="field-muted">Si vous avez renseigné votre numéro à la prise de ticket, vous pouvez demander un nouveau lien privé.</p>
    <label>Numéro utilisé lors de la prise de ticket<input type="tel" required maxLength={40} autoComplete="tel" placeholder="06 00 00 00 00" value={phone} onChange={event=>setPhone(event.target.value)} /></label>
    {mutation.error && <p role="alert" className="field-error">{mutation.error}</p>}
    {notice && <p role="status" className="field-status">{notice}</p>}
    <button className="secondary" disabled={mutation.busy}>{mutation.busy ? 'Envoi…' : 'Recevoir un nouveau lien'}</button>
  </form>;
  if (defaultOpen) {
    return <section className="field-card field-stack"><h2>Retrouver mon ticket</h2>{content}</section>;
  }
  return <details className="field-card"><summary>Retrouver mon ticket</summary>{content}</details>;
}

export function PublicShop({slug}:{slug:string}) {
  const path = '/public/'+slug;
  const initial = new URLSearchParams(location.search);
  const qrResource = initial.get('resource') || '';
  const initialOrigin = publicOrigin();
  const [resource,setResource] = useState(qrResource);
  const [service,setService] = useState('');
  const [serviceIds,setServiceIds] = useState<string[]>([]);
  const [savedToken] = useState(() => readSavedTicket(slug));
  const query = new URLSearchParams();
  if (resource) query.set('resourceId',resource);
  if (serviceIds.length > 1) query.set('serviceIds',serviceIds.join(','));
  else if (service) query.set('serviceId',service);
  const {data,error,errorStatus,loading,load,liveStatus} = useLive<Snapshot>(path+'?'+query,path+'/events');
  useEffect(() => {
    if (new URLSearchParams(location.search).get('qr') === '1') void api(path+'/scan',{}).catch(()=>{});
  },[path]);

  if (loading && !data) return <SkeletonCard />;
  if (!data) {
    return <section className="field-card field-stack" role="alert">
      <h1>{errorStatus === 404 ? 'Commerce introuvable' : 'Connexion momentanément indisponible'}</h1>
      <p className="field-muted">{error || 'Impossible de charger cette page pour le moment.'}</p>
      <div className="field-row">
        {errorStatus !== 404 && <button onClick={()=>void load()}>Réessayer</button>}
        <a className="field-button secondary" href="/">Retour à l’accueil</a>
      </div>
    </section>;
  }

  const {shop,isOpen,timing,count,lastPassage,slots,ad}=data;
  const noubaOn = shop.nouba_enabled !== false && (shop.nouba_enabled || shop.mode === 'nouba');
  const wajedOn = shop.wajed_enabled !== false && (shop.wajed_enabled || shop.mode === 'wajed');
  const pureWajed = wajedOn && !noubaOn;
  const allowNow = isOpen && !shop.paused && !shop.closed;
  const acceptsNouba = noubaOn && (allowNow || !!slots.length);
  const acceptsWajed = wajedOn && isOpen && !shop.paused && shop.self_drop;
  const accepts = !shop.closed && (acceptsNouba || acceptsWajed);
  const reviewsOnly = !noubaOn && !wajedOn;
  const formPath = path+'/tickets';
  const showAd = Boolean(ad && shop.plan !== 'premium');

  const statusHeadline = shop.closed
    ? 'Fermé actuellement'
    : shop.paused
      ? 'En pause'
      : isOpen
        ? 'Ouvert'
        : 'Fermé actuellement';

  return <div className="field-stack field-brand" data-accent={shop.accent} data-appearance={shop.appearance}>
    <section className="field-card field-stack">
      <Identity shop={shop}/>
      <div className="field-status-line">
        <span className="field-status">{statusHeadline}</span>
        <span className="field-muted field-tabular">Horaires {shop.opens} – {shop.closes}</span>
        {!reviewsOnly && liveStatus === 'polling' && !error && <span className="field-muted">Actualisation auto</span>}
      </div>
      {!reviewsOnly && <>
        <p className="field-tabular">{count} {pureWajed ? 'dépôt(s) en cours ou en attente' : 'personne(s) dans la file ou en cours'}</p>
        <Timings timing={timing} wajed={pureWajed} />
        <p className="field-muted">Dernier passage {lastPassage?time(lastPassage):'non enregistré'}</p>
      </>}
      {reviewsOnly && <p className="field-muted">Ce commerce utilise uniquement le suivi d’avis client.</p>}
      <div className="field-row">
        {reviewsOnly && shop.reviews_enabled && <a className="field-button" href={`/${slug}/avis`}>Donner mon avis</a>}
        <a className="field-button secondary" href={wa(shop.whatsapp)}>Écrire sur WhatsApp</a>
        {savedToken && !reviewsOnly && <a className="field-button secondary" href={ticketHref(slug, savedToken)}>Reprendre mon ticket</a>}
      </div>
    </section>

    {error && <div role="alert" className="field-error field-row">
      <span>{error}</span>
      <button className="secondary" onClick={()=>void load()}>Actualiser</button>
    </div>}

    {shop.closed && !reviewsOnly && (
      <section className="field-card field-stack">
        <h2>Revenez pendant nos horaires</h2>
        <p className="field-muted field-tabular">Les entrées sont actuellement fermées. Horaires habituels : {shop.opens} – {shop.closes}.</p>
      </section>
    )}

    <OfferList slug={slug} offers={data.offers} />

    {accepts && <section className="field-card field-stack">
      <div>
        <h2>{noubaOn && wajedOn ? 'Prendre un ticket ou déposer' : noubaOn ? 'Prendre un ticket' : 'Déposer quelque chose'}</h2>
        <p className="field-muted">Sans compte et sans application. Votre suivi s’ouvre immédiatement.</p>
      </div>
      {!allowNow && noubaOn && <p className="field-muted">{shop.paused?'La file Daba est en pause. Choisissez Men be3d pour réserver un créneau.':'La file Daba est fermée. Choisissez Men be3d pour réserver un créneau.'}</p>}
      {noubaOn && slots[0] && <p className="field-muted field-tabular">Prochain créneau disponible : {time(slots[0].starts_at)}.</p>}
      <TicketForm shop={shop} services={data.services} resources={data.resources} path={formPath} slots={slots}
        initialResource={qrResource} initialOrigin={initialOrigin} publicForm allowNow={allowNow}
        onReceipt={receipt=>{saveActiveTicket(slug, receipt.token);location.assign(ticketHref(slug,receipt.token));}}
        onSelect={(resourceId,serviceId,ids)=>{setResource(resourceId);setService(serviceId);setServiceIds(ids);}}/>
    </section>}

    {wajedOn && !acceptsNouba && isOpen && !shop.self_drop && !shop.paused && (
      <section className="field-card field-stack">
        <h2>Dépôt au comptoir</h2>
        <p className="field-muted">Présentez-vous au comptoir pour recevoir votre ticket de suivi.</p>
      </section>
    )}

    {!reviewsOnly && <RecoverForm slug={slug} />}
    {showAd && ad && <aside className="field-card"><small className="field-muted">Publicité locale</small><h2>{ad.title}</h2><p>{ad.body}</p></aside>}
  </div>;
}

export function PublicFollow({slug,token}:{slug:string;token:string}) {
  const publicPath='/public/'+slug;
  const path=publicPath+'/t/'+token;
  const {data,error,errorStatus,loading,load,liveStatus}=useLive<PublicTicket>(path,publicPath+'/events?ticket='+encodeURIComponent(token));
  const mutation=useMutation();
  const [distance,setDistance]=useState(10);
  const [confirmCancel,setConfirmCancel]=useState(false);

  useEffect(() => {
    if (errorStatus === 404 || errorStatus === 410) clearActiveTicket(slug);
  }, [slug, errorStatus]);

  useEffect(() => {
    if (!data?.ticket) return;
    if (terminalStatuses.has(data.ticket.status)) clearActiveTicket(slug);
    else saveActiveTicket(slug, token);
  }, [slug, token, data?.ticket]);

  if (loading && !data) return <SkeletonCard dark />;

  if (!data && errorStatus === 410) {
    return <div className="field-stack">
      <section className="field-card field-stack" role="alert">
        <h1>Lien de suivi expiré</h1>
        <p className="field-muted">Par sécurité, ce lien privé n’est plus valide. Vous pouvez demander un nouveau lien ci-dessous ou retourner sur la page du commerce.</p>
        <div className="field-row"><a className="field-button" href={href(slug)}>Retour au commerce</a></div>
      </section>
      <RecoverForm slug={slug} defaultOpen />
    </div>;
  }

  if (!data && errorStatus === 404) {
    return <div className="field-stack">
      <section className="field-card field-stack" role="alert">
        <h1>Ticket introuvable</h1>
        <p className="field-muted">Ce lien a peut-être été révoqué ou remplacé par un nouveau lien de suivi.</p>
        <div className="field-row"><a className="field-button" href={href(slug)}>Retour au commerce</a></div>
      </section>
      <RecoverForm slug={slug} defaultOpen />
    </div>;
  }

  if (!data) {
    return <section className="field-card field-stack" role="alert">
      <h1>Connexion interrompue</h1>
      <p className="field-muted">{error || 'Impossible de charger votre ticket pour le moment.'}</p>
      <div className="field-row">
        <button onClick={()=>void load()}>Réessayer</button>
        <a className="field-button secondary" href={href(slug)}>Retour au commerce</a>
      </div>
    </section>;
  }

  const {shop,ticket}=data;
  if (data.review) return <ReviewScreen key={data.review.id} shop={shop} review={data.review} onClose={load}/>;
  const status=ticket.status;
  const isTerminal = terminalStatuses.has(status);
  const wait=ticket.timing?.start;
  const leave=Math.max(0,(wait?.[0]??0)-distance);
  const order=ticket.order;
  const unstarted = Boolean(ticket.cancellable) && ['requested','waiting'].includes(status);
  const editable=unstarted || ['route','present','late','called','reserved'].includes(status) && ticket.mode==='nouba';
  const proposal = status==='requested' ? order?.proposed_at : undefined;
  const maxDelays = ticket.maxDelays ?? 1;
  const delayCount = ticket.delayCount ?? 0;
  const canDelay = ['route','present','called'].includes(status) && delayCount < maxDelays;
  const servicesLabel = order ? order.title : ticket.services?.length
    ? ticket.services.map(item => item.name).join(' + ')
    : ticket.service;
  const followUrl = new URL(ticketHref(slug, token), location.origin).href;
  const act=(action:string, after?:()=>void)=>mutation.run(async()=>{
    await api(path,{action,expectedVersion:ticket.version});
    after?.();
    await load();
  });

  const terminalNote = status === 'done'
    ? 'Merci de votre visite, votre prestation est terminée.'
    : status === 'picked_up'
      ? order ? 'Votre commande a bien été récupérée. Merci de votre confiance.' : 'Votre dépôt a bien été récupéré. Merci de votre confiance.'
      : status === 'cancelled'
        ? order ? order.refusal_reason ? `Motif du commerce : ${order.refusal_reason}` : 'Cette commande a été annulée.' : 'Ce ticket a été annulé. Vous pouvez reprendre un ticket quand vous le souhaitez.'
        : status === 'absent' || status === 'no_show'
          ? 'Votre tour est passé. Revenez sur la page du commerce pour reprendre une place.'
          : '';

  return <div className="field-stack field-brand" data-accent={shop.accent} data-appearance={shop.appearance}>
    <section className="field-card field-ticket-hero field-stack" aria-live="polite">
      <Identity shop={shop} />
      {status==='called' && <div className="field-called-banner" role="alert">
        <strong>C’est votre tour — présentez-vous à {ticket.resource}</strong>
        {ticket.calledAt && <span className="field-tabular">Appelé à {time(ticket.calledAt)}</span>}
      </div>}
      <div className="field-stack-tight">
        <h2>{order?'Commande':'Ticket'} de {ticket.name}</h2>
        <p className="field-status">{order?orderLabel(status,ticket.mode,order.action):label(status,shop.template)}</p>
        {!order && <p className="field-muted">
          {ticket.presence ? presenceLabels[ticket.presence] : ''}{ticket.presence && ticket.origin ? ' · ' : ''}{ticket.origin ? originLabels[ticket.origin] : ''}
        </p>}
      </div>
      <LifecycleStepper mode={ticket.mode} status={status} order={order} />
      <p className="field-tabular">{servicesLabel}{order ? ` · ${priceLabel(order)}` : (ticket.totalMinutes ? ` (${ticket.totalMinutes} min)` : '') + ` · ${ticket.resource}`}</p>
      {status==='requested' && !proposal && <p>Le commerce doit confirmer votre demande. La réponse s’affichera ici.</p>}
      {order?.proposed_at && order.decided_at && !isTerminal && !ticket.reservation && <p className="field-tabular">Rendez-vous {time(order.proposed_at)}</p>}
      {ticket.reservation && !proposal && <p className="field-tabular">Créneau {time(ticket.reservation.starts_at)} – {time(ticket.reservation.ends_at)}</p>}
      {ticket.position && <p className="field-position field-tabular">Position {ticket.position}</p>}
      {ticket.mode==='nouba' && maxDelays > 0 && delayCount > 0 && (
        <p className="field-muted field-tabular">Retards signalés : {delayCount} / {maxDelays}</p>
      )}
      {ticket.timing && <Timings timing={ticket.timing} wajed={ticket.mode==='wajed'} />}
      {ticket.pickupCode && <div className="field-code-box">
        <span>Code de retrait (à présenter au comptoir)</span>
        <strong className="field-code">{ticket.pickupCode}</strong>
        <CopyValue value={ticket.pickupCode} caption="Copier le code" label="Code de retrait" />
      </div>}
      {status==='unclaimed' && <p className="field-muted">Votre {order?'commande':'dépôt'} reste conservé{order?'e':''} par le commerce jusqu’au retrait validé.</p>}
      {ticket.pickupUntil && ['ready','unclaimed'].includes(status) && (
        <p className="field-tabular">Fenêtre de récupération jusqu’au {time(ticket.pickupUntil)}. Vérifiez les horaires du commerce.</p>
      )}
      {ticket.mode==='nouba' && wait && ['route','late'].includes(status) && <div className="field-form field-leave-box">
        <label>Temps de trajet<select value={distance} onChange={event=>setDistance(Number(event.target.value))}>
          {[10,20,30].map(value=><option key={value} value={value}>{value} min</option>)}
        </select></label>
        <strong>{leave>0?`Pars dans ${leave} min`:'Pars daba'}</strong>
      </div>}
      {terminalNote && <p className="field-muted">{terminalNote}</p>}
      {!isTerminal && liveStatus === 'polling' && (
        <p className="field-muted field-meta-line">Mise à jour automatique active (mode secours).</p>
      )}
    </section>

    {(error || mutation.error) && <div role="alert" className="field-error field-row">
      <span>{error || mutation.error}</span>
      <button className="secondary" onClick={()=>void load()}>Actualiser</button>
    </div>}

    {proposal && !confirmCancel && <section className="field-card field-stack">
      <h2>Le commerce propose un autre créneau</h2>
      <p className="field-tabular"><strong>{time(proposal)}</strong></p>
      <div><button disabled={mutation.busy} onClick={()=>void act('accept-slot')}>Accepter ce créneau</button></div>
    </section>}

    {editable && !confirmCancel && <section className="field-action-grid" aria-label="Actions sur votre ticket">
      {!unstarted && status!=='present' && !(status==='called' && ticket.presence==='on_site') && (
        <button disabled={mutation.busy} onClick={()=>void act('check-in')}>{mutation.busy ? 'Envoi…' : 'Je suis là'}</button>
      )}
      {canDelay && (
        <button className="secondary" disabled={mutation.busy} onClick={()=>void act('delay')}>Je retarde</button>
      )}
      <button className="secondary" disabled={mutation.busy} onClick={()=>{mutation.clearError();setConfirmCancel(true);}}>J’annule</button>
    </section>}

    {editable && confirmCancel && <section className="field-card field-stack field-confirm-box" role="alertdialog" aria-label="Confirmer l’annulation">
      <strong>{order?'Annuler cette commande ?':'Annuler ce ticket ?'}</strong>
      <p className="field-muted">Votre place sera libérée immédiatement. Cette action est définitive.</p>
      <div className="field-row">
        <button className="field-cta-coral" disabled={mutation.busy} onClick={()=>void act('cancel',()=>setConfirmCancel(false))}>
          {mutation.busy ? 'Annulation…' : 'Confirmer l’annulation'}
        </button>
        <button className="secondary" disabled={mutation.busy} onClick={()=>setConfirmCancel(false)}>{order?'Garder ma commande':'Garder mon ticket'}</button>
      </div>
    </section>}

    {order && <section className="field-card field-stack">
      <h2>Votre commande</h2>
      <OfferFacts item={order} />
      {order.note && <p>Votre note : {order.note}</p>}
    </section>}

    <section className="field-card field-stack">
      <p className="field-muted">Gardez cette page ouverte ou copiez votre lien privé pour revenir sans compte.</p>
      <div className="field-row">
        <CopyValue value={followUrl} caption="Copier mon lien de suivi" label="Lien privé de suivi" />
        <a className="field-button secondary" href={wa(shop.whatsapp)}>Écrire sur WhatsApp</a>
        <a className="field-button secondary" href={href(slug)}>Retour au commerce</a>
      </div>
    </section>
  </div>;
}
