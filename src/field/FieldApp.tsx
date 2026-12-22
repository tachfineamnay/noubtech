import { useEffect,useState } from 'react';
import { Admin } from './Admin';
import { ApiError,api } from './api';
import { NoubtechLogo,ShopMonogram } from './Brand';
import { Login,type Account } from './Login';
import { useLive,useMutation } from './live';
import { Onboard } from './Onboard';
import { Pro } from './Pro';
import { PublicFollow,PublicShop } from './Public';
import { CounterReview,DirectReview } from './ReviewClient';
import { roleLabels,type Role,type Shop } from './types';
import './field.css';

const path=location.pathname.split('/').filter(Boolean);
function Shops({account}:{account:Account}) {
  const {data,error}=useLive<(Pick<Shop,'slug'|'name'|'mode'>&{role:Role})[]>('/shops');
  const creating=path[1]==='nouveau';
  if (creating) return <Onboard phone={account.phone}/>;
  if (!data) return <p role={error?'alert':'status'}>{error||'Chargement de vos commerces…'}</p>;
  if (!data.length) return <Onboard phone={account.phone}/>;
  return <section className="field-card field-stack">
    <div className="field-row">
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
          <span className="field-stack">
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
function Home() {
  return <div className="field-hero-bento">
    <section className="field-card field-landing field-stack">
      <p className="field-kicker">Nouba · Wajed · Avis Daba</p>
      <h1>Ma tb9ach tsenna</h1>
      <p className="field-muted">Rejoignez une file ou suivez un dépôt depuis le QR de votre commerce. Sans application, sans compte client.</p>
      <div className="field-row">
        <a className="field-button" href="/pro">Ouvrir mon espace professionnel</a>
      </div>
    </section>
    <div className="field-bento-pillars">
      <article className="field-card field-stack">
        <h2>Nouba</h2>
        <p className="field-muted">File directe Daba, réservation par créneau Men be3d et estimation honnête en fourchette.</p>
      </article>
      <article className="field-card field-stack">
        <h2>Wajed</h2>
        <p className="field-muted">Suivi de dépôt, alerte prêt et code de retrait unique protégé contre les erreurs.</p>
      </article>
      <article className="field-card field-stack">
        <h2>Avis Daba</h2>
        <p className="field-muted">Invitation Google directe, QR plein écran et retour privé sans filtre ni manipulation.</p>
      </article>
    </div>
  </div>;
}
export default function FieldApp() {
  const [online,setOnline]=useState(navigator.onLine);
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    window.addEventListener('online',update);
    window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  const first=path[0];
  return <div className="field-app">
    <header className="field-top no-print">
      <div className="field-top-inner">
        <a href="/" aria-label="Accueil Noubtech.ma"><NoubtechLogo /></a>
        <a className="field-top-link" href="/pro">Espace pro</a>
      </div>
    </header>
    <main className="field-main">
      {!online&&<p className="field-error no-print" role="alert">Hors connexion. Les actions nécessitent une connexion au serveur.</p>}
      {!first?<Home/>:['pro','admin','invitation'].includes(first)?<Protected/>:
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(first)&&path.length===1?<PublicShop slug={first}/>:
        path.length===3&&path[1]==='t'&&/^[A-Za-z0-9_-]{43}$/.test(path[2])?<PublicFollow slug={first} token={path[2]}/>:
        path.length===2&&path[1]==='avis'?<CounterReview slug={first}/>:
        path.length===3&&path[1]==='avis'&&/^[A-Za-z0-9_-]{43}$/.test(path[2])?<DirectReview slug={first} token={path[2]}/>:
        <section className="field-card field-stack"><h1>Page introuvable</h1><a href="/">Retour à l’accueil</a></section>}
    </main>
    <footer className="field-foot no-print">Propulsé par Noubtech.ma</footer>
  </div>;
}
