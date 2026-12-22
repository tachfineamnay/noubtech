import { useState,type FormEvent } from 'react';
import { extendedTemplateIds,featuredTemplateIds,templates } from '../../shared/templates';
import { api } from './api';
import { ShopMonogram } from './Brand';
import { useMutation } from './live';
import type { Shop } from './types';

export const days = ['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'];
export function Onboard({phone}:{phone:string}) {
  const [template,setTemplate] = useState('coiffeur');
  const [shopName,setShopName] = useState('');
  const [city,setCity] = useState('');
  const preset=templates[template];
  const [serviceRows,setServiceRows] = useState(preset.services);
  const [resources,setResources] = useState(preset.resource+' 1');
  const average=Math.round(serviceRows.reduce((sum,[,minutes])=>sum+minutes,0)/serviceRows.length);
  const mutation=useMutation();
  function select(value:string) {
    setTemplate(value);
    setServiceRows(templates[value].services);
    setResources(templates[value].resource+' 1');
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void mutation.run(async()=>{
      const shop=await api<Shop>('/shops',{
        template,name:form.get('name'),city:form.get('city'),whatsapp:form.get('whatsapp'),avg_minutes:Number(form.get('avg')),
        resources:resources.split(',').map(value=>value.trim()).filter(Boolean),
        services:serviceRows.map(([name,minutes])=>({name,minutes})),
        settings:{opens:form.get('opens'),closes:form.get('closes'),days:form.getAll('days').map(Number),self_drop:form.get('self_drop')==='on'},
      });
      location.assign('/pro/'+shop.slug+'?p=affiche');
    });
  }
  return <div className="field-grid-2 field-brand" data-accent={preset.defaultAccent}>
    <form className="field-card field-form" onSubmit={submit}>
      <div>
        <h1>Créer mon commerce</h1>
        <p className="field-muted">Choisissez votre métier : services, durées et affiche QR se préremplissent automatiquement.</p>
      </div>
      <div className="field-stack">
        <span className="field-kicker">8 métiers principaux</span>
        <div className="field-template-grid" role="group" aria-label="Métiers principaux">
          {featuredTemplateIds.map(key=>{
            const item=templates[key];
            return <button key={key} type="button" className="field-template-option" aria-pressed={template===key} onClick={()=>select(key)}>
              <span>{item.name}</span>
              <span className="field-template-meta">{item.categoryLabel}</span>
            </button>;
          })}
        </div>
      </div>
      <label>Métier<select value={template} onChange={event=>select(event.target.value)}>
        <optgroup label="8 métiers principaux">
          {featuredTemplateIds.map(key=><option key={key} value={key}>{templates[key].name}</option>)}
        </optgroup>
        <optgroup label="Autres activités">
          {extendedTemplateIds.map(key=><option key={key} value={key}>{templates[key].name}</option>)}
        </optgroup>
      </select></label>
      <label>Nom du commerce<input name="name" required maxLength={80} value={shopName} onChange={event=>setShopName(event.target.value)} /></label>
      <label>Ville<input name="city" required maxLength={80} value={city} onChange={event=>setCity(event.target.value)} /></label>
      <label>WhatsApp du commerce<input type="tel" name="whatsapp" defaultValue={phone} required maxLength={40} /></label>
      <label>Ressources séparées par une virgule<input value={resources} onChange={event=>setResources(event.target.value)} required /></label>
      <fieldset className="field-stack"><legend>Services et durées</legend>
        {serviceRows.map(([name,minutes],index)=><div className="field-row" key={index}>
          <label>Service {index+1}<input required value={name} maxLength={60} onChange={event=>setServiceRows(rows=>rows.map((row,i)=>i===index?[event.target.value,minutes]:row))}/></label>
          <label>Minutes<input type="number" min="1" max="480" value={minutes} required onChange={event=>setServiceRows(rows=>rows.map((row,i)=>i===index?[name,Number(event.target.value)]:row))}/></label>
          {serviceRows.length>1 && <button type="button" className="secondary" aria-label={`Retirer le service ${index+1}`} onClick={()=>setServiceRows(rows=>rows.filter((_,i)=>i!==index))}>Retirer</button>}
        </div>)}
        {serviceRows.length<20 && <button type="button" className="secondary" onClick={()=>setServiceRows(rows=>[...rows,['',average]])}>Ajouter un service</button>}
      </fieldset>
      <label>Durée moyenne de référence (min)<input key={template} type="number" name="avg" min="1" max="480" defaultValue={average} required /></label>
      <div className="field-row">
        <label>Ouverture<input type="time" name="opens" defaultValue="09:00" required /></label>
        <label>Fermeture<input type="time" name="closes" defaultValue="19:00" required /></label>
      </div>
      <fieldset><legend>Jours d’ouverture</legend><div className="field-row">
        {days.map((day,index)=><label key={day} className="field-check"><input name="days" value={index} type="checkbox" defaultChecked={index!==0}/>{day}</label>)}
      </div></fieldset>
      {preset.pattern!=='nouba' && <label className="field-check"><input type="checkbox" name="self_drop" /> Activer le dépôt depuis le lien public</label>}
      {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
      <button disabled={mutation.busy}>Créer et générer l’affiche</button>
    </form>
    <aside className="field-card field-stack field-fit" aria-label="Aperçu marque blanche">
      <p className="field-kicker">Aperçu marque blanche</p>
      <div className="field-row field-identity">
        <ShopMonogram name={shopName||preset.name} large />
        <div>
          <h2>{shopName||'Nom de votre commerce'}</h2>
          <p className="field-muted">{preset.name}{city?' · '+city:''}</p>
        </div>
      </div>
      <p className="field-status">{preset.categoryLabel}</p>
      <p><strong>{preset.posterHeadline}</strong></p>
      <p className="field-muted">{preset.posterSub}</p>
      <p className="field-template-meta">Emplacements suggérés : {preset.posterPlacements.join(' · ')}</p>
    </aside>
  </div>;
}
