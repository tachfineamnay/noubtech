import { t } from '../lang';
import { useState,type FormEvent } from 'react';
import { templates } from '../../../shared/templates';
import { api } from '../api';
import { NoubtechLogo,ShopMonogram } from '../Brand';
import { useLive,useMutation } from '../live';
import { days } from './Onboard';
import { href,ledgerLabels,plural,time,type ProSnapshot,type Resource,type Service } from '../types';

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
    ?(shop.mode==='nouba'?t('Suivez votre tour en direct'):shop.pattern==='resultat'?t('Suivez votre résultat'):t('Soyez prévenu dès que c’est prêt'))
    :lang==='darija'?(shop.mode==='nouba'?t('Ma tb9ach tsenna'):t('Khalliha, mli twjed n3ayto lik')):preset.posterHeadline;
  const sub=lang==='fr'
    ?(shop.mode==='nouba'?t('Voyez le nombre de personnes devant vous et votre créneau'):shop.pattern==='resultat'?t('Suivi confidentiel par code unique'):t('Déposez tranquillement, nous vous avertissons dès disponibilité'))
    :lang==='darija'?(shop.mode==='nouba'?t('Chouf ch7al ba9i 9oddamk · Daba wla men be3d'):t('Scan b telephonek, mli twjed youslek message')):preset.posterSub;
  const cta=lang==='fr'?t('Scannez avec votre téléphone, sans application'):lang==='darija'?t('Scan b telephonek, bla application'):preset.posterCta;
  async function copy() {
    try { await navigator.clipboard.writeText(new URL(path,location.origin).href);setNotice(t('Lien copié.')); }
    catch { setNotice(t('Copiez l’adresse depuis le lien « Voir la page client ».')); }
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
      <h2>{t('Votre affiche A4')}</h2>
      <p className="field-muted">{t('Imprimez-la et placez-la à hauteur des yeux, là où vos clients arrivent.')}</p>
      <label>{t('Ressource pour l’affiche')}<select value={resource} onChange={event=>setResource(event.target.value)}><option value="">{t('Tout le commerce')}</option>{data.resources.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>{t('Emplacement')}<select value={placement} onChange={event=>setPlacement(event.target.value)}>{preset.posterPlacements.map(item=><option key={item} value={item}>{item}</option>)}</select></label>
      <label>{t('Langue du texte')}<select value={lang} onChange={event=>setLang(event.target.value as typeof lang)}>
        <option value="auto">{t('Automatique (métier)')}</option>
        <option value="fr">{t('Français')}</option>
        <option value="darija">{t('Darija')}</option>
      </select></label>
      <div className="field-stack">
        <button onClick={()=>window.print()}>{t('Imprimer l’affiche A4')}</button>
        <a className="field-button secondary" href={qr} download={shop.slug+'-qr.png'}>{t('Télécharger le QR')}</a>
        <button className="secondary" onClick={()=>void copy()}>{t('Copier le lien public')}</button>
        <a className="field-button secondary" href={path}>{t('Voir la page client')}</a>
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
      setSaved(!available?t('Ressource rendue disponible.'):t('Ressource mise en pause.'));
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
      setSaved(t('Ressource mise à jour.'));
    });
  }

  return <article className="field-card field-stack">
    <div className="field-row-between">
      <div className="field-stack-tight">
        <h3>{resource.name}</h3>
        <p className="field-muted field-meta-line field-tabular">
          <span className={available?'field-status-ok':'field-status-warn'}>{available?t('Disponible'):t('En pause')}</span>
          {', '}{plural(activeCount,t('ticket ouvert'),t('tickets ouverts'))}{reservedCount>0&&`, ${plural(reservedCount,t('réservation'))}`}
        </p>
      </div>
      <button type="button" className={available?'secondary':''} disabled={mutation.busy} onClick={toggleAvailable}>
        {mutation.busy?t('Mise à jour…'):available?t('Mettre en pause'):t('Rendre disponible')}
      </button>
    </div>
    <p className="field-muted field-meta-line">
      {skillNames.length ? t('Fait : ')+skillNames.join(', ') : t('Fait tous les services')}
    </p>
    <div className="field-row">
      <button type="button" className="secondary" onClick={()=>{setEditing(value=>!value);setSaved('');}}>
        {editing?t('Fermer'):t('Modifier')}
      </button>
      <a className="field-button secondary" href={qrHref}>{t('Voir sa page client')}</a>
    </div>
    {editing&&<form className="field-inline-form field-form" onSubmit={saveEdit}>
      <label>{t('Nom du poste ou employé')}<input name="name" defaultValue={resource.name} maxLength={50} required /></label>
      <label className="field-check"><input name="available" type="checkbox" defaultChecked={available} />{' '}{t('Ressource disponible pour de nouveaux tickets')}</label>
      {!!services.length&&<fieldset className="field-stack-tight">
        <legend>{t('Services assurés (rien de coché = tous)')}</legend>
        {services.map(srv=><label className="field-check" key={srv.id}>
          <input name="skills" type="checkbox" value={srv.id} defaultChecked={skillIds.includes(srv.id)} />
          <span>{srv.name}</span>
          <span className="field-muted field-meta-line field-tabular">{t('{v1} min', { v1: srv.minutes })}</span>
        </label>)}
      </fieldset>}
      <div className="field-row">
        <button disabled={mutation.busy}>{mutation.busy?t('Enregistrement…'):t('Enregistrer')}</button>
        <button type="button" className="secondary" onClick={()=>setEditing(false)}>{t('Annuler')}</button>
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
      setSaved(t('Ressource ajoutée.'));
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
      setSaved(serviceId?t('Service mis à jour.'):t('Service ajouté.'));
    });
  }

  return <div className="field-stack">
    <section className="field-card field-stack">
      <div className="field-row-between">
        <div>
          <h2>{t('Ressources et prestations')}</h2>
          <p className="field-muted field-meta-line field-tabular">
            {availableCount} / {data.resources.length} {data.resources.length>1?t('ressources disponibles'):t('ressource disponible')}, {plural(data.services.length,'prestation')}
          </p>
        </div>
      </div>
      <p className="field-muted">
        {t('Une ressource est une chaise, un poste ou un employé. Mettez-la en pause sans fermer le commerce.')}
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
      <details className="field-card field-fit"><summary>{t('Ajouter une ressource')}</summary>
      <form className="field-form" onSubmit={addResource}>
        <label>{t('Nom')}<input name="name" maxLength={50} placeholder={t('Ex. Chaise 2, Poste lavage, Dr. Amine')} required /></label>
        <label className="field-check"><input name="available" type="checkbox" defaultChecked />{' '}{t('Disponible immédiatement')}</label>
        {!!data.services.length&&<fieldset className="field-stack-tight">
          <legend>{t('Services assurés (rien de coché = tous)')}</legend>
          {data.services.map(srv=><label className="field-check" key={srv.id}>
            <input name="skills" type="checkbox" value={srv.id} />
            <span>{srv.name}</span>
            <span className="field-muted field-meta-line field-tabular">{t('{v1} min', { v1: srv.minutes })}</span>
          </label>)}
        </fieldset>}
        <button disabled={mutation.busy||data.resources.length>=20}>
          {data.resources.length>=20?t('Limite atteinte (20)'):mutation.busy?t('Ajout…'):t('Ajouter la ressource')}
        </button>
      </form></details>

      <section className="field-card field-stack field-fit">
        <h3>{t('Prestations')}</h3>
        {!data.services.length&&<p className="field-muted">{t('Aucune prestation configurée.')}</p>}
        <div className="field-stack-tight">
          {data.services.map(srv=><div className="field-divider field-row-between" key={srv.id}>
            <div>
              <strong>{srv.name}</strong>
              <span className="field-muted field-meta-line field-tabular">{' '}{t('{v1} min', { v1: srv.minutes })}</span>
            </div>
            <button type="button" className="secondary" onClick={()=>setServiceId(serviceId===srv.id?'':srv.id)}>
              {serviceId===srv.id?t('Annuler'):t('Modifier')}
            </button>
          </div>)}
        </div>
        <form key={serviceId||'new-service'} className="field-inline-form field-form" onSubmit={saveService}>
          <p><strong>{activeService?t('Modifier « {v1} »', { v1: activeService.name }):t('Ajouter une prestation')}</strong></p>
          <label>{t('Nom')}<input name="name" defaultValue={activeService?.name} maxLength={60} required /></label>
          <label>{t('Durée (min)')}<input name="minutes" type="number" min={1} max={480} defaultValue={activeService?.minutes ?? data.settings?.avg_minutes ?? 25} required /></label>
          <div className="field-row">
            <button disabled={mutation.busy||(!serviceId&&data.services.length>=20)}>
              {mutation.busy?t('Enregistrement…'):serviceId?t('Enregistrer'):t('Ajouter la prestation')}
            </button>
            {serviceId&&<button type="button" className="secondary" onClick={()=>setServiceId('')}>{t('Annuler')}</button>}
          </div>
        </form>
      </section>
    </div>
  </div>;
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
    cod:Boolean(settings?.cod_enabled),
  });
  const mutation=useMutation();
  const advertising=useMutation();
  const [adSaved,setAdSaved]=useState(false);
  const {data:ad,load:reloadAd} = useLive<{ad?:{title:string;body:string};enabled:boolean;blocked?:boolean;reason?:string}>(`/pro/${shop.slug}/advertisement`);
  if (!settings) return null;

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError('');
    const fields=new FormData(event.currentTarget);
    const opens=String(fields.get('opens')||'');
    const closes=String(fields.get('closes')||'');
    if (opens && closes && opens >= closes) {
      setLocalError(t('L’heure de fermeture doit suivre l’heure d’ouverture.'));
      return;
    }
    const minutes=['avg_minutes','slot_minutes','capacity','pickup_minutes','reminder_minutes','no_show_minutes','booking_reminder_minutes','checkin_minutes','delay_positions','max_delays','absent_requeue_positions','max_absences'];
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
        cod_enabled:fields.has('cod_enabled'),
      });
      await refresh();
      setSaved(true);
    });
  }

  function upload(file?:File) {
    setFileError('');
    if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>320_000) {
      setFileError(t('Choisissez une image PNG, JPEG ou WebP de 320 Ko maximum.'));
      return;
    }
    const reader = new FileReader();
    reader.onload=()=>setLogo(String(reader.result));
    reader.onerror=()=>setFileError(t('L’image ne peut pas être lue.'));
    reader.readAsDataURL(file);
  }

  return <div className="field-grid-2">
    <form className="field-card field-stack" onSubmit={submit}>
      <div>
        <h2>{t('Réglages du commerce')}</h2>
        <p className="field-muted field-meta-line">
          {shop.plan==='premium'?t('Offre Premium, sans publicité'):t('Offre gratuite')}
        </p>
      </div>

      <fieldset className="field-stack-tight">
        <legend>{t('Modules actifs')}</legend>
        <label className="field-check"><input name="nouba_enabled" type="checkbox" checked={modules.nouba} onChange={event=>setModules(m=>({...m,nouba:event.target.checked}))} /> <span><strong>{t('Nouba')}</strong>{' '}{t('File d’attente et créneaux')}</span></label>
        <label className="field-check"><input name="wajed_enabled" type="checkbox" checked={modules.wajed} onChange={event=>setModules(m=>({...m,wajed:event.target.checked}))} /> <span><strong>{t('Wajed')}</strong>{' '}{t('Dépôt et retrait par code')}</span></label>
        <label className="field-check"><input name="reviews_enabled" type="checkbox" checked={modules.reviews} onChange={event=>setModules(m=>({...m,reviews:event.target.checked}))} /> <span><strong>{t('Avis Daba')}</strong>{' '}{t('Demandes d’avis Google')}</span></label>
        <label className="field-check"><input name="cod_enabled" type="checkbox" checked={modules.cod} onChange={event=>setModules(m=>({...m,cod:event.target.checked}))} /> <span><strong>{t('Commandes COD')}</strong>{' '}{t('Vente en ligne, paiement à la livraison')}</span></label>
        {!modules.nouba&&!modules.wajed&&!modules.reviews&&<p className="field-error" role="alert">{t('Activez au moins un module pour recevoir des clients.')}</p>}
        {!modules.nouba&&!modules.wajed&&modules.reviews&&<p className="field-muted field-meta-line">{t('Seules les demandes d’avis sont actives.')}</p>}
      </fieldset>

      <div className="field-divider field-stack">
        <h3>{t('Identité')}</h3>
        <div className="field-form-grid">
          <label>{t('Nom')}<input name="name" defaultValue={shop.name} required maxLength={80}/></label>
          <label>{t('Ville')}<input name="city" defaultValue={shop.city} required maxLength={80}/></label>
          <label>{t('WhatsApp public')}<input name="whatsapp" defaultValue={shop.whatsapp} required type="tel"/></label>
          <label>{t('Palette')}<select name="accent" defaultValue={shop.accent}><option value="indigo">{t('Indigo Pop')}</option><option value="azur">{t('Azur')}</option><option value="ocean">{t('Océan')}</option><option value="prune">{t('Prune')}</option></select></label>
          <label>{t('Apparence')}<select name="appearance" defaultValue={shop.appearance}><option value="soft">{t('Douce')}</option><option value="flat">{t('Sans ombre')}</option><option value="bento">{t('Contrastée')}</option></select></label>
        </div>
        <label>{t('Logo')}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>upload(event.target.files?.[0])}/></label>
        {logo && <div className="field-row"><img className="field-logo" src={logo} alt={t('Aperçu du logo')} referrerPolicy="no-referrer"/><button type="button" className="secondary" onClick={()=>setLogo(null)}>{t('Retirer le logo')}</button></div>}
        {fileError && <p className="field-error" role="alert">{fileError}</p>}
      </div>

      <div className="field-divider field-stack">
        <h3>{t('Horaires')}</h3>
        <div className="field-form-grid">
          <label>{t('Ouverture')}<input type="time" name="opens" defaultValue={settings.opens} required /></label>
          <label>{t('Fermeture')}<input type="time" name="closes" defaultValue={settings.closes} required /></label>
        </div>
        <fieldset><legend>{t('Jours d’ouverture')}</legend><div className="field-row">{days.map((day,i)=><label className="field-check" key={day}><input name="days" type="checkbox" value={i} defaultChecked={settings.days.includes(i)}/>{day}</label>)}</div></fieldset>
      </div>

      <div className="field-divider field-stack" hidden={!modules.nouba}>
        <h3>{t('File d’attente et créneaux')}</h3>
        <label>{t('Quand vous touchez « Appeler le suivant »')}<select name="call_policy" defaultValue={settings.call_policy}><option value="present">{t('Appeler le prochain présent')}</option><option value="confirm">{t('Demander confirmation si le prochain est encore en route')}</option></select></label>
        <label className="field-check"><input name="notify_turn" type="checkbox" defaultChecked={settings.notify_turn} />{' '}{t('Prévenir par SMS quand c’est le tour du client')}</label>
        <label className="field-check"><input name="protect_slots" type="checkbox" defaultChecked={settings.protect_slots} />{' '}{t('Garder la place des clients qui ont réservé')}</label>
        {/* Un champ invalide dans un volet fermé bloquerait l'envoi sans message : on rouvre le volet. */}
        <details onInvalidCapture={event=>{event.currentTarget.open=true;}}><summary>{t('Durées, retards et absences')}</summary>
        <div className="field-form-grid">
          {([
            ['avg_minutes',t('Durée moyenne d’un passage (min)'),1,480],['slot_minutes',t('Durée d’un créneau (min)'),10,240],
            ['capacity',t('Clients par créneau et par ressource'),1,20],['no_show_minutes',t('Retard toléré sur un créneau (min)'),1,120],
            ['booking_reminder_minutes',t('Rappel avant le créneau (min, 0 = aucun)'),0,1440],
            ['checkin_minutes',t('Arrivée acceptée avant le créneau (min)'),0,240],
            ['delay_positions',t('Places perdues en cas de retard'),0,20],['max_delays',t('Retards autorisés par ticket'),0,5],
            ['absent_requeue_positions',t('Places perdues après une absence'),0,20],['max_absences',t('Absences avant annulation'),1,5],
          ] as const).map(([key,title,min,max])=><label key={key}>{title}<input type="number" name={key} min={min} max={max} defaultValue={settings[key]} required /></label>)}
        </div></details>
      </div>

      <div className="field-divider field-stack" hidden={!modules.wajed}>
        <h3>{t('Dépôts et retraits')}</h3>
        <label className="field-check"><input name="self_drop" type="checkbox" defaultChecked={settings.self_drop} />{' '}{t('Le client peut créer son dépôt lui-même avec le QR')}</label>
        <div className="field-form-grid">
          {([
            ['pickup_minutes',t('Délai pour récupérer (min)'),10,10080],
            ['reminder_minutes',t('Rappel si non récupéré après (min)'),1,10080],
          ] as const).map(([key,title,min,max])=><label key={key}>{title}<input type="number" name={key} min={min} max={max} defaultValue={settings[key]} required /></label>)}
        </div>
      </div>

      <div className="field-save-bar">
        {(localError || mutation.error) && <p role="alert" className="field-error">{localError || mutation.error}</p>}
        {saved && <p role="status" className="field-status-ok">{t('Réglages enregistrés.')}</p>}
        <button disabled={mutation.busy}>{mutation.busy?t('Enregistrement…'):t('Enregistrer les réglages')}</button>
      </div>
    </form>

    <div className="field-stack">
      {ad && (ad.blocked ? <section className="field-card field-stack field-fit">
        <h2>{t('Publicité locale')}</h2>
        <p className="field-muted">{ad.reason}</p>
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
        <h2>{t('Publicité locale')}</h2>
        <label>{t('Titre')}<input name="title" maxLength={80} defaultValue={ad.ad?.title} required /></label>
        <label>{t('Texte')}<input name="body" maxLength={240} defaultValue={ad.ad?.body} required /></label>
        <label className="field-check"><input name="enabled" type="checkbox" defaultChecked={ad.enabled}/>{' '}{t('Publier sur la page client')}</label>
        {advertising.error && <p role="alert" className="field-error">{advertising.error}</p>}
        {adSaved && <p role="status">{t('Publicité enregistrée.')}</p>}
        <button disabled={advertising.busy}>{advertising.busy?t('Enregistrement…'):t('Enregistrer la publicité')}</button>
      </form>)}
    </div>
  </div>;
}

const dayLabel = (day:string) => new Intl.DateTimeFormat('fr-MA',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'}).format(new Date(day.slice(0,10)));
type Stats = {days:{day:string;tickets:number}[];ready:number;average_ready_minutes:number|null;unclaimed:number;bookings_honored:number;sent:number;scans:number};
export function Stats({slug}:{slug:string}) {
  const {data,error,load}=useLive<Stats>(`/pro/${slug}/stats`);
  if (!data) {
    if (error) return <p role="alert" className="field-error">{error} <button type="button" className="secondary" onClick={()=>void load()}>{t('Réessayer')}</button></p>;
    return <section className="field-card field-stack" role="status" aria-busy="true">
      <span className="field-skeleton field-skeleton-title" />
      <span className="field-skeleton field-skeleton-block" />
    </section>;
  }
  const maxDay=Math.max(1,...data.days.map(day=>day.tickets));
  return <section className="field-card field-stack">
    <h2>{t('Vos 30 derniers jours')}</h2>
    <dl className="field-grid field-metrics">
      <div><dt>{t('Ouvertures par QR')}</dt><dd>{data.scans}</dd></div>
      <div><dt>{t('SMS envoyés')}</dt><dd>{data.sent}</dd></div>
      <div><dt>{t('Dépôts prêts')}</dt><dd>{data.ready}</dd></div>
      <div><dt>{t('Délai moyen avant prêt')}</dt><dd>{data.average_ready_minutes===null?'—':data.average_ready_minutes+' min'}</dd></div>
      <div><dt>{t('Non récupérés')}</dt><dd>{data.unclaimed}</dd></div>
      <div><dt>{t('Réservations honorées')}</dt><dd>{data.bookings_honored}</dd></div>
    </dl>
    <div className="field-divider field-stack">
      <h3>{t('Tickets par jour')}</h3>
      {data.days.length ? <ul className="field-bar-list">
        {data.days.slice(0,14).map(day=><li className="field-bar-row" key={day.day}>
          <span className="field-tabular field-bar-label">{dayLabel(day.day)}</span>
          <span className="field-bar-track" aria-hidden="true">
            <span className="field-bar-fill" style={{width:`${Math.round((day.tickets/maxDay)*100)}%`}} />
          </span>
          <strong className="field-tabular field-bar-value">{day.tickets}</strong>
        </li>)}
      </ul> : <p className="field-muted">{t('Aucun ticket sur cette période.')}</p>}
    </div>
  </section>;
}

const alertLabels:Record<string,string>={failed:t('SMS refusés par l’opérateur'),unknown:t('SMS à vérifier'),no_balance:t('SMS non envoyés, solde insuffisant'),disabled:t('SMS désactivés'),blocked:t('SMS non envoyés, service non activé')};
const providerLabels:Record<string,string>={free:t('Gratuit'),configured:t('Actif'),blocked:t('Non activé')};
export function SmsBalance({data}:{data:NonNullable<ProSnapshot['sms']>}) {
  const available = data.available ?? data.balance;
  const reserved = data.reserved ?? 0;
  const costDh = ((data.costCents ?? 0) / 100).toFixed(2);
  return <section className="field-card field-stack">
    <h2>{t('Crédits SMS')}</h2>
    <p className="field-status field-tabular">{plural(available,t('crédit disponible'),t('crédits disponibles'))}</p>
    <p className="field-muted">{t('Le suivi du ticket sur le téléphone du client est toujours gratuit. Un crédit = un SMS.')}</p>
    <dl className="field-grid field-metrics">
      <div><dt>{t('Solde total')}</dt><dd className="field-tabular">{data.balance}</dd></div>
      <div><dt>{t('Réservés pour envoi')}</dt><dd className="field-tabular">{reserved}</dd></div>
      <div><dt>{t('Coût cumulé')}</dt><dd className="field-tabular">{t('{v1} DH', { v1: costDh })}</dd></div>
    </dl>
    {data.providers && <div className="field-divider field-stack">
      <h3>{t('Canaux d’alerte')}</h3>
      <dl className="field-grid field-metrics">
        {([[t('Page de suivi'),'web'],[t('Notifications'),'push'],['WhatsApp','whatsapp'],['SMS','sms']] as const).map(([title,key])=><div key={key}><dt>{title}</dt><dd>{t(providerLabels[data.providers![key]])}</dd></div>)}
      </dl>
    </div>}
    {data.alerts.map(item=><p className="field-error" key={item.state}>{t(alertLabels[item.state] ?? item.state)} : {item.count}</p>)}
    <div className="field-divider field-stack">
      <h3>{t('Acheter des crédits')}</h3>
      <ul>{data.packs.map(pack=><li className="field-tabular" key={pack.id}>{t('{v1} SMS pour {v2} DH', { v1: pack.credits, v2: pack.price_dh })}</li>)}</ul>
      <p className="field-muted">{t('Contactez Noubtech pour payer : vos crédits sont activés après réception du paiement.')}</p>
    </div>
    <div className="field-divider field-stack">
      <h3>{t('Historique')}</h3>
      {!data.movements.length&&<p className="field-muted">{t('Aucun mouvement pour le moment.')}</p>}
      {data.movements.map(item=><p className="field-tabular field-meta-line" key={item.kind+item.reference}>{time(item.created_at)} · {item.delta>0?'+':''}{item.delta} · {item.kind}{item.kind==='pack'?' · '+item.reference:''}</p>)}
    </div>
    {data.ledger && data.ledger.length > 0 && <div className="field-divider field-stack">
      <h3>{t('Détail des mouvements')}</h3>
      {data.ledger.slice(0,10).map(entry=><p className="field-muted field-tabular field-meta-line" key={entry.id}>{time(entry.created_at)} · {t(ledgerLabels[entry.entry_type] ?? entry.entry_type)} · {entry.amount>0?'+':''}{entry.amount}{entry.channel?' · '+entry.channel:''}{' '}{t('· solde')}{' '}{entry.balance_after}{t(', dont')}{' '}{entry.reserved_after}{' '}{t('réservés')}</p>)}
    </div>}
  </section>;
}
