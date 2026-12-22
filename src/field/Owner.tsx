import { useState,type FormEvent } from 'react';
import { templates } from '../../shared/templates';
import { api } from './api';
import { NoubtechLogo,ShopMonogram } from './Brand';
import { useLive,useMutation } from './live';
import { days } from './Onboard';
import { href,time,type ProSnapshot } from './types';

export function Poster({data}:{data:ProSnapshot}) {
  const {shop}=data;
  const preset=templates[shop.template];
  const [resource,setResource]=useState('');
  const [placement,setPlacement]=useState(preset.posterPlacements[0]);
  const [lang,setLang]=useState<'auto'|'fr'|'darija'>(preset.confidential?'fr':'auto');
  const query=resource?'?resource='+encodeURIComponent(resource):'';
  const qr=`/api/pro/${shop.slug}/qr`+query;
  const path=href(shop.slug)+(resource?'?resource='+resource:'');
  const [notice,setNotice]=useState('');
  const headline=lang==='fr'
    ?(shop.mode==='nouba'?'Suivez votre tour en direct':shop.pattern==='resultat'?'Suivez votre résultat':'Soyez prévenu dès que c’est prêt')
    :lang==='darija'?(shop.mode==='nouba'?'Ma tb9ach tsenna':'Khalliha, mli twjed n3ayto lik'):preset.posterHeadline;
  const sub=lang==='fr'
    ?(shop.mode==='nouba'?'Voyez le nombre de personnes devant vous et votre créneau':shop.pattern==='resultat'?'Suivi confidentiel par code unique':'Déposez tranquillement, nous vous avertissons dès disponibilité')
    :lang==='darija'?(shop.mode==='nouba'?'Chouf ch7al ba9i 9oddamk · Daba wla men be3d':'Scan b telephonek, mli twjed youslek message'):preset.posterSub;
  const cta=lang==='fr'?'Scannez avec votre téléphone, sans application':lang==='darija'?'Scan b telephonek, bla application':preset.posterCta;
  async function copy() {
    try { await navigator.clipboard.writeText(new URL(path,location.origin).href);setNotice('Lien copié.'); }
    catch { setNotice('Copiez l’adresse depuis le lien « Page publique ».'); }
  }
  return <div className="field-poster-shell">
    <article className="field-poster">
      {shop.logo ? <img className="field-logo" src={shop.logo} alt="" /> : <ShopMonogram name={shop.name} large />}
      <div>
        <h1>{shop.name}</h1>
        <p className="field-muted">{preset.name} · {shop.city}{resource?' · '+data.resources.find(item=>item.id===resource)?.name:''}</p>
      </div>
      <div className="field-poster-bar" aria-hidden="true" />
      <p className="field-poster-headline">{headline}</p>
      <p className="field-muted">{sub}</p>
      <div className="field-poster-qr">
        <img className="field-poster-qr-img" width="300" height="300" src={qr} alt={'QR de '+shop.name} />
      </div>
      <p><strong>{cta}</strong></p>
      <p className="field-poster-url">{new URL(path,location.origin).href}</p>
      <footer className="field-poster-foot">
        <NoubtechLogo compact light />
        <span>{placement}</span>
      </footer>
    </article>
    <div className="field-card field-stack field-fit no-print">
      <h2>Affiche A4 marque blanche</h2>
      <p className="field-muted">Votre logo et votre nom apparaissent en priorité. Imprimez en A4 à hauteur des yeux.</p>
      <label>Ressource pour l’affiche<select value={resource} onChange={event=>setResource(event.target.value)}><option value="">Tout le commerce</option>{data.resources.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Emplacement<select value={placement} onChange={event=>setPlacement(event.target.value)}>{preset.posterPlacements.map(item=><option key={item} value={item}>{item}</option>)}</select></label>
      <label>Langue du texte<select value={lang} onChange={event=>setLang(event.target.value as typeof lang)}>
        <option value="auto">Automatique (métier)</option>
        <option value="fr">Français</option>
        <option value="darija">Darija</option>
      </select></label>
      <div className="field-stack">
        <button onClick={()=>window.print()}>Imprimer l’affiche A4</button>
        <a className="field-button secondary" href={qr} download={shop.slug+'-qr.png'}>Télécharger le QR</a>
        <button className="secondary" onClick={()=>void copy()}>Copier le lien public</button>
        <a className="field-button secondary" href={path}>Page publique</a>
      </div>
      {notice && <p role="status">{notice}</p>}
    </div>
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
      const skills = kind === 'resource' ? values.getAll('skills').map(String) : undefined;
      void mutation.run(async()=>{
        setSaved(false);
        await api('/pro/'+data.shop.slug+'/catalog',{
          kind,
          id:id||undefined,
          name:values.get('name'),
          ...(kind==='service'
            ? {minutes:Number(values.get('minutes'))}
            : {available:values.has('available'),skills:skills?.length ? skills : null}),
        });
        if (!id) form.reset();
        await refresh();
        setSaved(true);
      });
    }}>
      <label>Nom<input name="name" defaultValue={current?.name} maxLength={kind==='service'?60:50} required /></label>
      {kind==='service'&&<label>Durée (min)<input name="minutes" type="number" min={1} max={480} defaultValue={minutes} required /></label>}
      {kind==='resource'&&<>
        <label className="field-check"><input name="available" type="checkbox" defaultChecked={data.resources.find(item=>item.id===id)?.available!==false} /> Ressource disponible</label>
        {!!data.services.length&&<fieldset><legend>Compétences (laisser vide = tous les services)</legend><div className="field-row">
          {data.services.map(srv=><label className="field-check" key={srv.id}>
            <input name="skills" type="checkbox" value={srv.id} defaultChecked={Boolean(data.resources.find(item=>item.id===id)?.skills?.includes(srv.id))}/>{srv.name}
          </label>)}
        </div></fieldset>}
      </>}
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
    const minutes=['avg_minutes','slot_minutes','capacity','pickup_minutes','reminder_minutes','no_show_minutes','booking_reminder_minutes','delay_positions','max_delays','absent_requeue_positions','max_absences'];
    void mutation.run(async()=>{
      setSaved(false);
      await api(`/pro/${shop.slug}/settings`,{
        ...Object.fromEntries(['name','city','whatsapp','opens','closes','accent','appearance','call_policy'].map(key=>[key,fields.get(key)])),
        ...Object.fromEntries(minutes.map(key=>[key,Number(fields.get(key))])),
        days:fields.getAll('days').map(Number),logo,self_drop:fields.has('self_drop'),notify_turn:fields.has('notify_turn'),
        protect_slots:fields.has('protect_slots'),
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
      <label className="field-check"><input name="protect_slots" type="checkbox" defaultChecked={settings.protect_slots} /> Protéger les créneaux Men be3d à l’arrivée</label>
      {([
        ['avg_minutes','Durée moyenne de référence (min)',1,480],['slot_minutes','Durée des créneaux (min)',10,240],['capacity','Places par ressource et créneau',1,20],
        ['no_show_minutes','Tolérance check-in (min)',1,120],['booking_reminder_minutes','Rappel avant le créneau (min, 0 pour désactiver)',0,1440],
        ['delay_positions','Recul volontaire en cas de retard (positions)',0,20],['max_delays','Retards autorisés par ticket',0,5],
        ['absent_requeue_positions','Repositionnement après absence (positions)',0,20],['max_absences','Absences avant annulation',1,5],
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
const alertLabels:Record<string,string>={failed:'Refus fournisseur',unknown:'À rapprocher',no_balance:'Solde insuffisant',disabled:'SMS désactivés',blocked:'Fournisseur bloqué'};
const providerLabels:Record<string,string>={free:'Gratuit',configured:'Configuré',blocked:'BLOCKED'};
export function SmsBalance({data}:{data:NonNullable<ProSnapshot['sms']>}) {
  const available = data.available ?? data.balance;
  const reserved = data.reserved ?? 0;
  const costDh = ((data.costCents ?? 0) / 100).toFixed(2);
  return <section className="field-card field-stack">
    <h2>Crédits & Notifications</h2>
    <p className="field-status field-tabular">{available} crédits disponibles{reserved > 0 ? ` · ${reserved} réservés` : ''} · Suivi Web gratuit</p>
    <dl className="field-grid field-metrics">
      <div><dt>Solde brut</dt><dd className="field-tabular">{data.balance}</dd></div>
      <div><dt>Réservés</dt><dd className="field-tabular">{reserved}</dd></div>
      <div><dt>Coût cumulé</dt><dd className="field-tabular">{costDh} DH</dd></div>
    </dl>
    {data.providers && <div className="field-divider field-stack">
      <h3>État des canaux</h3>
      <p className="field-muted field-tabular">Web : {providerLabels[data.providers.web]} · Push : {providerLabels[data.providers.push]} · WhatsApp : {providerLabels[data.providers.whatsapp]} · SMS : {providerLabels[data.providers.sms]}</p>
    </div>}
    {data.alerts.map(item=><p className="field-error" key={item.state}>{alertLabels[item.state] ?? item.state} · {item.count}</p>)}
    <ul>{data.packs.map(pack=><li key={pack.id}>{pack.credits} SMS · {pack.price_dh} DH</li>)}</ul>
    <p className="field-muted">Activation par l’administration après paiement hors ligne. Aucun envoi payant sans crédit provisionné.</p>
    <h3>Historique</h3>
    {data.movements.map(item=><p className="field-tabular" key={item.kind+item.reference}>{time(item.created_at)} · {item.delta>0?'+':''}{item.delta} · {item.kind}{item.kind==='pack'?' · '+item.reference:''}</p>)}
    {data.ledger && data.ledger.length > 0 && <>
      <h3>Journal comptable prépayé</h3>
      {data.ledger.slice(0,10).map(entry=><p className="field-muted field-tabular" key={entry.id}>{time(entry.created_at)} · {entry.entry_type} · {entry.amount>0?'+':''}{entry.amount}{entry.channel?' · '+entry.channel:''} · solde {entry.balance_after} (rés. {entry.reserved_after})</p>)}
    </>}
  </section>;
}
