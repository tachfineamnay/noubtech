import { useEffect,useRef,useState,type FormEvent } from 'react';
import { api } from './api';
import { useLive,useMutation } from './live';
import type { Shop } from './types';

export type ReviewView={id:string;token:string;title:string;facts:{key:string;label:string;sentence:string}[];
  displayed:boolean;reminded:boolean;googlePath:string;qrPath?:string;shareUrl?:string};

export function CopyValue({value,caption,label='Texte à copier',onCopied}:{value:string;caption:string;label?:string;onCopied?:()=>void}) {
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
      setNotice('Copié.');
      onCopied?.();
    } catch {
      setNotice('Copie automatique indisponible. Sélectionnez puis copiez manuellement.');
      if (fallback) {manual.current?.focus();manual.current?.select();}
      else setFallback(true);
    }
  }
  return <div className="field-stack">
    <button type="button" className="secondary" disabled={!value.trim()} onClick={()=>void copy()}>{caption}</button>
    {notice&&<p role="status">{notice}</p>}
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
    <div className="field-row">
      {shop.logo&&<img className="field-logo" src={shop.logo} alt=""/>}
      <p className="field-status">{shop.name}</p>
    </div>
    <h1 tabIndex={-1} ref={heading}>{review.title}</h1>
    <h2>Kif jatak l’expérience ?</h2>
    <div className="field-review-options">
      <a className="field-button" href={review.googlePath} target="_blank" rel="noopener">Donner mon avis sur Google</a>
      <button disabled={sent} aria-expanded={feedback} onClick={()=>setFeedback(previous=>!previous)}>Signaler un problème au commerce</button>
    </div>
    {feedback&&<form className="field-form" onSubmit={sendFeedback}>
      <label>Votre retour privé<textarea rows={4} required maxLength={1600} value={message} onChange={event=>setMessage(event.target.value)}/></label>
      <button disabled={mutation.busy||!message.trim()}>Envoyer au commerce</button>
    </form>}
    {sent&&<p role="status">Votre retour privé a été transmis au commerce.</p>}
    {review.facts.length>0&&<details className="field-divider">
      <summary>Préparer mon texte</summary>
      <div className="field-stack">
        <div className="field-row">{review.facts.map(fact=><button type="button" key={fact.key} className={selected.includes(fact.key)?'':'secondary'}
          aria-pressed={selected.includes(fact.key)} onClick={()=>switchFact(fact)}>{fact.label}</button>)}</div>
        <label>Mon texte<textarea rows={4} value={draft} onChange={event=>setDraft(event.target.value)}/></label>
        <CopyValue caption="Copier mon texte" value={draft}/>
      </div>
    </details>}
    {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    <div className="field-row">
      {review.qrPath&&<button type="button" className="secondary" onClick={()=>setQrOpen(true)}>QR plein écran</button>}
      {review.shareUrl&&<CopyValue value={review.shareUrl} caption="Copier le lien" label="Lien de la demande d’avis"/>}
      <button className="secondary" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{await api(path,{action:'later'});await onClose();})}>Plus tard</button>
      <button className="secondary" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{await api(path,{action:'decline'});await onClose();})}>Non merci</button>
    </div>
    {review.qrPath&&<dialog className="field-card field-review-dialog field-review-qr" ref={qrDialog} onClose={()=>setQrOpen(false)} aria-label="QR plein écran">
      <div className="field-stack">
        <h2>QR de votre avis</h2>
        <img className="field-review-qr-image" width="720" height="720" src={review.qrPath} alt="QR pour laisser un avis Google"/>
        {review.shareUrl&&<CopyValue value={review.shareUrl} caption="Copier le lien" label="Lien de la demande d’avis"/>}
        <button type="button" className="secondary" onClick={()=>setQrOpen(false)}>Fermer</button>
      </div>
    </dialog>}
  </article>;
}
export function DirectReview({slug,token}:{slug:string;token:string}) {
  const root='/public/'+slug;
  const {data,error,load}=useLive<{shop:Shop;review:ReviewView|null}>(root+'/reviews/'+token,root+'/events');
  const [closed,setClosed]=useState(false);
  if (!data) return <p role={error?'alert':'status'}>{error||'Chargement de la demande d’avis…'}</p>;
  if (!data.review||closed) return <section className="field-card field-stack"><h1>Demande d’avis fermée</h1><a href={'/'+slug}>Retour au commerce</a></section>;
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
  return <section className="field-card field-stack">
    <h1>Votre visite</h1>
    {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    <button disabled={mutation.busy} onClick={open}>Voir les options d’avis</button>
  </section>;
}
