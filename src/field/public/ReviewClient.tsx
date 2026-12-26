import { t } from '../lang';
import { useEffect,useRef,useState,type FormEvent } from 'react';
import { api } from '../api';
import { ShopMonogram } from '../Brand';
import { useLive,useMutation } from '../live';
import type { Shop } from '../types';

export type ReviewView={id:string;token:string;title:string;facts:{key:string;label:string;sentence:string}[];
  displayed:boolean;reminded:boolean;googlePath:string;qrPath?:string;shareUrl?:string};

export function CopyValue({value,caption,label=t('Texte à copier'),onCopied}:{value:string;caption:string;label?:string;onCopied?:()=>void}) {
  const [notice,setNotice]=useState('');
  const [fallback,setFallback]=useState(false);
  const manual=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    if (fallback) {manual.current?.focus();manual.current?.select();}
  },[fallback]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFallback(false);
      setNotice(t('Copié.'));
      onCopied?.();
    } catch {
      setNotice(t('Copie automatique indisponible. Sélectionnez puis copiez manuellement.'));
      if (fallback) {manual.current?.focus();manual.current?.select();}
      else setFallback(true);
    }
  }
  return <div className="field-stack-tight">
    <button type="button" className="secondary" disabled={!value.trim()} onClick={()=>void copy()}>{t(caption)}</button>
    {notice&&<p role="status" className="field-meta-line">{notice}</p>}
    {fallback&&<label>{label}<textarea ref={manual} readOnly value={value} onFocus={event=>event.currentTarget.select()}
      onCopy={event=>{if(event.currentTarget.selectionStart===0&&event.currentTarget.selectionEnd===value.length)onCopied?.();}} /></label>}
  </div>;
}
export function ReviewScreen({shop,review,onClose}:{shop:Shop;review:ReviewView;onClose:()=>void|Promise<void>}) {
  const path='/public/'+shop.slug+'/reviews/'+review.token;
  const heading=useRef<HTMLHeadingElement>(null);
  const [feedback,setFeedback]=useState(false);
  const [message,setMessage]=useState('');
  const [sent,setSent]=useState(false);
  const [selected,setSelected]=useState<string[]>([]);
  const [draft,setDraft]=useState('');
  const [qrOpen,setQrOpen]=useState(false);
  const qrDialog=useRef<HTMLDialogElement>(null);
  const mutation=useMutation();
  useEffect(()=>{heading.current?.focus();},[review.id]);
  useEffect(()=>{
    const el=qrDialog.current;
    if (qrOpen && el && !el.open) el.showModal();
    if (!qrOpen && el?.open) el.close();
  },[qrOpen]);
  useEffect(()=>{
    if (!review.displayed) void api(path,{action:'display'}).catch(()=>{});
  },[path,review.displayed]);
  function switchFact(fact:ReviewView['facts'][number]) {
    const remove=selected.includes(fact.key);
    setSelected(previous=>remove?previous.filter(key=>key!==fact.key):[...previous,fact.key]);
    setDraft(previous=>remove ? previous.replace(fact.sentence,'').replace(/\n{2,}/g,'\n').trim() : [previous.trim(),fact.sentence].filter(Boolean).join('\n'));
  }
  function sendFeedback(event:FormEvent) {
    event.preventDefault();
    void mutation.run(async()=>{
      await api(path,{action:'feedback',message});
      setSent(true);
      setFeedback(false);
    });
  }
  return <article className="field-card field-stack field-review field-brand" data-accent={shop.accent} data-appearance={shop.appearance}>
    <div className="field-row field-identity">
      {shop.logo ? <img className="field-logo" src={shop.logo} alt="" referrerPolicy="no-referrer"/> : <ShopMonogram name={shop.name} />}
      <div>
        <p className="field-status">{shop.name}</p>
        <p className="field-muted">{shop.city}</p>
      </div>
    </div>
    <h1 tabIndex={-1} ref={heading}>{review.title}</h1>
    <h2>{t('Kif jatak l’expérience ?')}</h2>
    <p className="field-muted">{t('Choisissez librement : laisser un avis public sur Google ou écrire en privé au commerce.')}</p>
    <div className="field-review-options">
      <a className="field-button" href={review.googlePath} target="_blank" rel="noopener">{t('Donner mon avis sur Google')}</a>
      <button disabled={sent} aria-expanded={feedback} onClick={()=>setFeedback(previous=>!previous)}>{t('Signaler un problème au commerce')}</button>
    </div>
    {feedback&&<form className="field-form" onSubmit={sendFeedback}>
      <label>{t('Votre retour privé')}<textarea rows={4} required maxLength={1600} placeholder={t('Expliquez ce qui peut être amélioré…')} value={message} onChange={event=>setMessage(event.target.value)}/></label>
      <button disabled={mutation.busy||!message.trim()}>{mutation.busy ? t('Envoi en cours…') : t('Envoyer au commerce')}</button>
    </form>}
    {sent&&<p role="status" className="field-status">{t('Votre retour privé a été transmis au commerce.')}</p>}
    {review.facts.length>0&&<details className="field-divider">
      <summary>{t('Préparer mon texte')}</summary>
      <div className="field-stack">
        <div className="field-row">{review.facts.map(fact=><button type="button" key={fact.key} className={selected.includes(fact.key)?'':'secondary'}
          aria-pressed={selected.includes(fact.key)} onClick={()=>switchFact(fact)}>{fact.label}</button>)}</div>
        <label>{t('Mon texte')}<textarea rows={4} value={draft} onChange={event=>setDraft(event.target.value)}/></label>
        <CopyValue caption="Copier mon texte" value={draft}/>
      </div>
    </details>}
    {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    <div className="field-row">
      {review.qrPath&&<button type="button" className="secondary" onClick={()=>setQrOpen(true)}>{t('QR plein écran')}</button>}
      {review.shareUrl&&<CopyValue value={review.shareUrl} caption="Copier le lien" label={t('Lien de la demande d’avis')}/>}
      <button className="secondary" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{await api(path,{action:'later'});await onClose();})}>{t('Plus tard')}</button>
      <button className="secondary" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{await api(path,{action:'decline'});await onClose();})}>{t('Non merci')}</button>
    </div>
    {review.qrPath&&<dialog className="field-card field-review-dialog field-review-qr" ref={qrDialog} onClose={()=>setQrOpen(false)} aria-label={t('QR plein écran')}>
      <div className="field-stack">
        <h2>{t('QR de votre avis')}</h2>
        <img className="field-review-qr-image" width="720" height="720" src={review.qrPath} alt={t('QR pour laisser un avis Google')} referrerPolicy="no-referrer"/>
        {review.shareUrl&&<CopyValue value={review.shareUrl} caption="Copier le lien" label={t('Lien de la demande d’avis')}/>}
        <button type="button" className="secondary" onClick={()=>setQrOpen(false)}>{t('Fermer')}</button>
      </div>
    </dialog>}
  </article>;
}
export function DirectReview({slug,token}:{slug:string;token:string}) {
  const root='/public/'+slug;
  const {data,error,errorStatus,loading,load}=useLive<{shop:Shop;review:ReviewView|null}>(root+'/reviews/'+token,root+'/events');
  const [closed,setClosed]=useState(false);
  if (loading && !data) {
    return <section className="field-card field-stack field-review" aria-busy="true">
      <span className="field-skeleton field-skeleton-title" />
      <span className="field-skeleton field-skeleton-block" />
      <p className="field-muted" role="status">{t('Chargement de la demande d’avis…')}</p>
    </section>;
  }
  if (!data) {
    return <section className="field-card field-stack field-review" role="alert">
      <h1>{errorStatus === 410 ? t('Demande d’avis expirée') : errorStatus === 404 ? t('Demande d’avis introuvable') : t('Connexion interrompue')}</h1>
      <p className="field-muted">{error || t('Impossible de charger cette demande d’avis.')}</p>
      <div className="field-row">
        {![404,410].includes(errorStatus) && <button onClick={()=>void load()}>{t('Réessayer')}</button>}
        <a className="field-button secondary" href={'/'+slug}>{t('Retour au commerce')}</a>
      </div>
    </section>;
  }
  if (!data.review||closed) return <section className="field-card field-stack field-review">
    <h1>{t('Demande d’avis fermée')}</h1>
    <p className="field-muted">{t('Merci pour votre passage. Vous pouvez revenir sur la page du commerce à tout moment.')}</p>
    <div className="field-row"><a className="field-button secondary" href={'/'+slug}>{t('Retour au commerce')}</a></div>
  </section>;
  return <ReviewScreen key={data.review.id} shop={data.shop} review={data.review} onClose={async()=>{setClosed(true);await load();}}/>;
}
export function CounterReview({slug}:{slug:string}) {
  const mutation=useMutation();
  function open() {
    void mutation.run(async()=>{
      const key='noubtech-review-counter:'+slug;
      let saved:string|null=null;
      try {saved=sessionStorage.getItem(key);} catch {}
      if (saved?.startsWith(location.origin+'/'+slug+'/avis/')) {
        location.replace(saved);
        return;
      }
      const {url}=await api<{url:string}>('/public/'+slug+'/reviews',{});
      try {sessionStorage.setItem(key,url);} catch {}
      location.replace(url);
    });
  }
  return <section className="field-card field-stack field-review">
    <h1>{t('Votre visite')}</h1>
    <p className="field-muted">{t('Partagez votre avis en moins de 10 secondes, sans compte client.')}</p>
    {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    <button disabled={mutation.busy} onClick={open}>{mutation.busy ? t('Ouverture…') : t('Voir les options d’avis')}</button>
  </section>;
}
