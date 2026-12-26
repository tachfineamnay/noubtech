import { LogOut } from 'lucide-react';
import { Qrib } from './public/Qrib';
import { useEffect,useState } from 'react';
import { createPortal } from 'react-dom';
import { Admin } from './admin/Admin';
import { ApiError,api } from './api';
import { NoubtechLogo,ShopMonogram } from './Brand';
import { Landing } from './public/Landing';
import { Login,type Account } from './public/Login';
import { useLive,useMutation } from './live';
import { applyDirection,lang,setLang,t } from './lang';
import { LANGS,langLabels,type Lang } from '../../shared/i18n';
import { Onboard } from './pro/Onboard';
import { Pro } from './pro/Pro';
import { PublicFollow,PublicShop } from './public/Public';
import { CounterReview,DirectReview } from './public/ReviewClient';
import { roleLabels,type Role,type Shop } from './types';
import './field.css';

const path=location.pathname.split('/').filter(Boolean);

function useRouteSeo(first: string | undefined) {
  useEffect(() => {
    const title = !first
      ? t('Noubtech.ma — File d’attente, dépôt QR et avis Google')
      : first === 'pro'
        ? path[1] === 'nouveau'
          ? t('Créer mon commerce — Noubtech.ma')
          : t('Espace professionnel — Noubtech.ma')
        : first === 'admin'
          ? t('Administration — Noubtech.ma')
          : document.title;
    document.title = title;
    const canonicalUrl = window.location.origin + window.location.pathname;
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = canonicalUrl;
    const ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (ogUrl) ogUrl.content = canonicalUrl;
  }, [first]);
}

function Shops({account}:{account:Account}) {
  const {data,error,load}=useLive<(Pick<Shop,'slug'|'name'|'mode'>&{role:Role})[]>('/shops');
  const creating=path[1]==='nouveau';
  if (creating) return <Onboard phone={account.phone}/>;
  if (!data) return <p role={error?'alert':'status'}>{error||t('Chargement de vos commerces…')} {error&&<button type="button" className="secondary" onClick={()=>void load()}>{t('Réessayer')}</button>}</p>;
  if (!data.length) return <Onboard phone={account.phone}/>;
  return <section className="field-card field-stack">
    <div className="field-row-between">
      <div>
        <h1>{t('Mes commerces')}</h1>
        <p className="field-muted">{t('Choisissez le commerce à gérer.')}</p>
      </div>
      <a className="field-button" href="/pro/nouveau">{t('Créer un commerce')}</a>
    </div>
    <div className="field-grid">
      {data.map(shop=><a key={shop.slug} href={'/pro/'+shop.slug} className="field-shop-tile">
        <span className="field-row">
          <ShopMonogram name={shop.name}/>
          <span className="field-stack-tight">
            <span>{shop.name}</span>
            <span className="field-template-meta">{shop.mode==='wajed'?t('Dépôts'):t('File d’attente')}, {t(roleLabels[shop.role]).toLowerCase()}</span>
          </span>
        </span>
        <span aria-hidden="true">→</span>
      </a>)}
    </div>
  </section>;
}

function Invite({token}:{token:string}) {
  const mutation=useMutation();
  return <div className="field-card field-stack field-form field-narrow">
    <h1>{t('Invitation à une équipe')}</h1>
    <p className="field-muted">{t('Acceptez avec le numéro sur lequel vous avez reçu l’invitation.')}</p>
    {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    <button disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{
      const result=await api<{slug:string}>('/invitation/'+token,{});
      location.assign('/pro/'+result.slug);
    })}>{t('Accepter l’invitation')}</button>
  </div>;
}

function Protected() {
  const [account,setAccount]=useState<Account|null>();
  const [error,setError]=useState('');
  const mutation=useMutation();
  useEffect(()=>{
    api<Account|null>('/auth/me').then(setAccount).catch(cause=>{
      if (cause instanceof ApiError&&cause.status===401) setAccount(null);
      else setError(cause.message);
    });
  },[]);
  if (error) return <p className="field-error" role="alert">{error} <button onClick={()=>location.reload()}>{t('Réessayer')}</button></p>;
  if (account===undefined) return <p role="status">{t('Chargement…')}</p>;
  if (!account) return <Login onLogin={setAccount}/>;
  return <>
    {createPortal(<>
      <a className="field-top-link" href="/pro">{t('Mes commerces')}</a>
      <button className="secondary field-logout" aria-label={t('Se déconnecter')} title={t('Se déconnecter')} disabled={mutation.busy}
        onClick={()=>void mutation.run(async()=>{await api('/auth/logout',{});setAccount(null);})}><LogOut size={18} aria-hidden="true"/><span>{t('Se déconnecter')}</span></button>
    </>,document.getElementById('field-account')!)}
    {mutation.error&&<p className="field-error no-print" role="alert">{mutation.error}</p>}
    {path[0]==='invitation'&&path[1]?<Invite token={path[1]}/>:path[0]==='admin'?<Admin/>:
      path[1]&&path[1]!=='nouveau'?<Pro key={path[1]} slug={path[1]}/>:<Shops account={account}/>}
  </>;
}

export default function FieldApp() {
  const [online,setOnline]=useState(navigator.onLine);
  const first=path[0];
  useRouteSeo(first);
  useEffect(applyDirection,[]);
  // Clients : trois langues ; commerçant : français et arabe ; admin et accueil : français.
  const offered = !first||first==='admin' ? [] : first==='pro'||first==='invitation' ? LANGS.filter(item=>item!=='darija'||lang===item) : LANGS;
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  const isLanding = !first;
  return <div className="field-app">
    <a className="field-skip-link no-print" href="#main-content">{t('Aller au contenu')}</a>
    <header className="field-top no-print">
      <div className="field-top-inner">
        <a href="/" aria-label={t('Accueil Noubtech.ma')} className="field-top-brand"><NoubtechLogo compact /></a>
        {isLanding && (
          <nav className="field-header-nav" aria-label={t('Navigation principale')}>
            <a href="#produits">{t('Produits')}</a>
            <a href="#demos">{t('Démos')}</a>
            <a href="#metiers">{t('Métiers')}</a>
            <a href="#tarifs">{t('Tarifs')}</a>
            <a href="#faq">{t('FAQ')}</a>
          </nav>
        )}
        {isLanding && <a className="field-top-link" href="/pro">{t('Espace pro')}</a>}
        {offered.length>0&&<select className="field-lang" aria-label={t('Langue')} value={lang} onChange={event=>setLang(event.target.value as Lang)}>
          {offered.map(item=><option key={item} value={item}>{langLabels[item]}</option>)}
        </select>}
        <div className="field-row field-account" id="field-account" />
      </div>
    </header>
    <main id="main-content" className="field-main">
      {!online&&<p className="field-error no-print" role="alert">{t('Hors connexion. Les actions nécessitent une connexion au serveur.')}</p>}
      {isLanding?<Landing/>:['pro','admin','invitation'].includes(first)?<Protected/>:
        first==='qrib'&&path.length===1?<Qrib/>:
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(first)&&path.length===1?<PublicShop slug={first}/>:
        path.length===3&&path[1]==='t'&&/^[A-Za-z0-9_-]{43}$/.test(path[2])?<PublicFollow slug={first} token={path[2]}/>:
        path.length===2&&path[1]==='avis'?<CounterReview slug={first}/>:
        path.length===3&&path[1]==='avis'&&/^[A-Za-z0-9_-]{43}$/.test(path[2])?<DirectReview slug={first} token={path[2]}/>:
        <section className="field-card field-stack field-narrow"><h1>{t('Page introuvable')}</h1><p className="field-muted">{t('Vérifiez l’adresse, ou scannez à nouveau le QR du commerce.')}</p><div><a className="field-button" href="/">{t('Retour à l’accueil')}</a></div></section>}
    </main>
    <footer className="field-foot no-print">
      <span>{t('Propulsé par')}{' '}<a href="/">{t('Noubtech.ma')}</a></span>
      {isLanding && (
        <nav className="field-foot-nav" aria-label={t('Liens de pied de page')}>
          <a href="#produits">{t('Produits')}</a>
          <a href="#metiers">{t('Métiers')}</a>
          <a href="#tarifs">{t('Tarifs')}</a>
          <a href="#faq">{t('FAQ')}</a>
          <a href="/pro/nouveau">{t('Créer mon commerce')}</a>
        </nav>
      )}
    </footer>
  </div>;
}
