import { useState,type FormEvent } from 'react';
import { templates } from '../../../shared/templates';
import { api } from '../api';
import { NoubtechLogo,ShopMonogram } from '../Brand';
import { useLive,useMutation } from '../live';
import { days } from './Onboard';
import { href,time,type ProSnapshot,type Resource,type Service } from '../types';

const openStatuses=['route','present','late','called','active','deposited','waiting','soon','ready','unclaimed','reserved'];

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
      {shop.logo ? <img className="field-logo" src={shop.logo} alt="" referrerPolicy="no-referrer" /> : <ShopMonogram name={shop.name} large />}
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

function ResourceCard({
  resource,services,activeCount,reservedCount,slug,onSaved,
}:{
  resource:Resource;services:Service[];activeCount:number;reservedCount:number;slug:string;onSaved:()=>Promise<void>;
}) {
  const [editing,setEditing]=useState(false);
  const [saved,setSaved]=useState('');
  const mutation=useMutation();
  const available=resource.available!==false;
  const skillIds=resource.skills??[];
  const skillNames=skillIds.length
    ? services.filter(srv=>skillIds.includes(srv.id)).map(srv=>srv.name)
    : [];
  const qrHref=`/${slug}?resource=${encodeURIComponent(resource.id)}`;

  function toggleAvailable() {
    void mutation.run(async()=>{
      setSaved('');
      await api('/pro/'+slug+'/catalog',{
        kind:'resource',
        id:resource.id,
        name:resource.name,
        available:!available,
      });
      await onSaved();
      setSaved(!available?'Ressource rendue disponible.':'Ressource mise en pause.');
    });
  }

  function saveEdit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    const skills=values.getAll('skills').map(String);
    void mutation.run(async()=>{
      setSaved('');
      await api('/pro/'+slug+'/catalog',{
        kind:'resource',
        id:resource.id,
        name:String(values.get('name')||'').trim(),
        available:values.has('available'),
        skills:skills.length?skills:null,
      });
      await onSaved();
      setEditing(false);
      setSaved('Ressource mise à jour.');
    });
  }

  return <article className="field-card field-stack">
    <div className="field-row-between">
      <div className="field-stack-tight">
        <h3>{resource.name}</h3>
        <p className="field-muted field-meta-line field-tabular">
          <span className={available?'field-status-ok':'field-status-warn'}>{available?'Disponible':'En pause'}</span>
          {' · '}
          {activeCount} ticket(s) ouvert(s)
          {reservedCount>0&&` · ${reservedCount} résa.`}
        </p>
      </div>
      <button type="button" className={available?'secondary':''} disabled={mutation.busy} onClick={toggleAvailable}>
        {mutation.busy?'Mise à jour…':available?'Mettre en pause':'Rendre disponible'}
      </button>
    </div>
    <p className="field-muted field-meta-line">
      Compétences : {skillNames.length ? skillNames.join(' · ') : 'Tous les services'}
    </p>
    <div className="field-row">
      <button type="button" className="secondary" onClick={()=>{setEditing(value=>!value);setSaved('');}}>
        {editing?'Fermer':'Modifier & compétences'}
      </button>
      <a className="field-button secondary" href={qrHref}>Lien QR direct</a>
    </div>
    {editing&&<form className="field-inline-form field-form" onSubmit={saveEdit}>
      <label>Nom du poste ou employé<input name="name" defaultValue={resource.name} maxLength={50} required /></label>
      <label className="field-check"><input name="available" type="checkbox" defaultChecked={available} /> Ressource disponible pour de nouveaux tickets</label>
      {!!services.length&&<fieldset className="field-stack-tight">
        <legend>Compétences (laisser vide = tous les services)</legend>
        {services.map(srv=><label className="field-check" key={srv.id}>
          <input name="skills" type="checkbox" value={srv.id} defaultChecked={skillIds.includes(srv.id)} />
          <span>{srv.name}</span>
          <span className="field-muted field-meta-line field-tabular">· {srv.minutes} min</span>
        </label>)}
      </fieldset>}
      <div className="field-row">
        <button disabled={mutation.busy}>{mutation.busy?'Enregistrement…':'Enregistrer'}</button>
        <button type="button" className="secondary" onClick={()=>setEditing(false)}>Annuler</button>
      </div>
    </form>}
    {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
    {saved&&<p role="status" className="field-meta-line">{saved}</p>}
  </article>;
}

export function ResourcesManager({data,refresh}:{data:ProSnapshot;refresh:()=>Promise<void>}) {
  const mutation=useMutation();
  const [saved,setSaved]=useState('');
  const [serviceId,setServiceId]=useState('');
  const activeService=data.services.find(srv=>srv.id===serviceId);
  const availableCount=data.resources.filter(item=>item.available!==false).length;

  function addResource(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    const skills=values.getAll('skills').map(String);
    void mutation.run(async()=>{
      setSaved('');
      await api('/pro/'+data.shop.slug+'/catalog',{
        kind:'resource',
        name:String(values.get('name')||'').trim(),
        available:values.has('available'),
        skills:skills.length?skills:null,
      });
      form.reset();
      await refresh();
      setSaved('Ressource ajoutée.');
    });
  }

  function saveService(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    void mutation.run(async()=>{
      setSaved('');
      await api('/pro/'+data.shop.slug+'/catalog',{
        kind:'service',
        id:serviceId||undefined,
        name:String(values.get('name')||'').trim(),
        minutes:Number(values.get('minutes')),
      });
      if (!serviceId) form.reset();
      setServiceId('');
      await refresh();
      setSaved(serviceId?'Service mis à jour.':'Service ajouté.');
    });
  }

  return <div className="field-stack">
    <section className="field-card field-stack">
      <div className="field-row-between">
        <div>
          <h2>Ressources & compétences</h2>
          <p className="field-muted field-meta-line field-tabular">
            {availableCount} / {data.resources.length} disponible(s) · {data.services.length} prestation(s)
          </p>
        </div>
      </div>
      <p className="field-muted">
        Mettez une chaise, un poste ou un employé en pause sans fermer le commerce. Les clients et la réaffectation respectent automatiquement les compétences cochées.
      </p>
      {mutation.error&&<p className="field-error" role="alert">{mutation.error}</p>}
      {saved&&<p role="status">{saved}</p>}
    </section>

    <div className="field-grid">
      {data.resources.map(resource=>{
        const rows=data.tickets.filter(ticket=>ticket.resource_id===resource.id && openStatuses.includes(ticket.status));
        const reservedCount=rows.filter(ticket=>ticket.status==='reserved').length;
        return <ResourceCard
          key={resource.id}
          resource={resource}
          services={data.services}
          activeCount={rows.length-reservedCount}
          reservedCount={reservedCount}
          slug={data.shop.slug}
          onSaved={refresh}
        />;
      })}
    </div>

    <div className="field-grid">
      <form className="field-card field-form field-fit" onSubmit={addResource}>
        <h3>Ajouter une ressource</h3>
        <label>Nom<input name="name" maxLength={50} placeholder="Ex. Chaise 2, Poste lavage, Dr. Amine" required /></label>
        <label className="field-check"><input name="available" type="checkbox" defaultChecked /> Disponible immédiatement</label>
        {!!data.services.length&&<fieldset className="field-stack-tight">
          <legend>Compétences (laisser vide = tous les services)</legend>
          {data.services.map(srv=><label className="field-check" key={srv.id}>
            <input name="skills" type="checkbox" value={srv.id} />
            <span>{srv.name}</span>
            <span className="field-muted field-meta-line field-tabular">· {srv.minutes} min</span>
          </label>)}
        </fieldset>}
        <button disabled={mutation.busy||data.resources.length>=20}>
          {data.resources.length>=20?'Limite atteinte (20)':mutation.busy?'Ajout…':'Ajouter la ressource'}
        </button>
      </form>

      <section className="field-card field-stack field-fit">
        <h3>Prestations (durées cumulables)</h3>
        {!data.services.length&&<p className="field-muted">Aucune prestation configurée.</p>}
        <div className="field-stack-tight">
          {data.services.map(srv=><div className="field-divider field-row-between" key={srv.id}>
            <div>
              <strong>{srv.name}</strong>
              <span className="field-muted field-meta-line field-tabular"> · {srv.minutes} min</span>
            </div>
            <button type="button" className="secondary" onClick={()=>setServiceId(serviceId===srv.id?'':srv.id)}>
              {serviceId===srv.id?'Annuler':'Modifier'}
            </button>
          </div>)}
        </div>
        <form key={serviceId||'new-service'} className="field-inline-form field-form" onSubmit={saveService}>
          <p><strong>{activeService?`Modifier « ${activeService.name} »`:'Ajouter une prestation'}</strong></p>
          <label>Nom<input name="name" defaultValue={activeService?.name} maxLength={60} required /></label>
          <label>Durée (min)<input name="minutes" type="number" min={1} max={480} defaultValue={activeService?.minutes ?? data.settings?.avg_minutes ?? 25} required /></label>
          <div className="field-row">
            <button disabled={mutation.busy||(!serviceId&&data.services.length>=20)}>
              {mutation.busy?'Enregistrement…':serviceId?'Enregistrer':'Ajouter la prestation'}
            </button>
            {serviceId&&<button type="button" className="secondary" onClick={()=>setServiceId('')}>Annuler</button>}
          </div>
        </form>
      </section>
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
      <button disabled={mutation.busy||!id&&items.length>=20}>{mutation.busy?'Enregistrement…':id?'Enregistrer':'Ajouter au catalogue'}</button>
    </form>
  </section>;
}

export function ShopSettings({data,refresh}:{data:ProSnapshot;refresh:()=>Promise<void>}) {
  const {shop,settings}=data;
  const [logo,setLogo]=useState(shop.logo);
  const [fileError,setFileError]=useState('');
  const [saved,setSaved]=useState(false);
  const [localError,setLocalError]=useState('');
  const [modules,setModules]=useState({
    nouba:Boolean(settings?.nouba_enabled),
    wajed:Boolean(settings?.wajed_enabled),
    reviews:Boolean(settings?.reviews_enabled),
  });
  const mutation=useMutation();
  const advertising=useMutation();
  const [adSaved,setAdSaved]=useState(false);
  const {data:ad,load:reloadAd} = useLive<{ad?:{title:string;body:string};enabled:boolean;blocked?:boolean;reason?:string}>(`/pro/${shop.slug}/advertisement`);
  if (!settings) return null;

  const activeModuleNames=[
    modules.nouba?'Nouba':null,
    modules.wajed?'Wajed':null,
    modules.reviews?'Avis Daba':null,
  ].filter(Boolean);

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError('');
    const fields=new FormData(event.currentTarget);
    const opens=String(fields.get('opens')||'');
    const closes=String(fields.get('closes')||'');
    if (opens && closes && opens >= closes) {
      setLocalError('L’heure de fermeture doit suivre l’heure d’ouverture.');
      return;
    }
    const minutes=['avg_minutes','slot_minutes','capacity','pickup_minutes','reminder_minutes','no_show_minutes','booking_reminder_minutes','delay_positions','max_delays','absent_requeue_positions','max_absences'];
    void mutation.run(async()=>{
      setSaved(false);
      await api(`/pro/${shop.slug}/settings`,{
        ...Object.fromEntries(['name','city','whatsapp','opens','closes','accent','appearance','call_policy'].map(key=>[key,fields.get(key)])),
        ...Object.fromEntries(minutes.map(key=>[key,Number(fields.get(key))])),
        days:fields.getAll('days').map(Number),logo,self_drop:fields.has('self_drop'),notify_turn:fields.has('notify_turn'),
        protect_slots:fields.has('protect_slots'),
        nouba_enabled:fields.has('nouba_enabled'),
        wajed_enabled:fields.has('wajed_enabled'),
        reviews_enabled:fields.has('reviews_enabled'),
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

  return <div className="field-grid-2">
    <form className="field-card field-stack" onSubmit={submit}>
      <div>
        <h2>Réglages du commerce</h2>
        <p className="field-muted field-meta-line">
          {shop.plan==='premium'?'Offre Premium · sans publicité':'Offre gratuite'} · Modules actifs : {activeModuleNames.length?activeModuleNames.join(' + '):'Aucun'}
        </p>
      </div>

      <fieldset className="field-stack-tight">
        <legend>Modules actifs</legend>
        <label className="field-check"><input name="nouba_enabled" type="checkbox" checked={modules.nouba} onChange={event=>setModules(m=>({...m,nouba:event.target.checked}))} /> Nouba · File d’attente et créneaux</label>
        <label className="field-check"><input name="wajed_enabled" type="checkbox" checked={modules.wajed} onChange={event=>setModules(m=>({...m,wajed:event.target.checked}))} /> Wajed · Dépôt et retrait par code</label>
        <label className="field-check"><input name="reviews_enabled" type="checkbox" checked={modules.reviews} onChange={event=>setModules(m=>({...m,reviews:event.target.checked}))} /> Avis Daba · Collecte d’avis Google</label>
        {!modules.nouba&&!modules.wajed&&!modules.reviews&&<p className="field-error" role="alert">Activez au moins un module pour recevoir des clients.</p>}
        {!modules.nouba&&!modules.wajed&&modules.reviews&&<p className="field-muted field-meta-line">Mode Avis Daba seul actif.</p>}
      </fieldset>

      <div className="field-divider field-stack">
        <h3>Identité & marque blanche</h3>
        <div className="field-form-grid">
          <label>Nom<input name="name" defaultValue={shop.name} required maxLength={80}/></label>
          <label>Ville<input name="city" defaultValue={shop.city} required maxLength={80}/></label>
          <label>WhatsApp public<input name="whatsapp" defaultValue={shop.whatsapp} required type="tel"/></label>
          <label>Palette<select name="accent" defaultValue={shop.accent}><option value="indigo">Indigo Pop</option><option value="azur">Azur</option><option value="ocean">Océan</option><option value="prune">Prune</option></select></label>
          <label>Apparence<select name="appearance" defaultValue={shop.appearance}><option value="soft">Soft</option><option value="flat">Flat</option><option value="bento">Bento</option></select></label>
        </div>
        <label>Logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>upload(event.target.files?.[0])}/></label>
        {logo && <div className="field-row"><img className="field-logo" src={logo} alt="Aperçu du logo" referrerPolicy="no-referrer"/><button type="button" className="secondary" onClick={()=>setLogo(null)}>Retirer le logo</button></div>}
        {fileError && <p className="field-error" role="alert">{fileError}</p>}
      </div>

      <div className="field-divider field-stack">
        <h3>Horaires & jours d’ouverture</h3>
        <div className="field-form-grid">
          <label>Ouverture<input type="time" name="opens" defaultValue={settings.opens} required /></label>
          <label>Fermeture<input type="time" name="closes" defaultValue={settings.closes} required /></label>
        </div>
        <fieldset><legend>Jours d’ouverture</legend><div className="field-row">{days.map((day,i)=><label className="field-check" key={day}><input name="days" type="checkbox" value={i} defaultChecked={settings.days.includes(i)}/>{day}</label>)}</div></fieldset>
      </div>

      <div className="field-divider field-stack">
        <h3>File Nouba, créneaux, retards & absences</h3>
        <label>Appel Nouba<select name="call_policy" defaultValue={settings.call_policy}><option value="present">Appeler le prochain présent</option><option value="confirm">Demander confirmation si le prochain est en route</option></select></label>
        <label className="field-check"><input name="notify_turn" type="checkbox" defaultChecked={settings.notify_turn} /> SMS « C’est votre tour »</label>
        <label className="field-check"><input name="protect_slots" type="checkbox" defaultChecked={settings.protect_slots} /> Protéger les créneaux Men be3d à l’arrivée</label>
        <div className="field-form-grid">
          {([
            ['avg_minutes','Durée moyenne (min)',1,480],['slot_minutes','Durée des créneaux (min)',10,240],
            ['capacity','Places par ressource / créneau',1,20],['no_show_minutes','Tolérance check-in (min)',1,120],
            ['booking_reminder_minutes','Rappel avant créneau (min, 0 = off)',0,1440],
            ['delay_positions','Recul en cas de retard (positions)',0,20],['max_delays','Retards autorisés par ticket',0,5],
            ['absent_requeue_positions','Repositionnement après absence',0,20],['max_absences','Absences avant annulation',1,5],
          ] as const).map(([key,title,min,max])=><label key={key}>{title}<input type="number" name={key} min={min} max={max} defaultValue={settings[key]} required /></label>)}
        </div>
      </div>

      <div className="field-divider field-stack">
        <h3>Dépôts Wajed & retraits</h3>
        <label className="field-check"><input name="self_drop" type="checkbox" defaultChecked={settings.self_drop} /> Auto-dépôt Wajed par QR client</label>
        <div className="field-form-grid">
          {([
            ['pickup_minutes','Fenêtre de retrait (min)',10,10080],
            ['reminder_minutes','Délai de rappel retrait (min)',1,10080],
          ] as const).map(([key,title,min,max])=><label key={key}>{title}<input type="number" name={key} min={min} max={max} defaultValue={settings[key]} required /></label>)}
        </div>
      </div>

      {(localError || mutation.error) && <p role="alert" className="field-error">{localError || mutation.error}</p>}
      {saved && <p role="status">Réglages enregistrés.</p>}
      <div><button disabled={mutation.busy}>{mutation.busy?'Enregistrement…':'Enregistrer les réglages'}</button></div>
    </form>

    <div className="field-stack">
      <Catalog data={data} refresh={refresh}/>
      {ad && (ad.blocked ? <section className="field-card field-stack field-fit">
        <h2>Publicité locale</h2>
        <p className="field-muted">Offre premium — publicité interdite et désactivée sur la page client.</p>
      </section> : <form className="field-card field-form field-fit" onSubmit={event=>{
        event.preventDefault();
        const values=new FormData(event.currentTarget);
        void advertising.run(async()=>{
          setAdSaved(false);
          await api(`/pro/${shop.slug}/advertisement`,{enabled:values.has('enabled'),title:values.get('title'),body:values.get('body')});
          await reloadAd();
          setAdSaved(true);
        });
      }}>
        <h2>Publicité locale</h2>
        <label>Titre<input name="title" maxLength={80} defaultValue={ad.ad?.title} required /></label>
        <label>Texte<input name="body" maxLength={240} defaultValue={ad.ad?.body} required /></label>
        <label className="field-check"><input name="enabled" type="checkbox" defaultChecked={ad.enabled}/> Publier sur la page client</label>
        {advertising.error && <p role="alert" className="field-error">{advertising.error}</p>}
        {adSaved && <p role="status">Publicité enregistrée.</p>}
        <button disabled={advertising.busy}>{advertising.busy?'Enregistrement…':'Enregistrer la publicité'}</button>
      </form>)}
    </div>
  </div>;
}

type Stats = {days:{day:string;tickets:number}[];ready:number;average_ready_minutes:number|null;unclaimed:number;bookings_honored:number;sent:number;scans:number};
export function Stats({slug}:{slug:string}) {
  const {data,error,load}=useLive<Stats>(`/pro/${slug}/stats`);
  if (!data) {
    if (error) return <p role="alert" className="field-error">{error} <button type="button" className="secondary" onClick={()=>void load()}>Réessayer</button></p>;
    return <section className="field-card field-stack" role="status" aria-busy="true">
      <span className="field-skeleton field-skeleton-title" />
      <span className="field-skeleton field-skeleton-block" />
    </section>;
  }
  const maxDay=Math.max(1,...data.days.map(day=>day.tickets));
  return <section className="field-card field-stack">
    <h2>Statistiques · 30 derniers jours</h2>
    <dl className="field-grid field-metrics">
      <div><dt>Ouvertures par QR</dt><dd>{data.scans}</dd></div>
      <div><dt>SMS acceptés</dt><dd>{data.sent}</dd></div>
      <div><dt>Dépôts prêts</dt><dd>{data.ready}</dd></div>
      <div><dt>Dépôt vers prêt</dt><dd>{data.average_ready_minutes===null?'—':data.average_ready_minutes+' min'}</dd></div>
      <div><dt>Non récupérés</dt><dd>{data.unclaimed}</dd></div>
      <div><dt>Réservations honorées</dt><dd>{data.bookings_honored}</dd></div>
    </dl>
    <div className="field-divider field-stack">
      <h3>Tickets par jour</h3>
      {data.days.length ? <ul className="field-bar-list">
        {data.days.slice(0,14).map(day=><li className="field-bar-row" key={day.day}>
          <span className="field-tabular field-bar-label">{day.day}</span>
          <span className="field-bar-track" aria-hidden="true">
            <span className="field-bar-fill" style={{width:`${Math.round((day.tickets/maxDay)*100)}%`}} />
          </span>
          <strong className="field-tabular field-bar-value">{day.tickets}</strong>
        </li>)}
      </ul> : <p className="field-muted">Aucun ticket sur cette période.</p>}
    </div>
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
    <div className="field-divider field-stack">
      <h3>Packs prépayés</h3>
      <ul>{data.packs.map(pack=><li className="field-tabular" key={pack.id}>{pack.credits} SMS · {pack.price_dh} DH</li>)}</ul>
      <p className="field-muted">Activation par l’administration après paiement hors ligne. Aucun envoi payant sans crédit provisionné.</p>
    </div>
    <div className="field-divider field-stack">
      <h3>Historique</h3>
      {!data.movements.length&&<p className="field-muted">Aucun mouvement pour le moment.</p>}
      {data.movements.map(item=><p className="field-tabular field-meta-line" key={item.kind+item.reference}>{time(item.created_at)} · {item.delta>0?'+':''}{item.delta} · {item.kind}{item.kind==='pack'?' · '+item.reference:''}</p>)}
    </div>
    {data.ledger && data.ledger.length > 0 && <div className="field-divider field-stack">
      <h3>Journal comptable prépayé</h3>
      {data.ledger.slice(0,10).map(entry=><p className="field-muted field-tabular field-meta-line" key={entry.id}>{time(entry.created_at)} · {entry.entry_type} · {entry.amount>0?'+':''}{entry.amount}{entry.channel?' · '+entry.channel:''} · solde {entry.balance_after} (rés. {entry.reserved_after})</p>)}
    </div>}
  </section>;
}
