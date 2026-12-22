import { useState,type FormEvent } from 'react';
import { api } from './api';
import { useLive,useMutation } from './live';
import { time,type Pack } from './types';

type AdminData={provider:string;shops:{slug:string;name:string;city:string;sms_balance:number;demo:boolean}[];packs:Pack[];
  failures:{id:string;slug:string;event:string;state:string;attempt_at:string|null}[]};
export function Admin() {
  const {data,error,load}=useLive<AdminData>('/admin');
  const mutation=useMutation();
  const [notice,setNotice]=useState('');
  function submit(event:FormEvent<HTMLFormElement>,route:string) {
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    void mutation.run(async()=>{
      setNotice('');
      const body=Object.fromEntries(values);
      if (route==='activate') {
        const result=await api<{balance:number;added:number}>('/admin/activate',body);
        setNotice(result.added?`${result.added} SMS activés. Solde ${result.balance} SMS.`:`Référence déjà traitée. Solde ${result.balance} SMS.`);
      } else {
        await api('/admin/packs',{id:body.id,credits:Number(body.credits),priceDh:Number(body.priceDh)});
        setNotice('Pack enregistré.');
      }
      await load();
    });
  }
  if (!data) return <p role={error?'alert':'status'}>{error||'Chargement de l’administration…'}</p>;
  return <div className="field-stack">
    <section className="field-card"><h1>Administration SMS</h1><p>Fournisseur {data.provider}</p></section>
    {(error||mutation.error)&&<p className="field-error" role="alert">{error||mutation.error}</p>}
    {notice&&<p role="status">{notice}</p>}
    <div className="field-grid">
      <form className="field-card field-form" onSubmit={event=>submit(event,'activate')}>
        <h2>Activer un pack</h2>
        <label>Commerce<select name="shop" required><option value="">Choisir</option>{data.shops.filter(shop=>!shop.demo).map(shop=><option key={shop.slug} value={shop.slug}>{shop.name} · {shop.city} · {shop.sms_balance} SMS</option>)}</select></label>
        <label>Pack<select name="pack" required>{data.packs.map(pack=><option key={pack.id} value={pack.id}>{pack.credits} SMS · {pack.price_dh} DH</option>)}</select></label>
        <label>Référence du paiement hors ligne<input name="reference" required maxLength={100}/></label>
        <button disabled={mutation.busy}>Activer après paiement</button>
      </form>
      <form className="field-card field-form" onSubmit={event=>submit(event,'packs')}>
        <h2>Configurer un pack</h2>
        <label>Identifiant<input name="id" pattern="[a-z0-9\-]{1,24}" required maxLength={24}/></label>
        <label>Crédits<input name="credits" type="number" min={1} max={100000} required /></label>
        <label>Prix en DH<input name="priceDh" type="number" min={0} max={1000000} required /></label>
        <button disabled={mutation.busy}>Enregistrer le pack</button>
      </form>
    </div>
    <section className="field-card field-stack"><h2>Commerces</h2>
      {data.shops.map(shop=><p key={shop.slug}>{shop.name} · {shop.city} · {shop.sms_balance} SMS {shop.demo&&'· Démo'}</p>)}
    </section>
    <section className="field-card field-stack"><h2>Envois à vérifier</h2>
      {!data.failures.length&&<p>Aucun envoi à vérifier.</p>}
      {data.failures.map(item=><div className="field-divider" key={item.id}>
        <p>{item.slug} · {item.event} · {item.state} {item.attempt_at&&' · '+time(item.attempt_at)}</p>
        <p>Identifiant {item.id}</p>
        {item.state==='unknown'&&<form className="field-row" onSubmit={event=>{
          event.preventDefault();
          const values=new FormData(event.currentTarget);
          const state=values.get('outcome');
          void mutation.run(async()=>{
            await api('/admin/reconcile',{shop:item.slug,id:item.id,state,providerId:values.get('providerId')||undefined});
            await load();
          });
        }}>
          <label>Résultat vérifié<select name="outcome"><option value="sent">Accepté</option><option value="failed">Refusé</option></select></label>
          <label>Référence du fournisseur<input name="providerId" maxLength={200}/></label>
          <button disabled={mutation.busy}>Rapprocher</button>
        </form>}
      </div>)}
    </section>
  </div>;
}
