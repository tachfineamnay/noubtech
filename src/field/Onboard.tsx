import { useState,type FormEvent } from 'react';
import { templates } from '../../shared/templates';
import { api } from './api';
import { useMutation } from './live';
import type { Shop } from './types';

export const days = ['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'];
export function Onboard({phone}:{phone:string}) {
  const [template,setTemplate] = useState('coiffeur');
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
  return <form className="field-card field-form" onSubmit={submit}>
    <h1>Créer mon commerce</h1>
    <label>Métier<select value={template} onChange={event=>select(event.target.value)}>{Object.entries(templates).map(([key,item])=><option key={key} value={key}>{item.name}</option>)}</select></label>
    <label>Nom du commerce<input name="name" required maxLength={80} /></label>
    <label>Ville<input name="city" required maxLength={80} /></label>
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
  </form>;
}
