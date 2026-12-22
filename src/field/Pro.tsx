import { useEffect,useState } from 'react';
import { label,presenceLabels,wajedActions } from '../../shared/templates';
import { api } from './api';
import { useLive,useMutation } from './live';
import { Identity } from './Public';
import { Poster,ShopSettings,SmsBalance,Stats } from './Owner';
import { Team } from './Team';
import { ReviewDashboard,ReviewRequestDialog,channelLabel } from './ReviewPro';
import { TicketForm } from './TicketForm';
import { roleLabels,ticketHref,time,wa,type Commercial,type ProSnapshot,type Receipt } from './types';

const openStatuses=['route','present','late','active','deposited','waiting','soon','ready','unclaimed','reserved'];
export function Pro({slug}:{slug:string}) {
  const path='/pro/'+slug;
  const {data,error,load}=useLive<ProSnapshot>(path,path+'/events');
  const mutation=useMutation();
  const [receipt,setReceipt]=useState<Receipt>();
  const [now,setNow]=useState(Date.now());
  const [absentConfirmation,setAbsentConfirmation]=useState('');
  const [code,setCode]=useState<{id:string;value:string;override?:boolean;reason?:string}>();
  const [reviewRequest,setReviewRequest]=useState<{ticketId?:string}>();
  const [tab,setTab]=useState(new URLSearchParams(location.search).get('p')??'file');
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),15_000);
    return ()=>clearInterval(timer);
  },[]);
  if (!data) return <p role={error?'alert':'status'}>{error||'Chargement du tableau de bord…'}</p>;
  const {shop,member,resources,services,tickets,settings,sms,journal,reviews}=data;
  const canWrite=member.role!=='viewer';
  const manualReviews=reviews.enabled&&reviews.configured&&canWrite&&reviews.canAccess;
  const automaticReviews=reviews.enabled&&reviews.configured&&canWrite&&reviews.automatic;
  const pickupLabel=shop.pattern==='commande'?'Récupérée':'Récupéré';
  const tabs=[['file','Tableau de bord'],['affiche','Affiche QR'],...(reviews.canAccess?[['avis','Avis']]:[]),...(settings?[['réglages','Réglages'],['stats','Statistiques']]:[]),...(member.permissions.team?[['équipe','Équipe']]:[]),...(sms?[['sms','SMS']]:[])];
  const selected=tabs.some(([key])=>key===tab)?tab:'file';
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
  function advance(resourceId:string) {
    const resourceTickets=tickets.filter(ticket=>ticket.resource_id===resourceId);
    const active=resourceTickets.find(ticket=>ticket.status==='active');
    const candidate=resourceTickets.find(ticket=>ticket.status==='present'||data.callPolicy==='confirm'&&ticket.status==='route');
    const requiresConfirm=data.callPolicy==='confirm'&&candidate?.status==='route';
    if (requiresConfirm&&!confirm(`Appeler ${candidate.name} qui est encore en route ?`)) return;
    void action({action:'next',resourceId,activeId:active?.id??null,candidateId:candidate?.id??null,confirm:!!requiresConfirm});
  }
  const canOverride=['owner','manager'].includes(member.role);
  const ticketRow=(ticket:Commercial)=>{
    const ticketMode=ticket.mode??shop.mode;
    const active=openStatuses.includes(ticket.status);
    const settingsActions=canWrite&&active;
    const locked=Boolean(ticket.pickup_locked_until&&Date.parse(ticket.pickup_locked_until)>now);
    return <article className="field-divider field-stack" key={ticket.id}>
      <div><strong>{ticket.name}</strong> · <span className="field-status">{label(ticket.status,shop.template)}</span>{ticket.presence&&ticket.presence!=='unknown'&&` · ${presenceLabels[ticket.presence]}`}{ticket.priority&&' · Priorité'}{shop.mode==='nouba'&&ticketMode==='wajed'&&' · Dépôt Wajed'}</div>
      <p>{services.find(service=>service.id===ticket.service_id)?.name}
        {Object.entries(ticket.detail).map(([key,value])=><span key={key}> · {value}</span>)}
        {ticket.started_at&&['active','soon'].includes(ticket.status)&&` · depuis ${Math.max(0,Math.floor((now-Date.parse(ticket.started_at))/60_000))} min`}
        {ticket.slot_start&&' · créneau '+time(ticket.slot_start)}
        {locked&&' · retrait verrouillé'}
        {!locked&&(ticket.pickup_attempts??0)>0&&ticketMode==='wajed'&&active&&` · ${ticket.pickup_attempts} essai(s) échoué(s)`}
      </p>
      <div className="field-row">
        {ticket.phone&&<><a className="field-button secondary" href={'tel:'+ticket.phone}>Appeler</a><a className="field-button secondary" href={wa(ticket.phone)}>WhatsApp</a></>}
        {settingsActions&&ticketMode==='nouba'&&['present','route','late','reserved'].includes(ticket.status)&&
          <button className="secondary" disabled={mutation.busy} onClick={()=>setAbsentConfirmation(ticket.id)}>Absent</button>}
        {settingsActions&&ticketMode==='nouba'&&['present','active','late'].includes(ticket.status)&&
          <button className="secondary" disabled={mutation.busy} onClick={()=>void action({action:'deposit',id:ticket.id,expectedVersion:ticket.version})}>Déposer (Wajed)</button>}
        {settingsActions&&ticket.status==='reserved'&&member.permissions.reservations&&
          <button disabled={mutation.busy} onClick={()=>void action({action:'check-in',id:ticket.id,expectedVersion:ticket.version})}>Valider l’arrivée</button>}
        {settingsActions&&member.permissions.priority&&!ticket.priority&&['present','route','late','deposited','waiting'].includes(ticket.status)&&
          <button className="secondary" disabled={mutation.busy} onClick={()=>void action({action:'priority',id:ticket.id,expectedVersion:ticket.version})}>Priorité</button>}
        {settingsActions&&ticketMode==='wajed'&&code?.id!==ticket.id&&wajedActions[ticket.status]?.map(status=><button key={status} disabled={mutation.busy}
          onClick={()=>status==='picked_up'?setCode({id:ticket.id,value:'',override:false,reason:''}):void action({action:status,id:ticket.id,expectedVersion:ticket.version})}>
          {status==='picked_up'?pickupLabel+(automaticReviews?' + Avis':''):label(status,shop.template)}</button>)}
        {!active&&ticket.review&&<span>Avis déjà demandé · {time(ticket.review.createdAt)} · {channelLabel(ticket.review.channel,ticket.review.copiedAt)}</span>}
        {!active&&!ticket.review&&manualReviews&&ticket.reachable&&['done','picked_up','cancelled'].includes(ticket.status)&&
          <button className="secondary" onClick={()=>setReviewRequest({ticketId:ticket.id})}>Demander un avis</button>}
      </div>
      {settingsActions&&<details><summary>Lien de suivi</summary><div className="field-row">
        <button className="secondary" disabled={mutation.busy} onClick={()=>{if(confirm('Remplacer le lien actuel du client ?'))void action({action:'renew',id:ticket.id,expectedVersion:ticket.version});}}>Générer un nouveau lien</button>
        <button className="secondary" disabled={mutation.busy} onClick={()=>{if(confirm('Révoquer le lien du client ?'))void action({action:'revoke',id:ticket.id,expectedVersion:ticket.version},()=>setReceipt(previous=>previous?.id===ticket.id?undefined:previous));}}>Révoquer</button>
      </div></details>}
      {absentConfirmation===ticket.id&&<div className="field-row">
        <strong>Marquer {ticket.name} absent ?</strong>
        <button disabled={mutation.busy} onClick={()=>void action({action:'absent',id:ticket.id,expectedVersion:ticket.version},()=>setAbsentConfirmation(''))}>Confirmer l’absence</button>
        <button className="secondary" onClick={()=>setAbsentConfirmation('')}>Annuler</button>
      </div>}
      {code?.id===ticket.id&&<form className="field-form" onSubmit={event=>{
        event.preventDefault();
        const payload = code.override
          ? {action:'picked_up',id:ticket.id,override:true,reason:code.reason??'',expectedVersion:ticket.version}
          : {action:'picked_up',id:ticket.id,code:code.value,expectedVersion:ticket.version};
        void action(payload,()=>setCode(undefined));
      }}>
        {!code.override
          ? <label>Code de retrait<input required pattern="[0-9]{6}" maxLength={6} inputMode="numeric" value={code.value} onChange={event=>setCode({...code,value:event.target.value})}/></label>
          : <label>Motif de dérogation (obligatoire)<input required minLength={5} maxLength={200} value={code.reason??''} onChange={event=>setCode({...code,reason:event.target.value})}/></label>}
        <div className="field-row">
          <button disabled={mutation.busy}>{automaticReviews?pickupLabel+' + Avis':code.override?'Valider par dérogation':'Valider le retrait'}</button>
          {canOverride&&<button type="button" className="secondary" onClick={()=>setCode({...code,override:!code.override})}>{code.override?'Utiliser le code':'Dérogation motivée'}</button>}
          <button type="button" className="secondary" onClick={()=>setCode(undefined)}>Annuler</button>
        </div>
      </form>}
    </article>;
  };
  return <div className="field-stack field-brand" data-accent={shop.accent} data-appearance={shop.appearance}>
    <header className="field-card no-print field-stack">
      <Identity shop={shop}/>
      <div className="field-row"><strong>{roleLabels[member.role]}</strong><a href={'/'+slug}>Page client</a><a href="/pro">Mes commerces</a></div>
      <nav className="field-tabs" aria-label="Sections du commerce">{tabs.map(([key,title])=><button key={key} className={selected===key?'':'secondary'} aria-current={selected===key?'page':undefined}
        onClick={()=>openTab(key)}>{title}</button>)}</nav>
    </header>
    {(error||mutation.error)&&<p role="alert" className="field-error no-print">{error||mutation.error} <button className="secondary" onClick={()=>void load()}>Actualiser</button></p>}
    {selected==='affiche'&&<Poster data={data}/>}
    {selected==='avis'&&<ReviewDashboard snapshot={data} refresh={load} onNew={()=>setReviewRequest({})}/>}
    {selected==='réglages'&&<ShopSettings data={data} refresh={load}/>}
    {selected==='stats'&&<Stats slug={slug}/>}
    {selected==='équipe'&&<Team data={data}/>}
    {selected==='sms'&&sms&&<SmsBalance data={sms}/>}
    {reviewRequest&&manualReviews&&<ReviewRequestDialog snapshot={data} ticketId={reviewRequest.ticketId} onClose={()=>setReviewRequest(undefined)} refresh={load}/>}
    {selected==='file'&&<>
      {reviews.enabled&&!reviews.configured&&(settings?
        <div className="field-card field-row"><p>Lien Google manquant pour Avis Daba.</p><button className="secondary" onClick={()=>openTab('avis')}>Configurer mon lien Google</button></div>:
        <p className="field-error" role="status">Lien Google à configurer par le responsable du commerce.</p>)}
      <section className="field-card field-row">
        <strong className="field-status">{shop.closed?'Commerce fermé':shop.paused?'Entrées en pause':'Entrées autorisées pendant les horaires'}</strong>
        {canWrite&&member.permissions.pause&&['pause','close'].map(key=><button key={key} className="secondary" disabled={mutation.busy}
          onClick={()=>void mutation.run(async()=>{await api(path+'/state',{paused:key==='pause'?!shop.paused:shop.paused,closed:key==='close'?!shop.closed:shop.closed});await load();})}>
          {key==='pause'?(shop.paused?'Reprendre':'Mettre en pause'):(shop.closed?'Rouvrir':'Fermer les entrées')}</button>)}
        {data.demoReset&&<button className="secondary" disabled={mutation.busy} onClick={()=>{if(confirm('Réinitialiser les tickets du commerce de démonstration ?'))void mutation.run(async()=>{await api(path+'/demo-reset',{});setReceipt(undefined);await load();});}}>Réinitialiser la démo</button>}
      </section>
      {!!sms?.alerts.length&&<p className="field-error" role="status">Des alertes SMS nécessitent votre attention. <button className="secondary" onClick={()=>setTab('sms')}>Consulter les crédits SMS</button></p>}
      {receipt&&<section className="field-card field-stack">
        <h2>Lien de suivi à transmettre</h2>
        <label>Lien privé<input readOnly value={new URL(ticketHref(slug,receipt.token),location.origin).href} onFocus={event=>event.currentTarget.select()}/></label>
        <div className="field-row">
          <a className="field-button" href={ticketHref(slug,receipt.token)}>Ouvrir le ticket</a>
          {tickets.find(t=>t.id===receipt.id)?.phone&&<a className="field-button secondary" href={wa(tickets.find(t=>t.id===receipt.id)!.phone!,new URL(ticketHref(slug,receipt.token),location.origin).href)}>Partager sur WhatsApp</a>}
          <button className="secondary" onClick={()=>setReceipt(undefined)}>Masquer</button>
        </div>
      </section>}
      {canWrite&&<details className="field-card"><summary>{shop.mode==='nouba'?'Ajout manuel':'Enregistrer un dépôt'}</summary>
        <TicketForm shop={shop} services={services} resources={resources} path={path+'/tickets'} onReceipt={value=>{setReceipt(value);void load();}}/>
      </details>}
      <div className="field-grid">{resources.map(resource=>{
        const rows=tickets.filter(ticket=>ticket.resource_id===resource.id);
        const waiting=rows.filter(ticket=>openStatuses.includes(ticket.status)&&ticket.status!=='reserved');
        const reservations=rows.filter(ticket=>ticket.status==='reserved');
        const complete=rows.filter(ticket=>!openStatuses.includes(ticket.status));
        const current=automaticReviews&&waiting.find(ticket=>ticket.status==='active');
        return <section className="field-card field-stack" key={resource.id}>
          <div className="field-row"><h2>{resource.name}{resource.available===false&&' · En pause'}</h2>{shop.mode==='nouba'&&canWrite&&(current?
            <button disabled={mutation.busy} onClick={()=>void action({action:'finish',id:current.id,expectedVersion:current.version})}>Terminé + Avis</button>:
            <button disabled={mutation.busy||!waiting.some(item=>(['active','present'].includes(item.status)||data.callPolicy==='confirm'&&item.status==='route'))} onClick={()=>advance(resource.id)}>Suivant</button>)}</div>
          {!waiting.length&&<p>{shop.mode==='nouba'?'La file est vide.':'Aucun dépôt actif.'}</p>}
          {shop.mode==='wajed'?['active','soon','deposited','waiting','ready','unclaimed'].map(status=>{
            const group = waiting.filter(item=>item.status===status);
            return group.length>0&&<div key={status}><h3>{label(group[0].status,shop.template)} · {group.length}</h3>{group.map(ticketRow)}</div>;
          }):[...waiting].sort((a,b)=>Number(b.status==='active')-Number(a.status==='active')).map(ticketRow)}
          {member.permissions.reservations&&shop.mode==='nouba'&&<div><h3>Réservations · {reservations.length}</h3>{reservations.map(ticketRow)}</div>}
          {!!complete.length&&<details><summary>Tickets clos</summary>{complete.map(ticketRow)}</details>}
        </section>;
      })}</div>
      <details className="field-card"><summary>Journal d’actions</summary>
        {journal.map((entry,index)=><p className="field-divider" key={index}>{time(entry.created_at)} · {entry.phone??(entry.actor_id===member.id?'Vous':entry.actor_id?'Membre '+entry.actor_id.slice(0,8):'Client ou système')} · {entry.action}{entry.ticket_id?' · ticket '+entry.ticket_id.slice(0,8):''}</p>)}
      </details>
    </>}
  </div>;
}
