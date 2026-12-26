import { t } from '../lang';
import { useState,type FormEvent } from 'react';
import { extendedTemplateIds,featuredTemplateIds,templates,type Accent } from '../../../shared/templates';
import { api } from '../api';
import { ShopMonogram } from '../Brand';
import { useMutation } from '../live';
import { CopyValue } from '../public/ReviewClient';
import { TicketForm } from '../TicketForm';
import { href,roleLabels,type Receipt,type Resource,type Role,type Service,type Shop } from '../types';

export const days = [t('Dim'),t('Lun'),t('Mar'),t('Mer'),t('Jeu'),t('Ven'),t('Sam')];

type InviteDraft = { phone: string; role: Exclude<Role, 'owner'> };
type InviteResult = { phone: string; role: string; url?: string; whatsapp?: string; error?: string };
type LaunchState = {
  shop: Shop;
  resources: Resource[];
  services: Service[];
  brandingStatus?: string;
  googleStatus?: string;
  invites: InviteResult[];
  firstReceipt?: Receipt;
};

function initialTemplate(): string {
  const param = new URLSearchParams(location.search).get('template');
  if (param && Object.hasOwn(templates, param)) return param;
  return 'coiffeur';
}

export function Onboard({phone}:{phone:string}) {
  const startTemplate = initialTemplate();
  const [template,setTemplate] = useState(startTemplate);
  const [shopName,setShopName] = useState('');
  const [city,setCity] = useState('');
  const [accent,setAccent] = useState<Accent>(templates[startTemplate].defaultAccent);
  const [appearance,setAppearance] = useState<'soft'|'flat'|'bento'>('bento');
  const [logo,setLogo] = useState<string | null>(null);
  const [fileError,setFileError] = useState('');
  const preset = templates[template];
  const [serviceRows,setServiceRows] = useState(preset.services);
  const [resources,setResources] = useState(preset.resource+' 1');
  const [noubaEnabled,setNoubaEnabled] = useState(preset.pattern==='nouba');
  const [wajedEnabled,setWajedEnabled] = useState(preset.pattern!=='nouba');
  const [reviewsEnabled,setReviewsEnabled] = useState(false);
  const [googleInput,setGoogleInput] = useState('');
  const [inviteDraft,setInviteDraft] = useState<InviteDraft>({phone:'',role:'employee'});
  const [pendingInvites,setPendingInvites] = useState<InviteDraft[]>([]);
  const [launch,setLaunch] = useState<LaunchState>();
  const [localError,setLocalError] = useState('');
  const average = Math.max(1, Math.round(serviceRows.reduce((sum,[,minutes])=>sum+minutes,0) / Math.max(1, serviceRows.length)));
  const mutation = useMutation();

  function select(value:string) {
    setTemplate(value);
    const next = templates[value];
    setServiceRows(next.services);
    setResources(next.resource+' 1');
    setAccent(next.defaultAccent);
    setNoubaEnabled(next.pattern==='nouba');
    setWajedEnabled(next.pattern!=='nouba');
  }

  function uploadLogo(file?:File) {
    setFileError('');
    if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>320_000) {
      setFileError(t('Choisissez une image PNG, JPEG ou WebP de 320 Ko maximum.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setLogo(String(reader.result));
    reader.onerror = () => setFileError(t('L’image ne peut pas être lue.'));
    reader.readAsDataURL(file);
  }

  function addInvite() {
    const clean = inviteDraft.phone.trim();
    if (!clean) return;
    if (pendingInvites.some(item => item.phone === clean)) return;
    setPendingInvites(list => [...list, { phone: clean, role: inviteDraft.role }]);
    setInviteDraft({ phone: '', role: 'employee' });
  }

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError('');
    if (!noubaEnabled && !wajedEnabled && !reviewsEnabled) {
      setLocalError(t('Activez au moins un module (Nouba, Wajed ou Avis Daba).'));
      return;
    }
    const form = new FormData(event.currentTarget);
    const opens = String(form.get('opens') || '09:00');
    const closes = String(form.get('closes') || '19:00');
    if (opens >= closes) {
      setLocalError(t('L’heure de fermeture doit suivre l’heure d’ouverture.'));
      return;
    }
    const resourceNames = resources.split(',').map(value => value.trim()).filter(Boolean);
    if (!resourceNames.length) {
      setLocalError(t('Indiquez au moins un poste ou un employé (ex. Chaise 1).'));
      return;
    }
    void mutation.run(async()=>{
      const shop = await api<Shop>('/shops',{
        template,
        name: form.get('name'),
        city: form.get('city'),
        whatsapp: form.get('whatsapp'),
        avg_minutes: average,
        resources: resourceNames,
        services: serviceRows.map(([name,minutes])=>({name,minutes})),
        settings:{
          opens,
          closes,
          days: form.getAll('days').map(Number),
          self_drop: form.get('self_drop')==='on',
          accent,
          appearance,
          nouba_enabled: noubaEnabled,
          wajed_enabled: wajedEnabled,
          reviews_enabled: reviewsEnabled,
        },
      });

      let brandingStatus: string | undefined;
      if (logo) {
        try {
          await api(`/pro/${shop.slug}/settings`, { logo, accent, appearance });
          brandingStatus = t('Logo et palette enregistrés.');
        } catch (err) {
          brandingStatus = t('Logo non enregistré : {v1}', { v1: (err as Error).message });
        }
      }

      let googleStatus: string | undefined;
      if (reviewsEnabled && googleInput.trim()) {
        try {
          await api(`/pro/${shop.slug}/reviews/settings`, {
            google: googleInput.trim(),
            enabled: true,
            automatic: true,
            reminderMinutes: 120,
            reminderSms: false,
            startRating: null,
            startCount: null,
          });
          googleStatus = t('Lien Google enregistré pour Avis Daba.');
        } catch (err) {
          googleStatus = t('Lien Google à corriger dans l’onglet Avis : {v1}', { v1: (err as Error).message });
        }
      }

      const invites: InviteResult[] = [];
      for (const item of pendingInvites) {
        try {
          const res = await api<{url:string;whatsapp?:string}>(`/pro/${shop.slug}/team/invite`, {
            phone: item.phone,
            role: item.role,
            resource_id: null,
            permissions: {},
          });
          invites.push({ phone: item.phone, role: item.role, url: res.url, whatsapp: res.whatsapp });
        } catch (err) {
          invites.push({ phone: item.phone, role: item.role, error: (err as Error).message });
        }
      }

      const proSnap = await api<{shop:Shop;resources:Resource[];services:Service[]}>(`/pro/${shop.slug}`);
      setLaunch({
        shop: proSnap.shop,
        resources: proSnap.resources,
        services: proSnap.services,
        brandingStatus,
        googleStatus,
        invites,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  if (launch) {
    const publicUrl = new URL(href(launch.shop.slug), location.origin).href;
    const qrSrc = `/api/pro/${launch.shop.slug}/qr`;
    const reviewsOnly = !launch.shop.nouba_enabled && !launch.shop.wajed_enabled;
    return <div className="field-grid-2 field-brand" data-accent={launch.shop.accent} data-appearance={launch.shop.appearance}>
      <section className="field-card field-stack">
        <h1>{t('{v1} est prêt', { v1: launch.shop.name })}</h1>
        <p className="field-muted">{t('Imprimez l’affiche, puis testez avec un premier ticket.')}</p>

        {launch.brandingStatus && <p role="status" className="field-meta-line">{launch.brandingStatus}</p>}
        {launch.googleStatus && <p role="status" className="field-meta-line">{launch.googleStatus}</p>}

        <div className="field-poster-qr field-onboard-qr">
          <img className="field-poster-qr-img" width="240" height="240" src={qrSrc} alt={'QR de ' + launch.shop.name} />
        </div>

        <CopyValue value={publicUrl} caption="Copier le lien client" label={t('Lien public du commerce')} />

        <div className="field-row">
          <a className="field-button" href={`/pro/${launch.shop.slug}`}>{t('Ouvrir mon tableau de bord')}</a>
          <a className="field-button secondary" href={`/pro/${launch.shop.slug}?p=affiche`}>{t('Imprimer l’affiche A4')}</a>
          <a className="field-button secondary" href={qrSrc} download={`${launch.shop.slug}-qr.png`}>{t('Télécharger le QR')}</a>
        </div>

        {!!launch.invites.length && <div className="field-divider field-stack-tight">
          <h3>{t('Invitations d’équipe')}</h3>
          {launch.invites.map((item, idx) => (
            <div className="field-divider field-stack-tight" key={`${item.phone}-${idx}`}>
              <p className="field-meta-line"><strong>{item.phone}</strong>, {t(roleLabels[item.role as Role] ?? item.role)}</p>
              {item.error && <p className="field-error">{item.error}</p>}
              {item.url && <CopyValue value={item.url} caption="Copier l’invitation" label={t('Lien valable 48 h')} />}
              {item.whatsapp && <div><a className="field-button secondary" href={item.whatsapp}>{t('Partager sur WhatsApp')}</a></div>}
            </div>
          ))}
        </div>}
      </section>

      <aside className="field-card field-stack field-fit">
        {reviewsOnly ? <>
          <h2>{t('QR Avis Daba prêt')}</h2>
          <p className="field-muted">{t('Votre commerce est configuré en mode Avis Daba seul. Ouvrez l’onglet Avis pour afficher le QR caisse ou compléter votre lien Google.')}</p>
          <a className="field-button" href={`/pro/${launch.shop.slug}?p=avis`}>{t('Ouvrir Avis Daba')}</a>
        </> : <>
          <h2>{t('Créer mon premier ticket')}</h2>
          <p className="field-muted">{t('Optionnel : enregistrez immédiatement un premier client ou dépôt pour vérifier le suivi en direct.')}</p>
          {launch.firstReceipt ? <div className="field-inline-form field-stack">
            <p className="field-status-ok">{t('Premier ticket créé.')}</p>
            <div className="field-row">
              <a className="field-button" href={`/${launch.shop.slug}/t/${launch.firstReceipt.token}`}>{t('Ouvrir le ticket')}</a>
              <a className="field-button secondary" href={`/pro/${launch.shop.slug}`}>{t('Voir dans le tableau de bord')}</a>
            </div>
          </div> : <TicketForm
            shop={launch.shop}
            services={launch.services}
            resources={launch.resources}
            path={`/pro/${launch.shop.slug}/tickets`}
            onReceipt={(receipt) => setLaunch(prev => prev ? { ...prev, firstReceipt: receipt } : prev)}
          />}
        </>}
      </aside>
    </div>;
  }

  const step1Done = noubaEnabled || wajedEnabled || reviewsEnabled;
  const step2Done = Boolean(shopName.trim() && city.trim());
  const step3Done = serviceRows.every(([name, min]) => name.trim() && min >= 1);
  const step4Done = Boolean(resources.trim());

  return <div className="field-grid-2 field-brand" data-accent={accent} data-appearance={appearance}>
    <form className="field-card field-form field-onboard-form" onSubmit={submit}>
      <div className="field-stack-tight">
        <h1>{t('Créer mon commerce')}</h1>
        <p className="field-muted">{t('Seuls le nom et la ville sont à remplir. Le reste est prêt selon votre métier et se modifie à tout moment.')}</p>
      </div>

      <nav className="field-onboard-steps" aria-label={t('Étapes de création')}>
        <a href="#onb-metier" className={step1Done ? 'is-done' : ''}>{step1Done ? '✓ ' : ''}{t('1. Métier')}</a>
        <a href="#onb-identite" className={step2Done ? 'is-done' : ''}>{step2Done ? '✓ ' : ''}{t('2. Identité')}</a>
        <a href="#onb-services" className={step3Done ? 'is-done' : ''}>{step3Done ? '✓ ' : ''}{t('3. Services et horaires')}</a>
        <a href="#onb-equipe" className={step4Done ? 'is-done' : ''}>{step4Done ? '✓ ' : ''}{t('4. Postes et équipe')}</a>
      </nav>

      <section id="onb-metier" className="field-stack">
        <h2>{t('1. Votre métier')}</h2>
        <div className="field-template-grid" role="group" aria-label={t('Métiers principaux')}>
          {featuredTemplateIds.map(key=>{
            const item=templates[key];
            return <button key={key} type="button" className="field-template-option" aria-pressed={template===key} onClick={()=>select(key)}>
              <span>{t(item.name)}</span>
              <span className="field-template-meta">{t(item.categoryLabel)}</span>
            </button>;
          })}
        </div>
        <details open={extendedTemplateIds.includes(startTemplate)}><summary>{t('Autres métiers')}</summary>
          <div className="field-template-grid" role="group" aria-label={t('Autres métiers')}>
            {extendedTemplateIds.map(key=><button key={key} type="button" className="field-template-option" aria-pressed={template===key} onClick={()=>select(key)}>
              <span>{t(templates[key].name)}</span>
              <span className="field-template-meta">{t(templates[key].categoryLabel)}</span>
            </button>)}
          </div>
        </details>
        <fieldset className="field-stack-tight"><legend>{t('Ce que vous proposez')}</legend>
          <label className="field-check"><input type="checkbox" checked={noubaEnabled} onChange={event=>setNoubaEnabled(event.target.checked)} /> <span><strong>{t('Nouba')}</strong>{' '}{t('File d’attente et créneaux')}</span></label>
          <label className="field-check"><input type="checkbox" checked={wajedEnabled} onChange={event=>setWajedEnabled(event.target.checked)} /> <span><strong>{t('Wajed')}</strong>{' '}{t('Dépôt et retrait par code')}</span></label>
          <label className="field-check"><input type="checkbox" checked={reviewsEnabled} onChange={event=>setReviewsEnabled(event.target.checked)} /> <span><strong>{t('Avis Daba')}</strong>{' '}{t('Demandes d’avis Google')}</span></label>
        </fieldset>
        {wajedEnabled && <label className="field-check"><input type="checkbox" name="self_drop" />{' '}{t('Le client peut créer son dépôt lui-même avec le QR')}</label>}
      </section>

      <section id="onb-identite" className="field-divider field-stack">
        <h2>{t('2. Identité')}</h2>
        <label>{t('Nom du commerce')}<input name="name" required maxLength={80} value={shopName} onChange={event=>setShopName(event.target.value)} /></label>
        <div className="field-form-grid">
          <label>{t('Ville')}<input name="city" required maxLength={80} value={city} onChange={event=>setCity(event.target.value)} /></label>
          <label>{t('WhatsApp du commerce')}<input type="tel" name="whatsapp" defaultValue={phone} required maxLength={40} /></label>
        </div>
        <div className="field-form-grid">
          <label>{t('Couleur')}<select value={accent} onChange={event=>setAccent(event.target.value as Accent)}>
            <option value="indigo">{t('Indigo Pop')}</option>
            <option value="azur">{t('Azur')}</option>
            <option value="ocean">{t('Océan')}</option>
            <option value="prune">{t('Prune')}</option>
          </select></label>
          <label>{t('Apparence')}<select value={appearance} onChange={event=>setAppearance(event.target.value as typeof appearance)}>
            <option value="bento">{t('Contrastée')}</option>
            <option value="soft">{t('Douce')}</option>
            <option value="flat">{t('Sans ombre')}</option>
          </select></label>
        </div>
        <label>{t('Logo du commerce (facultatif)')}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>uploadLogo(event.target.files?.[0])} /></label>
        {logo && <div className="field-row"><img className="field-logo" src={logo} alt={t('Aperçu du logo')} referrerPolicy="no-referrer" /><button type="button" className="secondary" onClick={()=>setLogo(null)}>{t('Retirer')}</button></div>}
        {fileError && <p className="field-error" role="alert">{fileError}</p>}
      </section>

      <section id="onb-services" className="field-divider field-stack">
        <h2>{t('3. Services et horaires')}</h2>
        <fieldset className="field-stack"><legend>{t('Services et durées')}</legend>
          {serviceRows.map(([name,minutes],index)=><div className="field-row" key={index}>
            <label>{t('Service')}{' '}{index+1}<input required value={name} maxLength={60} onChange={event=>setServiceRows(rows=>rows.map((row,i)=>i===index?[event.target.value,minutes]:row))}/></label>
            <label>{t('Minutes')}<input type="number" min="1" max="480" value={minutes} required onChange={event=>setServiceRows(rows=>rows.map((row,i)=>i===index?[name,Number(event.target.value)]:row))}/></label>
            {serviceRows.length>1 && <button type="button" className="secondary" aria-label={t('Retirer le service {v1}', { v1: index+1 })} onClick={()=>setServiceRows(rows=>rows.filter((_,i)=>i!==index))}>{t('Retirer')}</button>}
          </div>)}
          {serviceRows.length<20 && <button type="button" className="secondary" onClick={()=>setServiceRows(rows=>[...rows,['',average]])}>{t('Ajouter un service')}</button>}
        </fieldset>
        <div className="field-form-grid">
          <label>{t('Ouverture')}<input type="time" name="opens" defaultValue="09:00" required /></label>
          <label>{t('Fermeture')}<input type="time" name="closes" defaultValue="19:00" required /></label>
        </div>
        <fieldset><legend>{t('Jours d’ouverture')}</legend><div className="field-row">
          {days.map((day,index)=><label key={day} className="field-check"><input name="days" value={index} type="checkbox" defaultChecked={index!==0}/>{day}</label>)}
        </div></fieldset>
      </section>

      <section id="onb-equipe" className="field-divider field-stack">
        <h2>{t('4. Postes et équipe')}</h2>
        <label>{t('Postes ou employés, séparés par une virgule')}<input value={resources} onChange={event=>setResources(event.target.value)} required /></label>
        {reviewsEnabled && (
          <label>{t('Lien Google Maps, lien d’avis ou Place ID (facultatif)')}
            <input value={googleInput} maxLength={2048} placeholder={t('Ex. https://g.page/r/… ou ChIJ…')} onChange={event=>setGoogleInput(event.target.value)} />
          </label>
        )}
        <details><summary>{t('Inviter un membre (facultatif)')}</summary><div className="field-stack-tight">
          <div className="field-form-grid">
            <label>{t('Numéro WhatsApp')}<input type="tel" value={inviteDraft.phone} maxLength={40} placeholder="06 00 00 00 00" onChange={event=>setInviteDraft(d=>({...d,phone:event.target.value}))} /></label>
            <label>{t('Rôle')}<select value={inviteDraft.role} onChange={event=>setInviteDraft(d=>({...d,role:event.target.value as Exclude<Role,'owner'>}))}>
              <option value="employee">{t('Employé')}</option>
              <option value="secretary">{t('Secrétaire / accueil')}</option>
              <option value="manager">{t('Gérant')}</option>
              <option value="viewer">{t('Lecture seule')}</option>
            </select></label>
          </div>
          <div><button type="button" className="secondary" onClick={addInvite} disabled={!inviteDraft.phone.trim()}>{t('Ajouter à la liste')}</button></div>
          {!!pendingInvites.length && <ul className="field-clean-list">
            {pendingInvites.map(item => (
              <li className="field-row-between" key={item.phone}>
                <span>{item.phone}, {t(roleLabels[item.role])}</span>
                <button type="button" className="secondary" onClick={()=>setPendingInvites(list=>list.filter(x=>x.phone!==item.phone))}>{t('Retirer')}</button>
              </li>
            ))}
          </ul>}
        </div></details>
      </section>

      <div className="field-save-bar">
        {(localError || mutation.error) && <p className="field-error" role="alert">{localError || mutation.error}</p>}
        <button disabled={mutation.busy}>{mutation.busy ? t('Création en cours…') : t('Créer et générer l’affiche')}</button>
      </div>
    </form>

    <aside className="field-card field-stack field-fit field-onboard-preview" aria-label={t('Aperçu')}>
      <p className="field-kicker">{t('Aperçu de votre page')}</p>
      <div className="field-row field-identity">
        {logo
          ? <img className="field-logo" src={logo} alt={t('Logo du commerce')} referrerPolicy="no-referrer" />
          : <ShopMonogram name={shopName||preset.name} large />}
        <div>
          <h2>{shopName||t('Nom de votre commerce')}</h2>
          <p className="field-muted">{preset.name}{city?' · '+city:''}</p>
        </div>
      </div>
      <p className="field-status">{t(preset.categoryLabel)}</p>
      <p><strong>{preset.posterHeadline}</strong></p>
      <p className="field-muted">{preset.posterSub}</p>
      <p className="field-template-meta">{t('Où placer l’affiche : {v1}', { v1: preset.posterPlacements.join(', ') })}</p>
    </aside>
  </div>;
}
