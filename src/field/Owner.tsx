import { useState,type FormEvent } from 'react';
import { templates } from '../../shared/templates';
import { api } from './api';
import { useLive,useMutation } from './live';
import { days } from './Onboard';
import { href,time,type ProSnapshot } from './types';

export function Poster({data}:{data:ProSnapshot}) {
  const {shop}=data;
  const [resource,setResource]=useState('');
  const query=resource?'?resource='+encodeURIComponent(resource):'';
  const qr=`/api/pro/${shop.slug}/qr`+query;
  const path=href(shop.slug)+(resource?'?resource='+resource:'');
  const [notice,setNotice]=useState('');
  async function copy() {
    try { await navigator.clipboard.writeText(new URL(path,location.origin).href);setNotice('Lien copié.'); }
    catch { setNotice('Copiez l’adresse depuis le lien « Page publique ».'); }
  }
  return <div className="field-stack">
    <div className="field-card field-row no-print">
      <label>Ressource pour l’affiche<select value={resource} onChange={event=>setResource(event.target.value)}><option value="">Tout le commerce</option>{data.resources.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <button onClick={()=>window.print()}>Imprimer l’affiche A4</button>
      <a className="field-button secondary" href={qr} download={shop.slug+'-qr.png'}>Télécharger le QR</a>
      <button className="secondary" onClick={()=>void copy()}>Copier le lien public</button>
      <a className="field-button secondary" href={path}>Page publique</a>
      {notice && <p role="status">{notice}</p>}
    </div>
    <article className="field-card field-poster">
      {shop.logo && <img className="field-logo" src={shop.logo} alt="" />}
      <h1>{shop.name}</h1>
      {resource && <h2>{data.resources.find(item=>item.id===resource)?.name}</h2>}
      <p>{templates[shop.template].poster}</p>
      <img width="300" height="300" src={qr} alt={'QR de '+shop.name} />
      <p>{new URL(path,location.origin).href}</p>
      <small>Propulsé par Noubtech.ma</small>
    </article>
  </div>;
}
function Catalog({data,refresh}:{data:ProSnapshot;refresh:()=>Promise<void>}) {
  const [kind,setKind]=useState<'resource'|'service'>('service');
  const [id,setId]=useState('');
  const [saved,setSaved]=useState(false);
  const mutation=useMutation();
  const items=kind==='service'?data.services:data.resources;
  const current=items.find(item=>item.id===id);
  const minutes=data.services.find(item=>item.id===id)?.minutes ?? data.settings?.avg_minutes ?? 25;
  return <section className="field-card field-form field-fit">
    <h2>Services et ressources</h2>
    <label>Type<select value={kind} onChange={event=>{setKind(event.target.value as typeof kind);setId('');setSaved(false);}}>
      <option value="service">Service</option><option value="resource">Ressource</option>
    </select></label>
    <label>Élément<select value={id} onChange={event=>{setId(event.target.value);setSaved(false);}}>
      <option value="">Ajouter</option>{items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <form key={kind+id} className="field-form" onSubmit={event=>{
      event.preventDefault();
      const form=event.currentTarget;
      const values=new FormData(form);
      void mutation.run(async()=>{
        setSaved(false);
        await api('/pro/'+data.shop.slug+'/catalog',{kind,id:id||undefined,name:values.get('name'),minutes:Number(values.get('minutes'))});
        if (!id) form.reset();
        await refresh();
        setSaved(true);
      });
    }}>
      <label>Nom<input name="name" defaultValue={current?.name} maxLength={kind==='service'?60:50} required /></label>
      {kind==='service'&&<label>Durée (min)<input name="minutes" type="number" min={1} max={480} defaultValue={minutes} required /></label>}
      {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
      {saved&&<p role="status">Catalogue mis à jour.</p>}
      <button disabled={mutation.busy||!id&&items.length>=20}>{id?'Enregistrer':'Ajouter au catalogue'}</button>
    </form>
  </section>;
}
export function ShopSettings({data,refresh}:{data:ProSnapshot;refresh:()=>Promise<void>}) {
  const {shop,settings}=data;
  const [logo,setLogo]=useState(shop.logo);
  const [fileError,setFileError]=useState('');
  const [saved,setSaved]=useState(false);
  const mutation=useMutation();
  const advertising=useMutation();
  const {data:ad} = useLive<{ad?:{title:string;body:string};enabled:boolean}>(`/pro/${shop.slug}/advertisement`);
  if (!settings) return null;
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    const minutes=['avg_minutes','slot_minutes','capacity','pickup_minutes','reminder_minutes','no_show_minutes','booking_reminder_minutes'];
    void mutation.run(async()=>{
      setSaved(false);
      await api(`/pro/${shop.slug}/settings`,{
        ...Object.fromEntries(['name','city','whatsapp','opens','closes','accent','appearance','call_policy'].map(key=>[key,fields.get(key)])),
        ...Object.fromEntries(minutes.map(key=>[key,Number(fields.get(key))])),
        days:fields.getAll('days').map(Number),logo,self_drop:fields.has('self_drop'),notify_turn:fields.has('notify_turn'),
      });
      await refresh();
      setSaved(true);
    });
  }
  function upload(file?:File) {
    setFileError('');
    if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>320_000) {
      setFileError('Choisissez une image PNG, JPEG ou WebP de 320 Ko maximum.');
      return;
    }
    const reader = new FileReader();
    reader.onload=()=>setLogo(String(reader.result));
    reader.onerror=()=>setFileError('L’image ne peut pas être lue.');
    reader.readAsDataURL(file);
  }
  return <div className="field-grid">
    <form className="field-card field-form" onSubmit={submit}>
      <h2>Réglages du commerce</h2>
      <label>Nom<input name="name" defaultValue={shop.name} required maxLength={80}/></label>
      <label>Ville<input name="city" defaultValue={shop.city} required maxLength={80}/></label>
      <label>WhatsApp public<input name="whatsapp" defaultValue={shop.whatsapp} required type="tel"/></label>
      <label>Logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>upload(event.target.files?.[0])}/></label>
      {logo && <div className="field-row"><img className="field-logo" src={logo} alt="Aperçu du logo"/><button type="button" className="secondary" onClick={()=>setLogo(null)}>Retirer le logo</button></div>}
      {fileError && <p className="field-error" role="alert">{fileError}</p>}
      <label>Palette<select name="accent" defaultValue={shop.accent}><option value="indigo">Indigo Pop</option><option value="azur">Azur</option><option value="ocean">Océan</option><option value="prune">Prune</option></select></label>
      <label>Apparence<select name="appearance" defaultValue={shop.appearance}><option value="soft">Soft</option><option value="flat">Flat</option><option value="bento">Bento</option></select></label>
      <div className="field-row"><label>Ouverture<input type="time" name="opens" defaultValue={settings.opens} required /></label><label>Fermeture<input type="time" name="closes" defaultValue={settings.closes} required /></label></div>
      <fieldset><legend>Jours d’ouverture</legend><div className="field-row">{days.map((day,i)=><label className="field-check" key={day}><input name="days" type="checkbox" value={i} defaultChecked={settings.days.includes(i)}/>{day}</label>)}</div></fieldset>
      <label>Appel Nouba<select name="call_policy" defaultValue={settings.call_policy}><option value="present">Appeler le prochain présent</option><option value="confirm">Demander confirmation si le prochain est en route</option></select></label>
      <label className="field-check"><input name="self_drop" type="checkbox" defaultChecked={settings.self_drop} /> Auto-dépôt Wajed</label>
      <label className="field-check"><input name="notify_turn" type="checkbox" defaultChecked={settings.notify_turn} /> SMS « C’est votre tour »</label>
      {([
        ['avg_minutes','Durée moyenne de référence (min)',1,480],['slot_minutes','Durée des créneaux (min)',10,240],['capacity','Places par ressource et créneau',1,20],
        ['no_show_minutes','Tolérance check-in (min)',1,120],['booking_reminder_minutes','Rappel avant le créneau (min, 0 pour désactiver)',0,1440],
        ['pickup_minutes','Fenêtre de retrait (min)',10,10080],['reminder_minutes','Délai de rappel retrait (min)',1,10080],
      ] as const).map(([key,title,min,max])=><label key={key}>{title}<input type="number" name={key} min={min} max={max} defaultValue={settings[key]} required /></label>)}
      {mutation.error && <p role="alert" className="field-error">{mutation.error}</p>}
      {saved && <p role="status">Réglages enregistrés.</p>}
      <button disabled={mutation.busy}>Enregistrer les réglages</button>
    </form>
    <Catalog data={data} refresh={refresh}/>
    {ad && <form className="field-card field-form field-fit" onSubmit={event=>{
      event.preventDefault();
      const values=new FormData(event.currentTarget);
      void advertising.run(async()=>{
        await api(`/pro/${shop.slug}/advertisement`,{enabled:values.has('enabled'),title:values.get('title'),body:values.get('body')});
        setSaved(true);
      });
    }}>
      <h2>Publicité locale</h2>
      <label>Titre<input name="title" maxLength={80} defaultValue={ad.ad?.title} required /></label>
      <label>Texte<input name="body" maxLength={240} defaultValue={ad.ad?.body} required /></label>
      <label className="field-check"><input name="enabled" type="checkbox" defaultChecked={ad.enabled}/> Publier sur la page client</label>
      {advertising.error && <p role="alert" className="field-error">{advertising.error}</p>}
      <button disabled={advertising.busy}>Enregistrer la publicité</button>
    </form>}
  </div>;
}
type Stats = {days:{day:string;tickets:number}[];ready:number;average_ready_minutes:number|null;unclaimed:number;bookings_honored:number;sent:number;scans:number};
export function Stats({slug}:{slug:string}) {
  const {data,error}=useLive<Stats>(`/pro/${slug}/stats`);
  if (!data) return <p role={error?'alert':'status'}>{error || 'Chargement des statistiques…'}</p>;
  return <section className="field-card field-stack"><h2>30 derniers jours</h2>
    <dl className="field-grid field-metrics">
      <div><dt>Ouvertures par QR</dt><dd>{data.scans}</dd></div>
      <div><dt>SMS acceptés</dt><dd>{data.sent}</dd></div>
      <div><dt>Dépôts prêts</dt><dd>{data.ready}</dd></div>
      <div><dt>Dépôt vers prêt</dt><dd>{data.average_ready_minutes===null?'—':data.average_ready_minutes+' min'}</dd></div>
      <div><dt>Non récupérés</dt><dd>{data.unclaimed}</dd></div>
      <div><dt>Réservations honorées</dt><dd>{data.bookings_honored}</dd></div>
    </dl>
    <h3>Tickets par jour</h3>
    {data.days.length?<ul>{data.days.map(day=><li key={day.day}>{day.day} · {day.tickets}</li>)}</ul>:<p>Aucun ticket sur cette période.</p>}
  </section>;
}
const alertLabels:Record<string,string>={failed:'Refus fournisseur',unknown:'À rapprocher',no_balance:'Solde insuffisant',disabled:'SMS désactivés'};
export function SmsBalance({data}:{data:NonNullable<ProSnapshot['sms']>}) {
  return <section className="field-card field-stack">
    <h2>Crédits SMS</h2><p className="field-status">{data.balance} SMS disponibles</p>
    {data.alerts.map(item=><p className="field-error" key={item.state}>{alertLabels[item.state]} · {item.count}</p>)}
    <ul>{data.packs.map(pack=><li key={pack.id}>{pack.credits} SMS · {pack.price_dh} DH</li>)}</ul>
    <p>Activation par l’administration après paiement hors ligne.</p>
    <h3>Historique</h3>
    {data.movements.map(item=><p key={item.kind+item.reference}>{time(item.created_at)} · {item.delta>0?'+':''}{item.delta} · {item.kind}{item.kind==='pack'?' · '+item.reference:''}</p>)}
  </section>;
}
