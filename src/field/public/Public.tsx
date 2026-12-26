import { useEffect,useState,type FormEvent } from 'react';
import { LoyaltyCard } from '../LoyaltyCard';
import { CodFollow } from './CodFollow';
import { SlotPicker } from '../SlotPicker';
import { t } from '../lang';
import { label,type Status,type TicketOrigin } from '../../../shared/templates';
import { api } from '../api';
import { ShopMonogram } from '../Brand';
import { useLive,useMutation } from '../live';
import { OrderFollowCard,VitrineOffersSection } from './VitrineClient';
import { TicketForm } from '../TicketForm';
import { CopyValue,ReviewScreen } from './ReviewClient';
import { clock,href,range,slotTime,ticketHref,time,wa,type PublicTicket,type Shop,type Snapshot,type Timing } from '../types';

const validOrigins: ReadonlySet<string> = new Set(['onsite_qr','remote','whatsapp','instagram','qrib']);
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
function saveActiveTicket(slug: string, token: string) {
  try { sessionStorage.setItem(activeTicketKey(slug), token); } catch {}
}
function clearActiveTicket(slug: string) {
  try { sessionStorage.removeItem(activeTicketKey(slug)); } catch {}
}

export function Identity({shop}:{shop:Shop}) {
  return <div className="field-row field-identity">
    {shop.logo ? <img className="field-logo" src={shop.logo} alt="" referrerPolicy="no-referrer" /> : <ShopMonogram name={shop.name} />}
    <div><h1>{shop.name}</h1><p className="field-muted">{shop.city}</p></div>
  </div>;
}

const aheadNote = (timing:Timing) => timing.ahead > 0 && timing.presentAhead !== undefined
  ? [timing.presentAhead && t('{v1} sur place', { v1: timing.presentAhead }), timing.remoteAhead && t('{v1} en route', { v1: timing.remoteAhead })].filter(Boolean).join(', ') : '';

function Timings({timing,wajed,ahead=true,started=false}:{timing:Timing;wajed:boolean;ahead?:boolean;started?:boolean}) {
  const reason = timing.reason === 'stale'
    ? t('Estimation non confirmée (aucun passage récent).')
    : timing.reason === 'paused'
      ? t('File en pause actuellement.')
      : timing.reason === 'unavailable'
        ? t('Aucun poste disponible pour cette prestation.')
        : '';
  return <div className="field-stack">
    <dl className="field-grid field-metrics">
      {ahead && <div><dt>{t('Devant vous')}</dt><dd>{timing.ahead}</dd>{!wajed && aheadNote(timing) && <dd className="field-metric-note">{aheadNote(timing)}</dd>}</div>}
      {!started && <div><dt>{wajed?t('Début estimé'):t('Attente estimée')}</dt><dd>{range(timing.start)}</dd></div>}
      {wajed && <div><dt>{t('Prêt dans environ')}</dt><dd>{range(timing.ready)}</dd></div>}
    </dl>
    {timing.reliable === false && reason && <p className="field-muted">{reason}</p>}
  </div>;
}

export function LifecycleStepper({mode,status}:{mode:'nouba'|'wajed';status:Status}) {
  if (['absent','cancelled','no_show'].includes(status)) return null;
  const steps = mode === 'wajed'
    ? [{key:'deposited',text:t('Déposé')},{key:'active',text:t('En cours')},{key:'ready',text:t('Prêt')},{key:'picked_up',text:t('Récupéré')}]
    : [{key:'route',text:t('Pris')},{key:'present',text:t('Présent')},{key:'called',text:t('Appelé')},{key:'active',text:t('En cours')},{key:'done',text:t('Terminé')}];
  const index = (() => {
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
  return <ol className="field-stepper" aria-label={t('Progression du ticket')}>
    {steps.map((step, idx) => (
      <li key={step.key} className={idx < index ? 'is-done' : idx === index ? 'is-current' : ''} aria-current={idx === index ? 'step' : undefined}>
        <span className="field-step-dot" aria-hidden="true" />
        <span className="field-step-label">{step.text}</span>
      </li>
    ))}
  </ol>;
}

function SkeletonCard({dark = false}:{dark?:boolean}) {
  return <section className={`field-card field-stack${dark ? ' field-ticket-hero' : ''}`} aria-busy="true" aria-live="polite">
    <span className="field-skeleton field-skeleton-title" />
    <span className="field-skeleton field-skeleton-line" />
    <span className="field-skeleton field-skeleton-block" />
    <p className="field-muted" role="status">{dark ? t('Chargement de votre ticket…') : t('Chargement du commerce…')}</p>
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
    <p className="field-muted">{t('Si vous avez renseigné votre numéro à la prise de ticket, vous pouvez demander un nouveau lien privé.')}</p>
    <label>{t('Numéro utilisé lors de la prise de ticket')}<input type="tel" required maxLength={40} autoComplete="tel" placeholder="06 00 00 00 00" value={phone} onChange={event=>setPhone(event.target.value)} /></label>
    {mutation.error && <p role="alert" className="field-error">{mutation.error}</p>}
    {notice && <p role="status" className="field-status">{notice}</p>}
    <button className="secondary" disabled={mutation.busy}>{mutation.busy ? t('Envoi…') : t('Recevoir un nouveau lien')}</button>
  </form>;
  if (defaultOpen) {
    return <section className="field-card field-stack"><h2>{t('Retrouver mon ticket')}</h2>{content}</section>;
  }
  return <details className="field-card"><summary>{t('Retrouver mon ticket')}</summary>{content}</details>;
}

export function PublicShop({slug}:{slug:string}) {
  const path = '/public/'+slug;
  const initial = new URLSearchParams(location.search);
  const qrResource = initial.get('resource') || '';
  const rawOrigin = (initial.get('origin') || initial.get('source') || '').toLowerCase();
  const initialOrigin: TicketOrigin | undefined = validOrigins.has(rawOrigin) ? (rawOrigin as TicketOrigin) : undefined;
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

  useEffect(() => { if (data) document.title = data.shop.name; },[data?.shop.name]);

  if (loading && !data) return <SkeletonCard />;
  if (!data) {
    return <section className="field-card field-stack" role="alert">
      <h1>{errorStatus === 404 ? t('Commerce introuvable') : t('Connexion momentanément indisponible')}</h1>
      <p className="field-muted">{error || t('Impossible de charger cette page pour le moment.')}</p>
      <div className="field-row">
        {errorStatus !== 404 && <button onClick={()=>void load()}>{t('Réessayer')}</button>}
        <a className="field-button secondary" href="/">{t('Retour à l’accueil')}</a>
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
    ? t('Fermé actuellement')
    : shop.paused
      ? t('En pause')
      : isOpen
        ? t('Ouvert')
        : t('Fermé actuellement');

  return <div className="field-shop-page field-brand" data-accent={shop.accent} data-appearance={shop.appearance}>
   <div className="field-stack">
    <section className="field-card field-stack">
      <Identity shop={shop}/>
      <div className="field-status-line">
        <span className="field-status field-status-pill">{statusHeadline}</span>
        <span className="field-muted field-tabular">{shop.opens} – {shop.closes}</span>
        {!reviewsOnly && liveStatus === 'polling' && !error && <span className="field-muted">{t('Actualisation auto')}</span>}
      </div>
      {!reviewsOnly && <>
        {pureWajed && <p className="field-tabular">{t('{v1} dépôt(s) en cours ou en attente', { v1: count })}</p>}
        <Timings timing={timing} wajed={pureWajed} />
        {lastPassage && <p className="field-muted field-meta-line">{t('Dernier passage : {v1}', { v1: time(lastPassage) })}</p>}
      </>}
      {reviewsOnly && <p className="field-muted">{t('Ce commerce utilise uniquement le suivi d’avis client.')}</p>}
      <div className="field-row">
        {savedToken && !reviewsOnly && <a className="field-button" href={ticketHref(slug, savedToken)}>{t('Reprendre mon ticket')}</a>}
        {reviewsOnly && shop.reviews_enabled && <a className="field-button" href={`/${slug}/avis`}>{t('Donner mon avis')}</a>}
        <a className="field-button secondary field-offers-jump" href="#vitrine">{t('Voir les offres')}</a>
        <a className="field-button secondary" href={wa(shop.whatsapp)}>{t('WhatsApp')}</a>
      </div>
    </section>

    {error && <div role="alert" className="field-error field-row">
      <span>{error}</span>
      <button className="secondary" onClick={()=>void load()}>{t('Actualiser')}</button>
    </div>}

    {shop.closed && !reviewsOnly && (
      <section className="field-card field-stack">
        <h2>{t('Revenez pendant nos horaires')}</h2>
        <p className="field-muted field-tabular">{t('Les entrées sont actuellement fermées. Horaires habituels : {v1} – {v2}.', { v1: shop.opens, v2: shop.closes })}</p>
      </section>
    )}

    {accepts && <section className="field-card field-stack">
      <div>
        <h2>{noubaOn && wajedOn ? t('Prendre un ticket ou déposer') : noubaOn ? t('Prendre un ticket') : t('Faire un dépôt')}</h2>
        <p className="field-muted">{t('Sans compte et sans application. Votre suivi s’ouvre immédiatement.')}</p>
      </div>
      {!allowNow && noubaOn && <p className="field-muted">{shop.paused?t('La file Daba est en pause. Choisissez Men be3d pour réserver un créneau.'):t('La file Daba est fermée. Choisissez Men be3d pour réserver un créneau.')}</p>}
      {noubaOn && slots[0] && <p className="field-muted field-tabular">{t('Prochain créneau : {v1}', { v1: slotTime(slots[0].starts_at) })}</p>}
      <TicketForm shop={shop} services={data.services} resources={data.resources} path={formPath} slots={slots}
        initialResource={qrResource} initialOrigin={initialOrigin} publicForm allowNow={allowNow}
        onReceipt={receipt=>{saveActiveTicket(slug, receipt.token);location.assign(ticketHref(slug,receipt.token));}}
        onSelect={(resourceId,serviceId,ids)=>{setResource(resourceId);setService(serviceId);setServiceIds(ids);}}/>
    </section>}

    {wajedOn && !acceptsNouba && isOpen && !shop.self_drop && !shop.paused && (
      <section className="field-card field-stack">
        <h2>{t('Dépôt au comptoir')}</h2>
        <p className="field-muted">{t('Présentez-vous au comptoir pour recevoir votre ticket de suivi.')}</p>
      </section>
    )}

    {!reviewsOnly && <RecoverForm slug={slug} />}
    {showAd && ad && <aside className="field-card"><small className="field-muted">{t('Publicité locale')}</small><h2>{ad.title}</h2><p>{ad.body}</p></aside>}
   </div>
   <div className="field-stack">
    <VitrineOffersSection
      shop={shop}
      slots={slots}
      allowNow={allowNow}
      onOrderCreated={receipt=>saveActiveTicket(slug, receipt.token)}
    />
   </div>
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

  // L'onglet en arrière-plan annonce le statut, surtout « Appelé ».
  const title = data && `${t(label(data.ticket.status,data.shop.template))} · ${data.shop.name}`;
  useEffect(() => { if (title) document.title = title; }, [title]);

  if (loading && !data) return <SkeletonCard dark />;

  if (!data && errorStatus === 410) {
    return <div className="field-stack">
      <section className="field-card field-stack" role="alert">
        <h1>{t('Lien de suivi expiré')}</h1>
        <p className="field-muted">{t('Par sécurité, ce lien privé n’est plus valide. Vous pouvez demander un nouveau lien ci-dessous ou retourner sur la page du commerce.')}</p>
        <div className="field-row"><a className="field-button" href={href(slug)}>{t('Retour au commerce')}</a></div>
      </section>
      <RecoverForm slug={slug} defaultOpen />
    </div>;
  }

  if (!data && errorStatus === 404) {
    return <div className="field-stack">
      <section className="field-card field-stack" role="alert">
        <h1>{t('Ticket introuvable')}</h1>
        <p className="field-muted">{t('Ce lien a peut-être été révoqué ou remplacé par un nouveau lien de suivi.')}</p>
        <div className="field-row"><a className="field-button" href={href(slug)}>{t('Retour au commerce')}</a></div>
      </section>
      <RecoverForm slug={slug} defaultOpen />
    </div>;
  }

  if (!data) {
    return <section className="field-card field-stack" role="alert">
      <h1>{t('Connexion interrompue')}</h1>
      <p className="field-muted">{error || t('Impossible de charger votre ticket pour le moment.')}</p>
      <div className="field-row">
        <button onClick={()=>void load()}>{t('Réessayer')}</button>
        <a className="field-button secondary" href={href(slug)}>{t('Retour au commerce')}</a>
      </div>
    </section>;
  }

  const {shop,ticket}=data;
  if (data.cod) return <div className="field-stack field-narrow">
    <Identity shop={shop}/>
    {data.review && <ReviewScreen key={data.review.id} shop={shop} review={data.review} onClose={load}/>}
    <CodFollow path={path} order={data.cod} onChange={load}/>
    <LoyaltyCard path={path}/>
  </div>;
  if (data.review) return <ReviewScreen key={data.review.id} shop={shop} review={data.review} onClose={load}/>;
  const status=ticket.status;
  const isTerminal = terminalStatuses.has(status);
  const wait=ticket.timing?.start;
  const started=['active','soon'].includes(status);
  const leave=Math.max(0,(wait?.[0]??0)-distance);
  const editable=['route','present','late','called','reserved'].includes(status) && ticket.mode==='nouba';
  const maxDelays = ticket.maxDelays ?? 1;
  const delayCount = ticket.delayCount ?? 0;
  const canDelay = ['route','present','called'].includes(status) && delayCount < maxDelays;
  const servicesLabel = ticket.services?.length
    ? ticket.services.map(item => item.name).join(' + ')
    : ticket.service;
  const followUrl = new URL(ticketHref(slug, token), location.origin).href;
  const act=(action:string, after?:()=>void)=>mutation.run(async()=>{
    await api(path,{action,expectedVersion:ticket.version});
    after?.();
    await load();
  });

  const terminalNote = status === 'done'
    ? t('Merci de votre visite, votre prestation est terminée.')
    : status === 'picked_up'
      ? t('Votre dépôt a bien été récupéré. Merci de votre confiance.')
      : status === 'cancelled'
        ? t('Ce ticket a été annulé. Vous pouvez reprendre un ticket quand vous le souhaitez.')
        : status === 'absent' || status === 'no_show'
          ? t('Votre tour est passé. Revenez sur la page du commerce pour reprendre une place.')
          : '';

  return <div className="field-stack field-brand field-ticket-page" data-accent={shop.accent} data-appearance={shop.appearance}>
    <section className="field-card field-ticket-hero field-stack" aria-live="polite">
      <Identity shop={shop} />
      {status==='called' && <div className="field-called-banner" role="alert">
        <strong>{t('C’est votre tour. Présentez-vous à {v1}', { v1: ticket.resource })}</strong>
        {ticket.calledAt && <span className="field-tabular">{t('Appelé à {v1}', { v1: clock(ticket.calledAt) })}</span>}
      </div>}
      <div className="field-row-between">
        <h2>{t('Ticket de {v1}', { v1: ticket.name })}</h2>
        <p className="field-status field-status-pill">{t(label(status,shop.template))}</p>
      </div>
      <LifecycleStepper mode={ticket.mode} status={status} />
      {ticket.mode==='nouba' && ticket.position && ticket.timing && status!=='called' && <div className="field-ticket-now">
        <div>
          <p className="field-position field-tabular">{t('Position {v1}', { v1: ticket.position })}</p>
          {aheadNote(ticket.timing) && <p className="field-muted field-tabular">{t('Avant vous : {v1}', { v1: aheadNote(ticket.timing) })}</p>}
        </div>
        <Timings timing={ticket.timing} wajed={false} ahead={false} />
      </div>}
      {ticket.mode==='wajed' && ticket.timing && <Timings timing={ticket.timing} wajed ahead={!started} started={started} />}
      {ticket.reservation && <p className="field-tabular"><strong>{slotTime(ticket.reservation.starts_at)} – {clock(ticket.reservation.ends_at)}</strong></p>}
      <p className="field-tabular">{servicesLabel}{ticket.totalMinutes ? ` (${ticket.totalMinutes} min)` : ''}, {ticket.resource}</p>
      {ticket.mode==='nouba' && maxDelays > 0 && delayCount > 0 && (
        <p className="field-muted field-tabular">{t('Retards signalés : {v1} / {v2}', { v1: delayCount, v2: maxDelays })}</p>
      )}
      {ticket.pickupCode && <div className="field-code-box">
        <span>{t('Code de retrait (à présenter au comptoir)')}</span>
        <strong className="field-code">{ticket.pickupCode}</strong>
        <CopyValue value={ticket.pickupCode} caption="Copier le code" label={t('Code de retrait')} />
      </div>}
      {status==='unclaimed' && <p className="field-muted">{t('Votre dépôt reste conservé par le commerce jusqu’au retrait validé.')}</p>}
      {ticket.pickupUntil && ['ready','unclaimed'].includes(status) && (
        <p className="field-tabular">{t('À récupérer avant le {v1}. Le commerce ouvre de {v2} à {v3}.', { v1: slotTime(ticket.pickupUntil), v2: shop.opens, v3: shop.closes })}</p>
      )}
      {ticket.mode==='nouba' && wait && ['route','late'].includes(status) && <div className="field-form field-leave-box">
        <label>{t('Temps de trajet')}<select value={distance} onChange={event=>setDistance(Number(event.target.value))}>
          {[10,20,30].map(value=><option key={value} value={value}>{t('{v1} min', { v1: value })}</option>)}
        </select></label>
        <strong role="status">{leave>0?t('Partez dans {v1} min', { v1: leave }):t('Partez maintenant')}</strong>
      </div>}
      {terminalNote && <p className="field-muted">{terminalNote}</p>}
      {!isTerminal && liveStatus === 'polling' && (
        <p className="field-muted field-meta-line">{t('Mise à jour automatique toutes les quelques secondes.')}</p>
      )}
    </section>

    {data.order && <OrderFollowCard order={data.order} path={path} onChange={load} />}
    <LoyaltyCard path={path}/>

    {(error || mutation.error) && <div role="alert" className="field-error field-row">
      <span>{error || mutation.error}</span>
      <button className="secondary" onClick={()=>void load()}>{t('Actualiser')}</button>
    </div>}

    {status==='reserved' && !confirmCancel && <SlotPicker slotsPath={publicPath} postPath={path+'/reschedule'} open={t('Changer de créneau')} submit={t('Déplacer ma réservation')} onDone={load}/>}

    {editable && !confirmCancel && <section className="field-action-grid" aria-label={t('Actions sur votre ticket')}>
      {status!=='present' && !(status==='called' && ticket.presence==='on_site') && (
        <button disabled={mutation.busy} onClick={()=>void act('check-in')}>{mutation.busy ? t('Envoi…') : t('Je suis là')}</button>
      )}
      {canDelay && (
        <button className="secondary" disabled={mutation.busy} onClick={()=>void act('delay')}>{t('Je retarde')}</button>
      )}
      <button className="secondary" disabled={mutation.busy} onClick={()=>{mutation.clearError();setConfirmCancel(true);}}>{t('J’annule')}</button>
    </section>}

    {editable && confirmCancel && <section className="field-card field-stack field-confirm-box" role="alertdialog" aria-label={t('Confirmer l’annulation')}>
      <strong>{t('Annuler ce ticket ?')}</strong>
      <p className="field-muted">{t('Votre place sera libérée immédiatement. Cette action est définitive.')}</p>
      <div className="field-row">
        <button className="field-cta-coral" disabled={mutation.busy} onClick={()=>void act('cancel',()=>setConfirmCancel(false))}>
          {mutation.busy ? t('Annulation…') : t('Confirmer l’annulation')}
        </button>
        <button className="secondary" disabled={mutation.busy} onClick={()=>setConfirmCancel(false)}>{t('Garder mon ticket')}</button>
      </div>
    </section>}

    <section className="field-card field-stack">
      <p className="field-muted">{t('Gardez cette page ouverte, ou copiez votre lien privé pour y revenir plus tard.')}</p>
      <div className="field-row field-ticket-links">
        <CopyValue value={followUrl} caption="Copier mon lien de suivi" label={t('Lien privé de suivi')} />
        <a className="field-button secondary" href={wa(shop.whatsapp)}>{t('Écrire sur WhatsApp')}</a>
        <a className="field-button secondary" href={href(slug)}>{t('Retour au commerce')}</a>
      </div>
    </section>
  </div>;
}
