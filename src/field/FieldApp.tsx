import { useEffect,useState } from 'react';
import { Admin } from './admin/Admin';
import { ApiError,api } from './api';
import { NoubtechLogo,ShopMonogram } from './Brand';
import { Landing } from './public/Landing';
import { Login,type Account } from './public/Login';
import { useLive,useMutation } from './live';
import { Onboard } from './pro/Onboard';
import { OfferPage } from './public/OfferPage';
import { Pro } from './pro/Pro';
import { PublicFollow,PublicShop } from './public/Public';
import { CounterReview,DirectReview } from './public/ReviewClient';
import { roleLabels,type Role,type Shop } from './types';
import './field.css';

const path=location.pathname.split('/').filter(Boolean);

function useRouteSeo(first: string | undefined) {
  useEffect(() => {
    const title = !first
      ? 'Noubtech.ma — File d’attente, dépôt QR et avis Google'
      : first === 'pro'
        ? path[1] === 'nouveau'
          ? 'Créer mon commerce — Noubtech.ma'
          : 'Espace professionnel — Noubtech.ma'
        : first === 'admin'
          ? 'Administration — Noubtech.ma'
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
  const {data,error}=useLive<(Pick<Shop,'slug'|'name'|'mode'>&{role:Role})[]>('/shops');
  const creating=path[1]==='nouveau';
  if (creating) return <Onboard phone={account.phone}/>;
  if (!data) return <p role={error?'alert':'status'}>{error||'Chargement de vos commerces…'}</p>;
  if (!data.length) return <Onboard phone={account.phone}/>;
  return <section className="field-card field-stack">
    <div className="field-row-between">
      <div>
        <h1>Mes commerces</h1>
        <p className="field-muted">Accédez à votre file, votre affiche QR et vos demandes d’avis.</p>
      </div>
      <a className="field-button" href="/pro/nouveau">Créer un commerce</a>
    </div>
    <div className="field-grid">
      {data.map(shop=><a key={shop.slug} href={'/pro/'+shop.slug} className="field-shop-tile">
        <span className="field-row">
          <ShopMonogram name={shop.name}/>
          <span className="field-stack-tight">
            <span>{shop.name}</span>
            <span className="field-template-meta">{shop.mode==='wajed'?'Wajed':'Nouba'} · {roleLabels[shop.role]}</span>
          </span>
        </span>
        <span aria-hidden="true">→</span>
      </a>)}
    </div>
  </section>;
}

function Invite({token}:{token:string}) {
  const mutation=useMutation();
  return <div className="field-card field-stack field-form">
    <h1>Invitation à une équipe</h1>
    <p className="field-muted">Acceptez avec le numéro sur lequel vous avez reçu l’invitation.</p>
    {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    <button disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{
      const result=await api<{slug:string}>('/invitation/'+token,{});
      location.assign('/pro/'+result.slug);
    })}>Accepter l’invitation</button>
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
  if (error) return <p className="field-error" role="alert">{error} <button onClick={()=>location.reload()}>Réessayer</button></p>;
  if (account===undefined) return <p role="status">Chargement…</p>;
  if (!account) return <Login onLogin={setAccount}/>;
  return <>
    <div className="field-row no-print">
      <a className="field-top-link" href="/pro">Mes commerces</a>
      <button className="secondary" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{await api('/auth/logout',{});setAccount(null);})}>Se déconnecter</button>
      {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    </div>
    {path[0]==='invitation'&&path[1]?<Invite token={path[1]}/>:path[0]==='admin'?<Admin/>:
      path[1]&&path[1]!=='nouveau'?<Pro key={path[1]} slug={path[1]}/>:<Shops account={account}/>}
  </>;
}

export default function FieldApp() {
  const [online,setOnline]=useState(navigator.onLine);
  const first=path[0];
  useRouteSeo(first);
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  const isLanding = !first;
  return <div className="field-app">
    <a className="field-skip-link no-print" href="#main-content">Aller au contenu</a>
    <header className="field-top no-print">
      <div className="field-top-inner">
        <a href="/" aria-label="Accueil Noubtech.ma" className="field-top-brand"><NoubtechLogo compact /></a>
        {isLanding && (
          <nav className="field-header-nav" aria-label="Navigation principale">
            <a href="#produits">Produits</a>
            <a href="#demos">Démos</a>
            <a href="#metiers">Métiers</a>
            <a href="#tarifs">Tarifs</a>
            <a href="#faq">FAQ</a>
          </nav>
        )}
        <a className="field-top-link" href="/pro">Espace pro</a>
      </div>
    </header>
    <main id="main-content" className="field-main">
      {!online&&<p className="field-error no-print" role="alert">Hors connexion. Les actions nécessitent une connexion au serveur.</p>}
      {isLanding?<Landing/>:['pro','admin','invitation'].includes(first)?<Protected/>:
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(first)&&path.length===1?<PublicShop slug={first}/>:
        path.length===3&&path[1]==='t'&&/^[A-Za-z0-9_-]{43}$/.test(path[2])?<PublicFollow slug={first} token={path[2]}/>:
        path.length===3&&path[1]==='o'&&/^[0-9a-f-]{36}$/.test(path[2])?<OfferPage slug={first} id={path[2]}/>:
        path.length===2&&path[1]==='avis'?<CounterReview slug={first}/>:
        path.length===3&&path[1]==='avis'&&/^[A-Za-z0-9_-]{43}$/.test(path[2])?<DirectReview slug={first} token={path[2]}/>:
        <section className="field-card field-stack"><h1>Page introuvable</h1><a href="/">Retour à l’accueil</a></section>}
    </main>
    <footer className="field-foot no-print">
      <span>Propulsé par Noubtech.ma · Ma tb9ach tsenna</span>
      {isLanding && (
        <nav className="field-foot-nav" aria-label="Liens de pied de page">
          <a href="#produits">Produits</a>
          <a href="#metiers">Métiers</a>
          <a href="#tarifs">Offre freemium</a>
          <a href="#faq">FAQ</a>
          <a href="/pro/nouveau">Créer mon commerce</a>
        </nav>
      )}
    </footer>
  </div>;
}
