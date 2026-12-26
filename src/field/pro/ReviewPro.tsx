import { t } from '../lang';
import { useEffect,useRef,useState,type FormEvent } from 'react';
import { api } from '../api';
import { useLive,useMutation } from '../live';
import { CopyValue } from '../public/ReviewClient';
import { time,type ProSnapshot } from '../types';

export const reviewChannel={screen:t('écran automatique'),whatsapp:'WhatsApp',sms:'SMS',qr:'QR',link:t('lien à copier')};
export function channelLabel(channel:Channel,copiedAt:string|null) {
  return channel==='link'&&copiedAt?t('lien copié'):reviewChannel[channel];
}
type Channel=keyof typeof reviewChannel;
type Delivery={id:string;link:string;whatsapp?:string;qr?:string};
type ReviewSettings={enabled:boolean;configured:boolean;automatic:boolean;google:string;url:string|null;reminderMinutes:number;
  reminderSms:boolean;startRating:number|null;startCount:number|null};
type ReviewSummary={
  stats:{automatic:number;manual:number;displayed:number;whatsappOpened:number;sentConfirmed:number;clicks:number;observed:number;unread:number};
  settings:ReviewSettings;canSms:boolean;
  requests:{id:string;ticket_id:string|null;source:'automatic'|'manual';channel:Channel;state:string;created_at:string;
    displayed_at:string|null;whatsapp_opened_at:string|null;clicked_at:string|null;observed_at:string|null;copied_at:string|null;sms_state?:string}[];
  feedback:{id:string;message:string;created_at:string;read_at:string|null}[];
};
const smsState:Record<string,string>={pending:t('SMS en attente d’envoi.'),sending:t('Transmission du SMS au fournisseur.'),
  sent:t('SMS accepté par le fournisseur.'),failed:t('Le fournisseur a refusé le SMS. Aucun crédit débité.'),
  unknown:t('Confirmation du fournisseur en attente de vérification.'),no_balance:t('Solde SMS insuffisant. Aucun SMS envoyé.'),
  disabled:t('Envoi SMS indisponible. Aucun crédit débité.')};
const requestState:Record<string,string>={created:t('Créée'),displayed:t('Affichée'),clicked:t('Clic Google'),reminded:t('Relancée'),later:t('Plus tard'),declined:t('Refusée'),expired:t('Expirée')};

function Modal({title,children,onClose,large=false}:{title:string;children:React.ReactNode;onClose:()=>void;large?:boolean}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current;
    el?.showModal();
    return ()=>{if(el?.open) el.close();};
  },[]);
  return <dialog className={'field-card field-review-dialog'+(large?' field-review-qr':'')} ref={dialog} onClose={onClose} aria-label={title}>
    <div className="field-stack">
      <h2>{title}</h2>
      {children}
      <button className="secondary" onClick={()=>dialog.current?.close()}>{t('Fermer')}</button>
    </div>
  </dialog>;
}
function SmsDelivery({path,id}:{path:string;id:string}) {
  const {data,error}=useLive<{state:string}>(path+'/reviews/'+id+'/status',path+'/events');
  return <p role={error?'alert':'status'}>{error||smsState[data?.state??'pending']}</p>;
}
export function ReviewRequestDialog({snapshot,ticketId,onClose,refresh}:{
  snapshot:ProSnapshot;ticketId?:string;onClose:()=>void;refresh:()=>Promise<void>;
}) {
  const {shop,member,reviews,resources}=snapshot;
  const path='/pro/'+shop.slug;
  const mutation=useMutation();
  const [channel,setChannel]=useState<Exclude<Channel,'screen'>>('link');
  const [delivery,setDelivery]=useState<Delivery>();
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    void mutation.run(async()=>{
      const result=await api<Delivery>(path+'/reviews',{
        ticketId,channel,name:values.get('name')||undefined,phone:values.get('phone')||undefined,
        resourceId:values.get('resource')||undefined,consent:values.get('consent')==='on',
      });
      setDelivery(result);
      await refresh();
    });
  }
  return <Modal title={ticketId?t('Demander un avis'):t('Nouvelle demande d’avis')} onClose={onClose} large={Boolean(delivery?.qr)}>
    {!delivery&&<form className="field-form" onSubmit={submit}>
      {!ticketId&&<>
        <label>{t('Prénom facultatif')}<input name="name" maxLength={60}/></label>
        <label>{t('Numéro du client')}<input name="phone" type="tel" autoComplete="tel" maxLength={40} required/></label>
        <label>{t('Ressource')}<select name="resource"><option value="">{t('Ressource non précisée')}</option>
          {resources.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label className="field-check"><input name="consent" type="checkbox"/>{' '}{t('Le client a accepté les alertes et une éventuelle relance.')}</label>
      </>}
      <label>{t('Canal')}<select value={channel} onChange={event=>setChannel(event.target.value as typeof channel)}>
        <option value="link">{t('Copier le lien')}</option>
        <option value="qr">{t('QR plein écran')}</option>
        {(!ticketId||member.permissions.numbers)&&<option value="whatsapp">{t('WhatsApp')}</option>}
        {reviews.canSms&&<option value="sms">{t('SMS')}</option>}
      </select></label>
      {mutation.error&&<p role="alert" className="field-error">{mutation.error}</p>}
      <button disabled={mutation.busy}>{channel==='sms'?t('Envoyer par SMS'):channel==='qr'?t('Afficher le QR'):t('Créer la demande')}</button>
    </form>}
    {delivery&&<>
      {delivery.whatsapp&&<>
        <a className="field-button" href={delivery.whatsapp} target="_blank" rel="noopener"
          onClick={()=>{void api(path+'/reviews/'+delivery.id+'/whatsapp-opened',{}).then(()=>refresh()).catch(()=>{});}}>{t('Ouvrir WhatsApp')}</a>
        <p className="field-muted">{t('WhatsApp s’ouvre avec le message prêt : pensez à l’envoyer.')}</p>
      </>}
      {delivery.qr&&<img className="field-review-qr-image" width="720" height="720" src={delivery.qr} alt={t('QR de cette demande d’avis')}/>}
      {channel==='sms'&&<SmsDelivery path={path} id={delivery.id}/>}
      <CopyValue value={delivery.link} caption="Copier le lien" label={t('Lien de la demande d’avis')}
        onCopied={()=>void mutation.run(async()=>{await api(path+'/reviews/'+delivery.id+'/copied',{});await refresh();})}/>
      {mutation.error&&<p role="alert" className="field-error">{mutation.error}</p>}
    </>}
  </Modal>;
}
function Settings({path,settings,onSave}:{path:string;settings:ReviewSettings;onSave:()=>Promise<void>}) {
  const mutation=useMutation();
  const [saved,setSaved]=useState(false);
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    const optionalNumber=(key:string)=>values.get(key)===''?null:Number(values.get(key));
    void mutation.run(async()=>{
      setSaved(false);
      await api(path+'/reviews/settings',{google:values.get('google'),enabled:values.has('enabled'),automatic:values.has('automatic'),
        reminderMinutes:Number(values.get('reminderMinutes')),reminderSms:values.has('reminderSms'),
        startRating:optionalNumber('startRating'),startCount:optionalNumber('startCount')});
      await onSave();
      setSaved(true);
    });
  }
  return <form className="field-card field-form" onSubmit={submit}>
    <h2>{t('Réglages des avis')}</h2>
    <label>{t('Lien Google Maps, lien d’avis ou Place ID')}<input name="google" maxLength={2048} defaultValue={settings.google}/></label>
    {settings.url&&<a className="field-button secondary" href={settings.url} target="_blank" rel="noopener">{t('Tester le lien Google')}</a>}
    <label className="field-check"><input name="enabled" type="checkbox" defaultChecked={settings.enabled}/>{' '}{t('Activer Avis Daba')}</label>
    <label className="field-check"><input name="automatic" type="checkbox" defaultChecked={settings.automatic}/>{' '}{t('Proposer l’avis au client dès que son ticket est terminé')}</label>
    <label>{t('Relancer une seule fois après (minutes)')}<input name="reminderMinutes" type="number" min={1} max={10079} required defaultValue={settings.reminderMinutes}/></label>
    <label className="field-check"><input name="reminderSms" type="checkbox" defaultChecked={settings.reminderSms}/>{' '}{t('Relancer aussi par SMS si le client a donné son accord')}</label>
    <div className="field-form-grid"><label>{t('Note Google actuelle (facultatif)')}<input name="startRating" type="number" min={0} max={5} step={0.1} defaultValue={settings.startRating??''}/></label>
    <label>{t('Nombre d’avis actuel (facultatif)')}<input name="startCount" type="number" min={0} max={2147483647} defaultValue={settings.startCount??''}/></label></div>
    {mutation.error&&<p role="alert" className="field-error">{mutation.error}</p>}
    {saved&&<p role="status">{t('Réglages des avis enregistrés.')}</p>}
    <button disabled={mutation.busy}>{t('Enregistrer les réglages des avis')}</button>
  </form>;
}
export function ReviewDashboard({snapshot,refresh,onNew}:{snapshot:ProSnapshot;refresh:()=>Promise<void>;onNew:()=>void}) {
  const path='/pro/'+snapshot.shop.slug;
  const {data,error,load}=useLive<ReviewSummary>(path+'/reviews',path+'/events');
  const mutation=useMutation();
  const [counter,setCounter]=useState(false);
  if (!data) {
    if (error) return <p role="alert" className="field-error">{error} <button type="button" className="secondary" onClick={()=>void load()}>{t('Réessayer')}</button></p>;
    return <section className="field-card field-stack" role="status" aria-busy="true">
      <span className="field-skeleton field-skeleton-title" />
      <span className="field-skeleton field-skeleton-block" />
    </section>;
  }
  const {stats,settings,feedback,requests}=data;
  const canWrite=snapshot.member.role!=='viewer';
  const canObserve=['owner','manager'].includes(snapshot.member.role);
  const count=stats.automatic+stats.manual;
  return <div className="field-stack">
    <section className="field-card field-stack"><h2>{t('Avis Daba')}</h2>
      <dl className="field-grid field-metrics">
        <div><dt>{t('Demandes d’avis')}</dt><dd>{count}</dd></div>
        <div><dt>{t('Clics vers Google')}</dt><dd>{stats.clicks}</dd>{count>0&&<dd className="field-metric-note">{t('{v1} % des demandes', { v1: Math.round(stats.clicks*100/count) })}</dd>}</div>
        <div><dt>{t('Avis constatés')}</dt><dd>{stats.observed}</dd></div>
        <div><dt>{t('Retours privés non lus')}</dt><dd>{stats.unread}</dd></div>
      </dl>
      <p className="field-muted">{t('Un clic vers Google ne prouve pas qu’un avis est publié. Quand vous voyez l’avis sur Google, marquez-le comme constaté.')}</p>
      <details><summary>{t('Détail des demandes')}</summary>
        <dl className="field-grid field-metrics">
          <div><dt>{t('Automatiques')}</dt><dd>{stats.automatic}</dd></div>
          <div><dt>{t('Manuelles')}</dt><dd>{stats.manual}</dd></div>
          <div><dt>{t('Écrans affichés')}</dt><dd>{stats.displayed}</dd></div>
          <div><dt>{t('WhatsApp ouverts (envoi non confirmé)')}</dt><dd>{stats.whatsappOpened}</dd></div>
          <div><dt>{t('SMS envoyés')}</dt><dd>{stats.sentConfirmed}</dd></div>
        </dl>
      </details>
      {(settings.startRating!==null||settings.startCount!==null)&&<p className="field-muted">{t('Au départ : note {v1} / 5, {v2} avis.', { v1: settings.startRating??'—', v2: settings.startCount??'—' })}</p>}
      {settings.enabled&&settings.configured&&canWrite&&<div className="field-row">
        <button onClick={onNew}>{t('Nouvelle demande d’avis')}</button><button className="secondary" onClick={()=>setCounter(true)}>{t('QR avis caisse')}</button>
      </div>}
    </section>
    {counter&&<Modal title={t('QR avis caisse')} onClose={()=>setCounter(false)} large>
      <img className="field-review-qr-image" src={'/api'+path+'/reviews/counter/qr'} width="720" height="720" alt={t('QR avis caisse')}/>
      <CopyValue value={new URL('/'+snapshot.shop.slug+'/avis',location.origin).href} caption="Copier le lien caisse"/>
    </Modal>}
    {snapshot.settings&&<Settings path={path} settings={settings} onSave={async()=>{await refresh();await load();}}/>}
    {(error||mutation.error)&&<p role="alert" className="field-error">{error||mutation.error}</p>}
    <section className="field-card field-stack"><h2>{t('Retours privés')}</h2>
      {!feedback.length&&<p>{t('Aucun retour privé.')}</p>}
      {feedback.map(item=><article className="field-divider field-stack" key={item.id}>
        <p className="field-status-line"><span className={'field-badge'+(item.read_at?' field-badge-muted':' field-badge-accent')}>{item.read_at?t('Lu'):t('Non lu')}</span><span className="field-muted field-meta-line field-tabular">{time(item.created_at)}</span></p><p className="field-review-message">{item.message}</p>
        {!item.read_at&&canWrite&&<button className="secondary" disabled={mutation.busy}
          onClick={()=>void mutation.run(async()=>{await api(path+'/reviews/feedback/'+item.id+'/read',{});await load();})}>{t('Marquer comme lu')}</button>}
      </article>)}
    </section>
    <section className="field-card field-stack"><h2>{t('Historique des demandes')}</h2>
      {!requests.length&&<p>{t('Aucune demande d’avis.')}</p>}
      {requests.map(request=><article className="field-divider field-stack" key={request.id}>
        <p>{time(request.created_at)} · {t(channelLabel(request.channel,request.copied_at))} · {requestState[request.state]}</p>
        {request.whatsapp_opened_at&&<p className="field-muted">{t('WhatsApp ouvert le {v1} (envoi non confirmé).', { v1: time(request.whatsapp_opened_at) })}</p>}
        {request.sms_state&&<p>{smsState[request.sms_state]}</p>}
        {request.clicked_at&&<p>{t('Clic Google enregistré le {v1} (publication non vérifiée).', { v1: time(request.clicked_at) })}</p>}
        {request.observed_at
          ? <p className="field-status">{t('Avis Google constaté manuellement le {v1}.', { v1: time(request.observed_at) })}</p>
          : canObserve&&<button className="secondary field-fit" disabled={mutation.busy}
              onClick={()=>void mutation.run(async()=>{await api(path+'/reviews/'+request.id+'/observed',{});await load();})}>{t('Marquer avis constaté')}</button>}
      </article>)}
    </section>
  </div>;
}
