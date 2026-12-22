import { useState,type FormEvent } from 'react';
import { api } from './api';
import { useLive,useMutation } from './live';
import { time,type Pack } from './types';

type Providers={web:'free';push:'configured'|'blocked';whatsapp:'configured'|'blocked';sms:'configured'|'blocked'};
type IntentFailure={id:string;slug:string;event_type:string;target_channel:string;state:string;reserved_credits:number;simulated:boolean;last_error:string|null;updated_at:string};
type LedgerTotals={topup:number;reserve:number;capture:number;release:number;adjust:number;total_cost_cents:number};
type LedgerEntry={id:string;slug?:string;entry_type:string;amount:number;balance_after:number;reserved_after:number;channel:string|null;reference:string;created_at:string};
type AdminData={provider:string;providers?:Providers;shops:{slug:string;name:string;city:string;sms_balance:number;sms_reserved?:number;demo:boolean}[];packs:Pack[];
  failures:{id:string;slug:string;event:string;state:string;attempt_at:string|null}[];
  intentFailures?:IntentFailure[];
  ledger?:{totals:LedgerTotals;recent:LedgerEntry[]}};

const channelLabel:Record<string,string>={free:'Gratuit',configured:'Configuré',blocked:'BLOCKED'};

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
      } else if (route==='adjust') {
        const result=await api<{balance:number;reserved:number;applied:boolean}>('/admin/ledger/adjust',{
          shop:body.shop,delta:Number(body.delta),reason:body.reason,reference:body.reference,
        });
        setNotice(result.applied?`Ajustement appliqué. Solde ${result.balance} (réservés ${result.reserved}).`:`Référence déjà appliquée. Solde ${result.balance}.`);
      } else {
        await api('/admin/packs',{id:body.id,credits:Number(body.credits),priceDh:Number(body.priceDh)});
        setNotice('Pack enregistré.');
      }
      await load();
    });
  }
  if (!data) return <p role={error?'alert':'status'}>{error||'Chargement de l’administration…'}</p>;
  const totals=data.ledger?.totals;
  const costDh=totals?(totals.total_cost_cents/100).toFixed(2):'0.00';
  return <div className="field-stack">
    <section className="field-card field-stack">
      <div>
        <h1>Administration SMS & Freemium</h1>
        <p className="field-muted">Fournisseur SMS : {data.provider}</p>
        {data.providers && <p className="field-muted field-tabular">
          Web : {channelLabel[data.providers.web]} · Push : {channelLabel[data.providers.push]} · WhatsApp : {channelLabel[data.providers.whatsapp]} · SMS : {channelLabel[data.providers.sms]}
        </p>}
      </div>
      <dl className="field-grid field-metrics">
        <div><dt>Commerces</dt><dd>{data.shops.length}</dd></div>
        <div><dt>Packs disponibles</dt><dd>{data.packs.length}</dd></div>
        <div><dt>Envois à vérifier</dt><dd>{data.failures.length + (data.intentFailures?.length ?? 0)}</dd></div>
        <div><dt>Coût capturé</dt><dd className="field-tabular">{costDh} DH</dd></div>
      </dl>
    </section>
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
      <form className="field-card field-form" onSubmit={event=>submit(event,'adjust')}>
        <h2>Ajustement comptable</h2>
        <label>Commerce<select name="shop" required><option value="">Choisir</option>{data.shops.map(shop=><option key={shop.slug} value={shop.slug}>{shop.name} · {shop.sms_balance} (rés. {shop.sms_reserved ?? 0})</option>)}</select></label>
        <label>Delta (entier non nul)<input name="delta" type="number" required /></label>
        <label>Motif<input name="reason" required maxLength={180}/></label>
        <label>Référence unique<input name="reference" required maxLength={100}/></label>
        <button disabled={mutation.busy}>Appliquer l’ajustement</button>
      </form>
    </div>
    <section className="field-card field-stack"><h2>Commerces</h2>
      {data.shops.map(shop=><p className="field-divider field-tabular" key={shop.slug}><strong>{shop.name}</strong> · {shop.city} · {shop.sms_balance} SMS{shop.sms_reserved?` (${shop.sms_reserved} rés.)`:''}{shop.demo?' · Démo':''}</p>)}
    </section>
    {totals && <section className="field-card field-stack">
      <h2>Compteur & journal prépayé</h2>
      <p className="field-muted field-tabular">Topup +{totals.topup} · Reserve {totals.reserve} · Capture {totals.capture} · Release {totals.release} · Adjust {totals.adjust>0?'+':''}{totals.adjust}</p>
      {(data.ledger?.recent ?? []).slice(0,15).map(entry=><p className="field-divider field-tabular" key={entry.id}>
        {time(entry.created_at)} · <strong>{entry.slug ?? ''}</strong> · {entry.entry_type} · {entry.amount>0?'+':''}{entry.amount}{entry.channel?' · '+entry.channel:''} · solde {entry.balance_after} (rés. {entry.reserved_after})
      </p>)}
    </section>}
    {data.intentFailures && data.intentFailures.length > 0 && <section className="field-card field-stack"><h2>Notifications outbox à vérifier</h2>
      {data.intentFailures.map(item=><div className="field-divider field-stack" key={item.id}>
        <p className="field-tabular"><strong>{item.slug}</strong> · {item.event_type} · {item.target_channel} · {item.state}{item.simulated?' · SIMULÉ':''} · {time(item.updated_at)}</p>
        {item.last_error && <p className="field-muted">{item.last_error}</p>}
        {item.state==='unknown'&&<form className="field-row" onSubmit={event=>{
          event.preventDefault();
          const values=new FormData(event.currentTarget);
          void mutation.run(async()=>{
            await api('/admin/reconcile-intent',{shop:item.slug,id:item.id,state:values.get('outcome'),providerId:values.get('providerId')||undefined});
            await load();
          });
        }}>
          <label>Résultat vérifié<select name="outcome"><option value="sent">Accepté</option><option value="delivered">Livré</option><option value="failed">Refusé</option></select></label>
          <label>Référence fournisseur<input name="providerId" maxLength={200}/></label>
          <button disabled={mutation.busy}>Rapprocher</button>
        </form>}
      </div>)}
    </section>}
    <section className="field-card field-stack"><h2>Envois à vérifier</h2>
      {!data.failures.length&&<p className="field-muted">Aucun envoi à vérifier.</p>}
      {data.failures.map(item=><div className="field-divider field-stack" key={item.id}>
        <p className="field-tabular"><strong>{item.slug}</strong> · {item.event} · {item.state}{item.attempt_at?' · '+time(item.attempt_at):''}</p>
        <p className="field-muted">Identifiant {item.id}</p>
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
