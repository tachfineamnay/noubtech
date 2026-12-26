import { MessageCircle,Phone } from 'lucide-react';
import { Loyalty } from './Loyalty';
import { QribSettings } from './QribSettings';
import { Integrations } from './Integrations';
import { CodOrders } from './CodOrders';
import { SlotPicker } from '../SlotPicker';
import { CatalogAdmin } from './CatalogAdmin';
import { OwnershipBanner } from './Ownership';
import { t } from '../lang';
import { useEffect,useMemo,useState } from 'react';
import { label,originLabels,presenceLabels,statusLabels,wajedActions,type Status } from '../../../shared/templates';
import { api } from '../api';
import { useLive,useMutation } from '../live';
import { Identity } from '../public/Public';
import { Poster,ResourcesManager,ShopSettings,SmsBalance,Stats } from './Owner';
import { CopyValue } from '../public/ReviewClient';
import { OffersManager,OrdersManager,type OrdersResponse } from './VitrinePro';
import { Team } from './Team';
import { ReviewDashboard,ReviewRequestDialog,channelLabel } from './ReviewPro';
import { TicketForm } from '../TicketForm';
import { clock,plural,roleLabels,slotTime,ticketHref,time,wa,type Commercial,type ProSnapshot,type Receipt,type Resource,type Service } from '../types';

const openStatuses=['route','present','late','called','active','deposited','waiting','soon','ready','unclaimed','reserved'];

type LaneFilter = 'all'|'nouba'|'reserved'|'wajed'|'ready'|'delayed'|'closed';

type ReviewMini = {stats:{unread:number;clicks:number;observed:number;automatic:number;manual:number}};

function resourceCoversTicket(resource: Resource, ticket: Commercial): boolean {
  if (resource.available === false) return false;
  if (!resource.skills || resource.skills.length === 0) return true;
  const ids = ticket.service_ids?.length ? ticket.service_ids : [ticket.service_id];
  return ids.every(id => resource.skills!.includes(id));
}

function resourceSkillLabel(resource: Resource, services: Service[]): string {
  if (!resource.skills || !resource.skills.length) return 'Tous les services';
  const names = services.filter(s => resource.skills!.includes(s.id)).map(s => s.name);
  return names.length ? names.join(', ') : 'Tous les services';
}

function ticketServiceLabel(ticket: Commercial, services: Service[]): string {
  if (ticket.services?.length) return ticket.services.map(item => item.name).join(' + ');
  return services.find(service => service.id === ticket.service_id)?.name ?? '';
}

function ProSkeleton() {
  return <div className="field-stack" role="status" aria-busy="true" aria-label="Chargement du tableau de bord">
    <section className="field-card field-stack">
      <span className="field-skeleton field-skeleton-title" />
      <span className="field-skeleton field-skeleton-line" />
    </section>
    <section className="field-card field-stack">
      <span className="field-skeleton field-skeleton-block" />
    </section>
  </div>;
}

export function Pro({slug}:{slug:string}) {
  const path='/pro/'+slug;
  const {data,error,errorStatus,load}=useLive<ProSnapshot>(path,path+'/events');
  const {data:reviewMini}=useLive<ReviewMini>(
    data?.reviews.canAccess ? path+'/reviews' : null,
    data?.reviews.canAccess ? path+'/events' : undefined,
  );
  const {data:ordersMini}=useLive<OrdersResponse>(
    data ? path+'/orders' : null,
    data ? path+'/events' : undefined,
  );
  const mutation=useMutation();
  const [receipt,setReceipt]=useState<Receipt>();
  const [now,setNow]=useState(Date.now());
  const [search,setSearch]=useState('');
  const [laneFilter,setLaneFilter]=useState<LaneFilter>('all');
  const [confirmState,setConfirmState]=useState<{kind:'absent'|'call-route'|'renew'|'revoke'|'close'|'demo-reset';ticketId?:string;name?:string;version?:number}>();
  const [priorityForm,setPriorityForm]=useState<{id:string;reason:string}>();
  const [delayForm,setDelayForm]=useState<{id:string;reason:string}>();
  const [reassignForm,setReassignForm]=useState<{id:string;resourceId:string;reason:string}>();
  const [code,setCode]=useState<{id:string;value:string;override?:boolean;reason?:string}>();
  const [reviewRequest,setReviewRequest]=useState<{ticketId?:string}>();
  const [tab,setTab]=useState(new URLSearchParams(location.search).get('p')??'file');

  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),15_000);
    return ()=>clearInterval(timer);
  },[]);

  // Sur mobile la barre d'onglets défile : on garde l'onglet ouvert à l'écran.
  const loaded=Boolean(data);
  useEffect(()=>{
    document.querySelector('.field-pro-nav [aria-current]')?.scrollIntoView({inline:'center',block:'nearest'});
  },[tab,loaded]);

  const filteredSearch=search.trim().toLowerCase();

  const metrics=useMemo(()=>{
    if (!data) return null;
    const {tickets,shop,resources}=data;
    const activeAll=tickets.filter(t=>openStatuses.includes(t.status));
    const noubaQueue=activeAll.filter(t=>(t.mode??shop.mode)==='nouba' && t.status!=='reserved');
    const reserved=activeAll.filter(t=>t.status==='reserved');
    const wajedAll=activeAll.filter(t=>(t.mode??shop.mode)==='wajed');
    const wajedReady=wajedAll.filter(t=>t.status==='ready'||t.status==='unclaimed');
    const delayed=activeAll.filter(t=>t.status==='late'||(t.delay_count??0)>0);
    const lockedPickups=wajedAll.filter(t=>Boolean(t.pickup_locked_until&&Date.parse(t.pickup_locked_until)>now));
    const availableResources=resources.filter(r=>r.available!==false).length;
    return {activeAll,noubaQueue,reserved,wajedAll,wajedReady,delayed,lockedPickups,availableResources};
  },[data,now]);

  if (!data || !metrics) {
    if (error) {
      return <section className="field-card field-stack" role="alert">
        <h2>{errorStatus===404?'Commerce introuvable':errorStatus===403?'Accès refusé':'Connexion interrompue'}</h2>
        <p className="field-muted">{error}</p>
        <div className="field-row">
          {errorStatus!==404&&errorStatus!==403&&<button type="button" onClick={()=>void load()}>Réessayer</button>}
          <a className="field-button secondary" href="/pro">Mes commerces</a>
        </div>
      </section>;
    }
    return <ProSkeleton />;
  }

  const {shop,member,resources,services,tickets,settings,sms,journal,reviews}=data;
  const noubaOn = shop.nouba_enabled !== false && (shop.nouba_enabled || shop.mode === 'nouba');
  const wajedOn = shop.wajed_enabled !== false && (shop.wajed_enabled || shop.mode === 'wajed');
  const reviewsOnly = !noubaOn && !wajedOn;
  const isManager = member.role === 'owner' || member.role === 'manager';
  const canWrite = member.role !== 'viewer';
  const canPriority = Boolean(member.canPriority ?? member.permissions.priority);
  const canReassign = canWrite && member.role !== 'employee' && resources.length > 1;
  const canOverride = isManager;
  const maxDelays = settings?.max_delays ?? 5;
  const manualReviews = reviews.enabled && reviews.configured && canWrite && reviews.canAccess;
  const automaticReviews = reviews.enabled && reviews.configured && canWrite && reviews.automatic;
  const pickupLabel = shop.pattern === 'commande' ? 'Récupérée' : 'Récupéré';
  const unreadFeedback = reviewMini?.stats.unread ?? 0;
  const pendingOrders = ordersMini?.pendingCount ?? 0;

  const tabs: [string, string, number?][] = [
    ['file', 'Tableau de bord', metrics.activeAll.length || undefined],
    ['commandes', 'Commandes', pendingOrders || undefined],
    ['offres', 'Offres'],
    ...(shop.cod_enabled && ['owner','manager','secretary'].includes(member.role) ? [['livraisons', 'Livraisons'] as [string, string]] : []),
    ...(isManager ? [['ressources', 'Ressources', resources.length] as [string, string, number]] : []),
    ['affiche', 'Affiche QR'],
    ...(reviews.canAccess ? [['avis', 'Avis', unreadFeedback || undefined] as [string, string, number?]] : []),
    ...(['owner','manager','secretary'].includes(member.role) ? [['clients', 'Clients'] as [string, string]] : []),
    ...(settings ? [['réglages', 'Réglages'] as [string, string], ['stats', 'Statistiques'] as [string, string]] : []),
    ...(member.permissions.team ? [['équipe', 'Équipe'] as [string, string]] : []),
    ...(sms ? [['sms', 'SMS', sms.alerts.length || undefined] as [string, string, number?]] : []),
  ];
  const selected = tabs.some(([key]) => key === tab) ? tab : 'file';

  function openTab(key:string) {
    setTab(key);
    history.replaceState(null,'',path+'?p='+encodeURIComponent(key));
  }

  function action(input:object,after?:()=>void) {
    return mutation.run(async()=>{
      const result=await api<Receipt|undefined>(path+'/actions',input);
      if(result) setReceipt(result);
      after?.();
      await load();
    });
  }

  function toggleResourceAvailability(resource:Resource) {
    if (!isManager) return;
    void mutation.run(async()=>{
      await api(path+'/catalog',{
        kind:'resource',
        id:resource.id,
        name:resource.name,
        available:resource.available===false,
      });
      await load();
    });
  }

  function callCandidate(ticket:Commercial) {
    if (ticket.status==='route' && data.callPolicy==='confirm') {
      setConfirmState({kind:'call-route',ticketId:ticket.id,name:ticket.name,version:ticket.version});
      return;
    }
    void action({action:'call',id:ticket.id,expectedVersion:ticket.version});
  }

  function matchesFilter(ticket:Commercial):boolean {
    const mode=ticket.mode??shop.mode;
    const isOpen=openStatuses.includes(ticket.status);
    if (laneFilter==='closed' && isOpen) return false;
    if (laneFilter!=='closed' && laneFilter!=='all' && !isOpen) return false;
    if (laneFilter==='nouba' && (mode!=='nouba' || ticket.status==='reserved')) return false;
    if (laneFilter==='reserved' && ticket.status!=='reserved') return false;
    if (laneFilter==='wajed' && mode!=='wajed') return false;
    if (laneFilter==='ready' && !(ticket.status==='ready'||ticket.status==='unclaimed')) return false;
    if (laneFilter==='delayed' && !(ticket.status==='late'||(ticket.delay_count??0)>0)) return false;
    if (filteredSearch) {
      const hay=[
        ticket.name,
        ticket.phone??'',
        ticketServiceLabel(ticket,services),
        ...Object.values(ticket.detail),
        resources.find(r=>r.id===ticket.resource_id)?.name??'',
      ].join(' ').toLowerCase();
      if (!hay.includes(filteredSearch)) return false;
    }
    return true;
  }

  const priorityActions: {id:string;ticket:Commercial;kind:string;label:string;cta:string;run:()=>void}[] = [];
  if (canWrite && !reviewsOnly) {
    for (const ticket of metrics.activeAll) {
      const mode=ticket.mode??shop.mode;
      const rName=resources.find(r=>r.id===ticket.resource_id)?.name??'';
      if (mode==='nouba' && ticket.status==='called') {
        priorityActions.push({
          id:'start-'+ticket.id,ticket,kind:'Appelé, à démarrer',label:`${ticket.name}${rName?' · '+rName:''}`,cta:'Démarrer',
          run:()=>void action({action:'start',id:ticket.id,expectedVersion:ticket.version}),
        });
      } else if (ticket.status==='reserved' && member.permissions.reservations) {
        priorityActions.push({
          id:'checkin-'+ticket.id,ticket,kind:'Réservation',label:`${ticket.name}${ticket.slot_start?' · '+slotTime(ticket.slot_start):''}`,cta:'Valider l’arrivée',
          run:()=>void action({action:'check-in',id:ticket.id,expectedVersion:ticket.version}),
        });
      } else if (mode==='wajed' && (ticket.status==='ready'||ticket.status==='unclaimed')) {
        priorityActions.push({
          id:'pickup-'+ticket.id,ticket,kind:ticket.status==='unclaimed'?'Non récupéré':'Prêt au retrait',label:`${ticket.name}${rName?' · '+rName:''}`,cta:'Saisir le code',
          run:()=>setCode({id:ticket.id,value:'',override:false,reason:''}),
        });
      } else if (mode==='nouba' && ticket.status==='late') {
        priorityActions.push({
          id:'late-'+ticket.id,ticket,kind:'En retard',label:`${ticket.name}${rName?' · '+rName:''}`,cta:'Appeler',
          run:()=>callCandidate(ticket),
        });
      } else if (mode==='nouba' && ticket.status==='active') {
        priorityActions.push({
          id:'finish-'+ticket.id,ticket,kind:'En cours',label:`${ticket.name}${rName?' · '+rName:''}`,cta:automaticReviews?'Terminé + Avis':'Terminer',
          run:()=>void action({action:'finish',id:ticket.id,expectedVersion:ticket.version}),
        });
      }
      if (priorityActions.length >= 4) break;
    }
  }

  const alerts: {key:string;text:string;urgent?:boolean;cta?:string;onClick?:()=>void}[] = [];
  if (pendingOrders > 0) {
    alerts.push({key:'vitrine-pending',text:`${plural(pendingOrders,'commande')} à confirmer`,cta:'Traiter les commandes',onClick:()=>openTab('commandes')});
  }
  if (reviews.enabled && !reviews.configured) {
    alerts.push(settings
      ? {key:'google-missing',text:'Ajoutez votre lien Google pour recevoir des avis.',cta:'Configurer mon lien Google',onClick:()=>openTab('avis')}
      : {key:'google-missing',text:'Le responsable du commerce doit ajouter le lien Google.'});
  }
  if (sms?.alerts.length) {
    alerts.push({key:'sms-alerts',urgent:true,text:`${plural(sms.alerts.reduce((sum,item)=>sum+item.count,0),'alerte')} sur les crédits ou les envois SMS`,cta:'Consulter les crédits SMS',onClick:()=>openTab('sms')});
  }
  if (unreadFeedback > 0) {
    alerts.push({key:'reviews-unread',text:plural(unreadFeedback,'retour privé non lu','retours privés non lus'),cta:'Lire les retours',onClick:()=>openTab('avis')});
  }
  if (metrics.lockedPickups.length > 0) {
    alerts.push({key:'locked-pickups',urgent:true,text:`${plural(metrics.lockedPickups.length,'retrait verrouillé','retraits verrouillés')} après plusieurs codes erronés`,cta:'Voir les retraits',onClick:()=>setLaneFilter('ready')});
  }
  if (resources.length > 0 && metrics.availableResources === 0) {
    alerts.push({key:'all-paused',urgent:true,text:'Toutes les ressources sont en pause : aucun client ne peut entrer.',...(isManager?{cta:'Gérer les ressources',onClick:()=>openTab('ressources')}:{})});
  }

  const ticketRow=(ticket:Commercial)=>{
    const ticketMode=ticket.mode??shop.mode;
    const active=openStatuses.includes(ticket.status);
    const settingsActions=canWrite&&active;
    const locked=Boolean(ticket.pickup_locked_until&&Date.parse(ticket.pickup_locked_until)>now);
    const serviceNames = ticketServiceLabel(ticket,services);
    const eligibleTargets = canReassign && !['active','soon'].includes(ticket.status)
      ? resources.filter(item => item.id !== ticket.resource_id && resourceCoversTicket(item, ticket))
      : [];
    const canDelayRow = settingsActions && ticketMode==='nouba' && ['route','present','called'].includes(ticket.status) && (ticket.delay_count??0) < maxDelays;
    const canCallRow = settingsActions && ticketMode==='nouba' && ['present','late','route'].includes(ticket.status) && (ticket.status!=='route' || data.callPolicy==='confirm');
    const facts = [
      serviceNames+(ticket.total_minutes ? ` (${ticket.total_minutes} min)` : ''),
      ...Object.values(ticket.detail),
      ticket.slot_start && slotTime(ticket.slot_start),
      ticket.called_at && ticket.status==='called' && `appelé à ${clock(ticket.called_at)}`,
      ticket.presence && ticket.status==='called' && presenceLabels[ticket.presence].toLowerCase(),
      ticket.started_at && ['active','soon'].includes(ticket.status) && `depuis ${Math.max(0,Math.floor((now-Date.parse(ticket.started_at))/60_000))} min`,
      (ticket.origin==='whatsapp' || ticket.origin==='instagram') && 'via '+originLabels[ticket.origin],
      ticket.priority && ticket.priority_reason && `motif : ${ticket.priority_reason}`,
      locked && 'retrait verrouillé',
      !locked && (ticket.pickup_attempts??0)>0 && ticketMode==='wajed' && active && plural(ticket.pickup_attempts!,'code erroné','codes erronés'),
    ].filter(Boolean);
    return <article className="field-divider field-ticket field-stack" key={ticket.id}>
      <div className="field-row-between field-ticket-head">
        <div className="field-stack-tight">
          <div className="field-status-line">
            <strong>{ticket.name}</strong>
            <span className="field-badge">{label(ticket.status,shop.template)}</span>
            {ticket.priority && <span className="field-badge field-badge-accent">Priorité</span>}
            {ticketMode==='wajed' && noubaOn && <span className="field-meta-line field-muted">Dépôt Wajed</span>}
            {(ticket.delay_count??0) > 0 && <span className="field-badge field-tabular">Retardé ({ticket.delay_count}/{maxDelays})</span>}
          </div>
          <p className="field-muted field-meta-line field-tabular">
            {facts.join(' · ')}
          </p>
        </div>
        {ticket.phone && <div className="field-row field-ticket-contact">
          <a className="field-button secondary field-icon-btn" href={'tel:'+ticket.phone} aria-label="Appeler au téléphone" title="Appeler au téléphone"><Phone size={18} aria-hidden="true"/></a>
          <a className="field-button secondary field-icon-btn" href={wa(ticket.phone)} aria-label="Écrire sur WhatsApp" title="Écrire sur WhatsApp"><MessageCircle size={18} aria-hidden="true"/></a>
        </div>}
      </div>

      <div className="field-row">
        {canCallRow && <button disabled={mutation.busy} onClick={()=>callCandidate(ticket)}>Appeler</button>}
        {settingsActions && ticketMode==='nouba' && ticket.status==='called' &&
          <button disabled={mutation.busy} onClick={()=>void action({action:'start',id:ticket.id,expectedVersion:ticket.version})}>Démarrer</button>}
        {settingsActions && ticketMode==='nouba' && ticket.status==='active' &&
          <button disabled={mutation.busy} onClick={()=>void action({action:'finish',id:ticket.id,expectedVersion:ticket.version})}>{automaticReviews?'Terminé + Avis':'Terminer'}</button>}
        {settingsActions && ticket.status==='reserved' && member.permissions.reservations &&
          <button disabled={mutation.busy} onClick={()=>void action({action:'check-in',id:ticket.id,expectedVersion:ticket.version})}>Valider l’arrivée</button>}
        {settingsActions && ticket.status==='reserved' && member.permissions.reservations &&
          <SlotPicker slotsPath={path+'/tickets/'+ticket.id+'/slots'} postPath={path+'/tickets/'+ticket.id+'/reschedule'} open={t('Changer de créneau')} submit={t('Déplacer')} onDone={load}/>}
        {settingsActions && ticketMode==='wajed' && code?.id!==ticket.id && wajedActions[ticket.status]?.map(status=><button key={status} className={['waiting','soon','unclaimed'].includes(status)?'secondary':''} disabled={mutation.busy}
          onClick={()=>status==='picked_up'?setCode({id:ticket.id,value:'',override:false,reason:''}):void action({action:status,id:ticket.id,expectedVersion:ticket.version})}>
          {status==='picked_up'?pickupLabel+(automaticReviews?' + Avis':''):label(status,shop.template)}</button>)}
        {settingsActions && <details className="field-more"><summary>Plus d’actions</summary>
          <div className="field-row" onClick={event=>event.currentTarget.parentElement?.removeAttribute('open')}>
            {wajedOn && ticketMode==='nouba' && ['present','called','active','late'].includes(ticket.status) &&
              <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>void action({action:'deposit',id:ticket.id,expectedVersion:ticket.version})}>Passer en dépôt</button>}
            {canDelayRow && <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setDelayForm({id:ticket.id,reason:''})}>Signaler un retard</button>}
            {canPriority && !ticket.priority && ['route','present','late','called','deposited','waiting'].includes(ticket.status) &&
              <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setPriorityForm({id:ticket.id,reason:''})}>Rendre prioritaire</button>}
            {eligibleTargets.length > 0 &&
              <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setReassignForm({id:ticket.id,resourceId:eligibleTargets[0].id,reason:''})}>Réaffecter</button>}
            <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setConfirmState({kind:'renew',ticketId:ticket.id,name:ticket.name,version:ticket.version})}>Nouveau lien de suivi</button>
            <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setConfirmState({kind:'revoke',ticketId:ticket.id,name:ticket.name,version:ticket.version})}>Révoquer le lien</button>
            {ticketMode==='nouba' && ['present','route','late','called','reserved'].includes(ticket.status) &&
              <button type="button" className="secondary field-danger-btn" disabled={mutation.busy} onClick={()=>setConfirmState({kind:'absent',ticketId:ticket.id,name:ticket.name,version:ticket.version})}>Marquer absent</button>}
          </div>
        </details>}
        {!active && ticket.review && <span className="field-muted field-meta-line">Avis déjà demandé · {time(ticket.review.createdAt)} · {channelLabel(ticket.review.channel,ticket.review.copiedAt)}</span>}
        {!active && !ticket.review && manualReviews && ticket.reachable && ['done','picked_up','cancelled'].includes(ticket.status) &&
          <button className="secondary" onClick={()=>setReviewRequest({ticketId:ticket.id})}>Demander un avis</button>}
      </div>

      {priorityForm?.id===ticket.id && <form className="field-inline-form field-form" onSubmit={event=>{
        event.preventDefault();
        void action({action:'priority',id:ticket.id,reason:priorityForm.reason.trim(),expectedVersion:ticket.version},()=>setPriorityForm(undefined));
      }}>
        <label>Motif de la priorité (3 caractères minimum)<input required minLength={3} maxLength={200} value={priorityForm.reason} onChange={event=>setPriorityForm({...priorityForm,reason:event.target.value})}/></label>
        <div className="field-row">
          <button disabled={mutation.busy || priorityForm.reason.trim().length<3}>Appliquer la priorité</button>
          <button type="button" className="secondary" onClick={()=>setPriorityForm(undefined)}>Annuler</button>
        </div>
      </form>}

      {delayForm?.id===ticket.id && <form className="field-inline-form field-form" onSubmit={event=>{
        event.preventDefault();
        void action({action:'delay',id:ticket.id,reason:delayForm.reason.trim()||undefined,expectedVersion:ticket.version},()=>setDelayForm(undefined));
      }}>
        <label>Motif du retard (facultatif)<input maxLength={200} value={delayForm.reason} onChange={event=>setDelayForm({...delayForm,reason:event.target.value})}/></label>
        <div className="field-row">
          <button disabled={mutation.busy}>Signaler le retard</button>
          <button type="button" className="secondary" onClick={()=>setDelayForm(undefined)}>Annuler</button>
        </div>
      </form>}

      {reassignForm?.id===ticket.id && eligibleTargets.length > 0 && <form className="field-inline-form field-form" onSubmit={event=>{
        event.preventDefault();
        void action({action:'reassign',id:ticket.id,resourceId:reassignForm.resourceId,reason:reassignForm.reason.trim()||undefined,expectedVersion:ticket.version},()=>setReassignForm(undefined));
      }}>
        <label>Nouvelle ressource éligible<select required value={reassignForm.resourceId} onChange={event=>setReassignForm({...reassignForm,resourceId:event.target.value})}>
          {eligibleTargets.map(target=><option key={target.id} value={target.id}>{target.name} · {resourceSkillLabel(target,services)}</option>)}
        </select></label>
        <label>Motif (facultatif)<input maxLength={200} value={reassignForm.reason} onChange={event=>setReassignForm({...reassignForm,reason:event.target.value})}/></label>
        <div className="field-row">
          <button disabled={mutation.busy}>Confirmer l’affectation</button>
          <button type="button" className="secondary" onClick={()=>setReassignForm(undefined)}>Annuler</button>
        </div>
      </form>}

      {confirmState?.ticketId===ticket.id && confirmState.kind==='absent' && <div className="field-inline-form field-confirm-box field-stack-tight" role="alertdialog" aria-label="Confirmer l’absence">
        <strong>Marquer {ticket.name} absent ?</strong>
        <div className="field-row">
          <button type="button" className="field-cta-coral" disabled={mutation.busy} onClick={()=>void action({action:'absent',id:ticket.id,expectedVersion:ticket.version},()=>setConfirmState(undefined))}>Confirmer l’absence</button>
          <button type="button" className="secondary" onClick={()=>setConfirmState(undefined)}>Annuler</button>
        </div>
      </div>}

      {confirmState?.ticketId===ticket.id && confirmState.kind==='call-route' && <div className="field-inline-form field-stack-tight" role="alertdialog" aria-label="Confirmer l’appel">
        <strong>Appeler {ticket.name} qui est encore en route ?</strong>
        <div className="field-row">
          <button type="button" disabled={mutation.busy} onClick={()=>void action({action:'call',id:ticket.id,expectedVersion:ticket.version},()=>setConfirmState(undefined))}>Appeler quand même</button>
          <button type="button" className="secondary" onClick={()=>setConfirmState(undefined)}>Annuler</button>
        </div>
      </div>}

      {confirmState?.ticketId===ticket.id && (confirmState.kind==='renew'||confirmState.kind==='revoke') && <div className="field-inline-form field-confirm-box field-stack-tight" role="alertdialog" aria-label="Confirmer l’action sur le lien">
        <strong>{confirmState.kind==='renew'?'Remplacer le lien de suivi actuel du client ?':'Révoquer définitivement le lien de suivi du client ?'}</strong>
        <div className="field-row">
          <button type="button" className="field-cta-coral" disabled={mutation.busy} onClick={()=>void action({action:confirmState.kind,id:ticket.id,expectedVersion:ticket.version},()=>{
            if (confirmState.kind==='revoke') setReceipt(previous=>previous?.id===ticket.id?undefined:previous);
            setConfirmState(undefined);
          })}>{confirmState.kind==='renew'?'Générer un nouveau lien':'Confirmer la révocation'}</button>
          <button type="button" className="secondary" onClick={()=>setConfirmState(undefined)}>Annuler</button>
        </div>
      </div>}

      {code?.id===ticket.id && <form className="field-inline-form field-form" onSubmit={event=>{
        event.preventDefault();
        const payload = code.override
          ? {action:'picked_up',id:ticket.id,override:true,reason:code.reason??'',expectedVersion:ticket.version}
          : {action:'picked_up',id:ticket.id,code:code.value,expectedVersion:ticket.version};
        void action(payload,()=>setCode(undefined));
      }}>
        {!code.override
          ? <label>Code de retrait<input required pattern="[0-9]{6}" maxLength={6} inputMode="numeric" value={code.value} onChange={event=>setCode({...code,value:event.target.value})}/></label>
          : <label>Pourquoi remettre sans code ? (obligatoire)<input required minLength={5} maxLength={200} value={code.reason??''} onChange={event=>setCode({...code,reason:event.target.value})}/></label>}
        <div className="field-row">
          <button disabled={mutation.busy}>{automaticReviews?pickupLabel+' + Avis':code.override?'Remettre sans code':'Valider le retrait'}</button>
          {canOverride && <button type="button" className="secondary" onClick={()=>setCode({...code,override:!code.override})}>{code.override?'Utiliser le code':'Client sans code'}</button>}
          <button type="button" className="secondary" onClick={()=>setCode(undefined)}>Annuler</button>
        </div>
      </form>}
    </article>;
  };

  const receiptUrl = receipt ? new URL(ticketHref(slug,receipt.token),location.origin).href : '';
  const filterOptions: [LaneFilter, string, number?][] = [
    ['all','Tous',metrics.activeAll.length],
    ...(noubaOn?[['nouba','File Nouba',metrics.noubaQueue.length] as [LaneFilter,string,number]]:[]),
    ...(noubaOn&&member.permissions.reservations?[['reserved','Réservations',metrics.reserved.length] as [LaneFilter,string,number]]:[]),
    ...(wajedOn?[['wajed','Dépôts',metrics.wajedAll.length] as [LaneFilter,string,number],['ready','Retraits prêts',metrics.wajedReady.length] as [LaneFilter,string,number]]:[]),
    ...(noubaOn?[['delayed','Retards',metrics.delayed.length] as [LaneFilter,string,number]]:[]),
    ['closed','Clos'],
  ];

  const anyVisibleTickets = resources.some(resource => tickets.some(ticket => ticket.resource_id === resource.id && matchesFilter(ticket)));

  return <div className="field-pro-layout field-brand" data-accent={shop.accent} data-appearance={shop.appearance}>
    <aside className="field-card field-pro-sidebar no-print field-stack">
      <Identity shop={shop}/>
      <div className="field-row-between field-pro-links">
        <span className="field-muted field-meta-line">{roleLabels[member.role]}{member.role==='employee'&&resources.length===1&&`, ${resources[0].name}`}</span>
        <a href={'/'+slug}>Voir la page client</a>
      </div>
      <nav className="field-tabs field-pro-nav" aria-label="Sections du commerce">
        {tabs.map(([key,title,count])=><button key={key} type="button"
          className={selected===key?'':'secondary'}
          aria-current={selected===key?'page':undefined}
          onClick={()=>openTab(key)}>
          <span>{title}</span>
          {typeof count==='number'&&count>0&&<span className="field-nav-count field-tabular">{count}</span>}
        </button>)}
      </nav>
    </aside>

    <div className="field-pro-content field-stack">
      {data.ownershipOffered&&<OwnershipBanner slug={slug} refresh={load}/>}
      {(error||mutation.error)&&<div role="alert" className="field-error no-print field-row-between">
        <span>{error||mutation.error}</span>
        <div className="field-row">
          <button type="button" className="secondary" onClick={()=>{mutation.clearError();void load();}}>Actualiser</button>
        </div>
      </div>}

      {selected==='affiche'&&<Poster data={data}/>}
      {selected==='offres'&&<OffersManager data={data} refresh={load}/>}
      {selected==='commandes'&&<OrdersManager data={data} refresh={load} onRequestReview={ticketId=>setReviewRequest({ticketId})}/>}
      {selected==='ressources'&&isManager&&<><ResourcesManager data={data} refresh={load}/><CatalogAdmin slug={slug} refresh={load}/></>}
      {selected==='avis'&&<ReviewDashboard snapshot={data} refresh={load} onNew={()=>setReviewRequest({})}/>}
      {selected==='clients'&&<Loyalty slug={slug} canSet={Boolean(settings)}/>}
      {selected==='livraisons'&&<CodOrders slug={slug}/>}
      {selected==='réglages'&&<><ShopSettings data={data} refresh={load}/>{settings&&<QribSettings slug={slug} settings={settings} refresh={load}/>}{shop.cod_enabled&&<Integrations slug={slug}/>}</>}
      {selected==='stats'&&<Stats slug={slug}/>}
      {selected==='équipe'&&<Team data={data}/>}
      {selected==='sms'&&sms&&<SmsBalance data={sms}/>}
      {reviewRequest&&manualReviews&&<ReviewRequestDialog snapshot={data} ticketId={reviewRequest.ticketId} onClose={()=>setReviewRequest(undefined)} refresh={load}/>}

      {selected==='file'&&<>
        <section className="field-card field-row-between">
          <div className="field-stack-tight">
            <strong className={shop.closed||shop.paused?'field-status-warn':'field-status'}>
              {shop.closed?'Commerce fermé':shop.paused?'Entrées en pause':`Ouvert de ${shop.opens} à ${shop.closes}`}
            </strong>
            <span className="field-muted field-meta-line field-tabular">
              {(shop.closed||shop.paused)&&`Horaires ${shop.opens} – ${shop.closes}, `}{metrics.availableResources} / {resources.length} {resources.length>1?'ressources disponibles':'ressource disponible'}
            </span>
          </div>
          <div className="field-row">
            {canWrite&&member.permissions.pause&&<>
              <button type="button" className="secondary" disabled={mutation.busy}
                onClick={()=>void mutation.run(async()=>{await api(path+'/state',{paused:!shop.paused,closed:shop.closed});await load();})}>
                {shop.paused?'Reprendre':'Mettre en pause'}
              </button>
              {shop.closed
                ? <button type="button" disabled={mutation.busy}
                    onClick={()=>void mutation.run(async()=>{await api(path+'/state',{paused:shop.paused,closed:false});await load();})}>Rouvrir</button>
                : <button type="button" className="secondary" disabled={mutation.busy}
                    onClick={()=>setConfirmState({kind:'close'})}>Fermer</button>}
            </>}
            {data.demoReset&&<button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setConfirmState({kind:'demo-reset'})}>Réinitialiser la démo</button>}
          </div>
        </section>

        {confirmState?.kind==='close'&&<section className="field-card field-confirm-box field-stack-tight" role="alertdialog" aria-label="Confirmer la fermeture">
          <strong>Fermer les entrées ?</strong>
          <p className="field-muted">Aucun client ne pourra prendre un ticket, réserver ou déposer jusqu’à la réouverture.</p>
          <div className="field-row">
            <button type="button" className="field-cta-coral" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{
              await api(path+'/state',{paused:shop.paused,closed:true});
              setConfirmState(undefined);
              await load();
            })}>Confirmer la fermeture</button>
            <button type="button" className="secondary" onClick={()=>setConfirmState(undefined)}>Annuler</button>
          </div>
        </section>}

        {confirmState?.kind==='demo-reset'&&<section className="field-card field-confirm-box field-stack-tight" role="alertdialog" aria-label="Confirmer la réinitialisation">
          <strong>Réinitialiser les tickets du commerce de démonstration ?</strong>
          <div className="field-row">
            <button type="button" className="field-cta-coral" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{
              await api(path+'/demo-reset',{});
              setReceipt(undefined);
              setConfirmState(undefined);
              await load();
            })}>Confirmer la réinitialisation</button>
            <button type="button" className="secondary" onClick={()=>setConfirmState(undefined)}>Annuler</button>
          </div>
        </section>}

        {!!alerts.length&&<section className="field-card field-alert-strip field-stack-tight" aria-label="Alertes à traiter">
          {alerts.map(alert=><div className="field-row-between field-divider" key={alert.key}>
            <p className={'field-alert-text'+(alert.urgent?' is-danger':'')} role="status">{alert.text}</p>
            {alert.cta&&alert.onClick&&<button type="button" className="secondary" onClick={alert.onClick}>{alert.cta}</button>}
          </div>)}
        </section>}

        {!!priorityActions.length&&<section className="field-card field-stack" aria-label="Actions prioritaires">
          <h2>Actions prioritaires</h2>
          <div className="field-stack-tight">
            {priorityActions.map(item=><div className="field-divider field-row-between" key={item.id}>
              <div className="field-stack-tight">
                <strong>{item.label}</strong>
                <span className="field-muted field-meta-line">{item.kind}</span>
              </div>
              <button type="button" disabled={mutation.busy} onClick={item.run}>{item.cta}</button>
            </div>)}
          </div>
        </section>}

        {receipt&&<section className="field-card field-stack">
          <div className="field-row-between">
            <h2>Lien de suivi à transmettre</h2>
            <button type="button" className="secondary" onClick={()=>setReceipt(undefined)}>Masquer</button>
          </div>
          <CopyValue value={receiptUrl} caption="Copier le lien" label="Lien privé"/>
          <div className="field-row">
            <a className="field-button" href={ticketHref(slug,receipt.token)}>Ouvrir le ticket</a>
            {tickets.find(t=>t.id===receipt.id)?.phone&&<a className="field-button secondary" href={wa(tickets.find(t=>t.id===receipt.id)!.phone!,receiptUrl)}>Partager sur WhatsApp</a>}
          </div>
        </section>}

        {reviewsOnly && <section className="field-card field-stack">
          <h2>Mode Avis Daba seul</h2>
          <p className="field-muted">Les modules Nouba et Wajed sont désactivés pour ce commerce. Gérez vos demandes d’avis depuis l’onglet Avis ou réactivez un module dans Réglages.</p>
          <div className="field-row">
            {reviews.canAccess && <button type="button" onClick={()=>openTab('avis')}>Ouvrir Avis Daba</button>}
            {settings && <button type="button" className="secondary" onClick={()=>openTab('réglages')}>Activer un module</button>}
          </div>
        </section>}

        {!reviewsOnly && canWrite && <details className="field-card"><summary>{noubaOn && wajedOn ? 'Ajouter un client ou un dépôt' : noubaOn ? 'Ajouter un client' : 'Enregistrer un dépôt'}</summary>
          <TicketForm shop={shop} services={services} resources={resources} path={path+'/tickets'} onReceipt={value=>{setReceipt(value);void load();}}/>
        </details>}

        {!reviewsOnly && <section className="field-card field-toolbar field-stack-tight" aria-label="Filtrer les tickets">
          <div className="field-toolbar-row">
            <input type="search" aria-label="Rechercher un client, une plaque ou un service" placeholder="Nom, téléphone, plaque…"
              value={search} onChange={event=>setSearch(event.target.value)} />
            {(search||laneFilter!=='all')&&<button type="button" className="secondary" onClick={()=>{setSearch('');setLaneFilter('all');}}>Effacer</button>}
          </div>
          <div className="field-tabs" role="group" aria-label="Filtrer par statut">
            {filterOptions.map(([key,title,count])=><button key={key} type="button"
              className={laneFilter===key?'':'secondary'}
              aria-pressed={laneFilter===key}
              onClick={()=>setLaneFilter(key)}><span>{title}</span>{!!count&&<span className="field-nav-count field-tabular">{count}</span>}</button>)}
          </div>
        </section>}

        {!reviewsOnly && (laneFilter!=='all'||filteredSearch) && !anyVisibleTickets && <section className="field-card field-stack">
          <p className="field-muted">Aucun ticket ne correspond à ce filtre.</p>
          <div><button type="button" className="secondary" onClick={()=>{setSearch('');setLaneFilter('all');}}>Afficher tous les tickets</button></div>
        </section>}

        {!reviewsOnly && <div id="field-lanes" className="field-grid">{resources.map(resource=>{
          const rows=tickets.filter(ticket=>ticket.resource_id===resource.id && matchesFilter(ticket));
          const allResourceRows=tickets.filter(ticket=>ticket.resource_id===resource.id);
          const noubaWaiting=allResourceRows.filter(ticket=>(ticket.mode??shop.mode)==='nouba'&&openStatuses.includes(ticket.status)&&ticket.status!=='reserved');
          const busyNouba=noubaWaiting.some(ticket=>ticket.status==='active'||ticket.status==='called');
          const nextCallable=noubaWaiting.find(ticket=>ticket.status==='present'||(data.callPolicy==='confirm'&&ticket.status==='route')||ticket.status==='late');

          const visibleNouba=rows.filter(ticket=>(ticket.mode??shop.mode)==='nouba'&&openStatuses.includes(ticket.status)&&ticket.status!=='reserved');
          const visibleWajed=rows.filter(ticket=>(ticket.mode??shop.mode)==='wajed'&&openStatuses.includes(ticket.status));
          const visibleReservations=rows.filter(ticket=>ticket.status==='reserved');
          const visibleComplete=rows.filter(ticket=>!openStatuses.includes(ticket.status));

          const showEmpty=!visibleNouba.length && !visibleWajed.length && !visibleReservations.length && !visibleComplete.length && laneFilter==='all' && !filteredSearch;
          if (!showEmpty && !visibleNouba.length && !visibleWajed.length && !visibleReservations.length && !visibleComplete.length && (laneFilter!=='all'||filteredSearch)) {
            return null;
          }

          const rank=(item:Commercial)=>item.status==='active'?0:item.status==='called'?1:2;
          return <section className="field-card field-stack" key={resource.id}>
            <div className="field-row-between">
              <div className="field-stack-tight">
                <h2>{resource.name}{resource.available===false&&' (en pause)'}</h2>
                {!!resource.skills?.length && <p className="field-muted field-meta-line">{resourceSkillLabel(resource,services)}</p>}
              </div>
              <div className="field-row">
                {noubaOn && canWrite && !busyNouba &&
                  <button disabled={mutation.busy||!nextCallable} onClick={()=>nextCallable&&callCandidate(nextCallable)}>Appeler le suivant</button>}
                {isManager&&<button type="button" className="secondary" disabled={mutation.busy} onClick={()=>toggleResourceAvailability(resource)}>
                  {resource.available===false?'Reprendre':'Pause'}
                </button>}
              </div>
            </div>
            {showEmpty && <p className="field-muted">{noubaOn?'La file est vide.':'Aucun dépôt actif.'}</p>}
            {!!visibleNouba.length && <div className="field-stack">
              {wajedOn && <h3>File Nouba · {visibleNouba.length}</h3>}
              {[...visibleNouba].sort((a,b)=>rank(a)-rank(b)).map(ticketRow)}
            </div>}
            {!!visibleWajed.length && <div className="field-stack">
              {noubaOn && <h3>Dépôts Wajed · {visibleWajed.length}</h3>}
              {['active','soon','deposited','waiting','ready','unclaimed'].map(status=>{
                const group = visibleWajed.filter(item=>item.status===status);
                return group.length>0 && <div key={status}><h3>{label(group[0].status,shop.template)} · {group.length}</h3>{group.map(ticketRow)}</div>;
              })}
            </div>}
            {member.permissions.reservations && noubaOn && !!visibleReservations.length && <div><h3>Réservations · {visibleReservations.length}</h3>{visibleReservations.map(ticketRow)}</div>}
            {!!visibleComplete.length && (laneFilter==='closed'
              ? <div className="field-stack"><h3>Tickets clos · {visibleComplete.length}</h3>{visibleComplete.map(ticketRow)}</div>
              : <details><summary>Tickets clos ({visibleComplete.length})</summary>{visibleComplete.map(ticketRow)}</details>)}
          </section>;
        })}</div>}

        <details className="field-card"><summary>Journal d’actions ({journal.length})</summary>
          {!journal.length && <p className="field-muted">Aucune action enregistrée.</p>}
          {journal.map((entry,index)=><p className="field-divider field-tabular field-meta-line" key={index}>{time(entry.created_at)} · {entry.phone??(entry.actor_id===member.id?'Vous':entry.actor_id?'Membre '+entry.actor_id.slice(0,8):'Client ou système')} · {statusLabels[entry.action as Status] ?? entry.action}{entry.ticket_id?' · ticket '+entry.ticket_id.slice(0,8):''}</p>)}
        </details>
      </>}
    </div>
  </div>;
}
