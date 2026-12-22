import { useState,type FormEvent } from 'react';
import { api } from './api';
import { useLive,useMutation } from './live';
import { roleLabels,time,type Permissions,type ProSnapshot,type Role } from './types';

const descriptions:Record<keyof Permissions,string>={numbers:'Voir les numéros',pause:'Pause et fermeture',reservations:'Réservations',priority:'Priorité',team:'Gérer l’équipe',sms:'Gérer les crédits SMS'};
type Member = {user_id:string;role:Role;permissions:Partial<Permissions>;resource_id:string|null;active:boolean;phone?:string};
type TeamData = {members:Member[];invitations:{digest:string;role:Role;expires_at:string;phone?:string}[]};
type Invitation = {url:string;whatsapp?:string};
function MemberFields({data,member}:{data:ProSnapshot;member?:Member}) {
  const [role,setRole]=useState<Role>(member?.role ?? 'employee');
  return <>
    <label>Rôle<select name="role" value={role} onChange={event=>setRole(event.target.value as Role)}>
      {Object.entries(roleLabels).filter(([key])=>key!=='owner'&&(key!=='manager'||data.member.role==='owner')).map(([key,title])=><option key={key} value={key}>{title}</option>)}
    </select></label>
    {role==='employee' && <label>Ressource<select name="resource" defaultValue={member?.resource_id ?? ''}><option value="">Toutes</option>{data.resources.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
    {role!=='viewer' && <fieldset className="field-stack"><legend>Permissions</legend>{Object.entries(descriptions).map(([key,title])=><label key={key}>{title}
      <select name={key} defaultValue={member?.permissions[key]===undefined?'default':member.permissions[key]?'allow':'deny'}>
        <option value="default">Selon le rôle</option>
        {(data.member.role==='owner'||data.member.permissions[key])&&<option value="allow">Autoriser</option>}
        <option value="deny">Refuser</option>
      </select></label>)}</fieldset>}
  </>;
}
function read(form:FormData) {
  return {role:form.get('role'),resource_id:form.get('resource')||null,permissions:Object.fromEntries(Object.keys(descriptions).flatMap(key=>{
    const value=form.get(key);
    return value==='allow'||value==='deny'?[[key,value==='allow']]:[];
  }))};
}
export function Team({data}:{data:ProSnapshot}) {
  const path=`/pro/${data.shop.slug}/team`;
  const {data:team,error,load}=useLive<TeamData>(path,`/pro/${data.shop.slug}/events`);
  const mutation=useMutation();
  const [invite,setInvite]=useState<Invitation>();
  const [editor,setEditor]=useState<string>();
  function send(event:FormEvent<HTMLFormElement>,member?:Member) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const fields=read(form);
    void mutation.run(async()=>{
      if (member) {
        await api(path+'/'+member.user_id,{action:'edit',member:fields});
        setEditor(undefined);
      } else setInvite(await api<Invitation>(path+'/invite',{...fields,phone:form.get('phone')}));
      await load();
    });
  }
  if (!team) return <p role={error?'alert':'status'}>{error || 'Chargement de l’équipe…'}</p>;
  return <div className="field-grid">
    <form className="field-card field-form field-fit" onSubmit={send}>
      <h2>Inviter un membre</h2>
      <label>Numéro WhatsApp<input name="phone" type="tel" required maxLength={40}/></label>
      <MemberFields data={data}/>
      <button disabled={mutation.busy}>Créer l’invitation</button>
      {invite && <div className="field-stack">
        <label>Lien valable 48 heures<input readOnly value={invite.url} onFocus={event=>event.currentTarget.select()}/></label>
        {invite.whatsapp && <a className="field-button secondary" href={invite.whatsapp}>Partager sur WhatsApp</a>}
      </div>}
    </form>
    <section className="field-card field-stack">
      <h2>Membres</h2>
      {(error||mutation.error)&&<p role="alert" className="field-error">{error||mutation.error}</p>}
      {team.members.map(member=>{
        const editable=member.role!=='owner'&&member.user_id!==data.member.id&&(data.member.role==='owner'||member.role!=='manager');
        return <article className="field-divider field-stack" key={member.user_id}>
          <p><strong>{roleLabels[member.role]}</strong> · {member.active?'Actif':'Suspendu'} {member.phone&&' · '+member.phone}</p>
          {editable && <div className="field-row">
            <button className="secondary" disabled={mutation.busy} onClick={()=>setEditor(editor===member.user_id?undefined:member.user_id)}>Permissions</button>
            <button className="secondary" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{await api(path+'/'+member.user_id,{action:member.active?'suspend':'reactivate'});await load();})}>{member.active?'Suspendre':'Réactiver'}</button>
            <button className="secondary" disabled={mutation.busy} onClick={()=>{if(confirm('Retirer ce membre du commerce ?')) void mutation.run(async()=>{await api(path+'/'+member.user_id,{action:'remove'});await load();});}}>Retirer</button>
          </div>}
          {editor===member.user_id&&<form className="field-form" onSubmit={event=>send(event,member)}><MemberFields data={data} member={member}/><button disabled={mutation.busy}>Enregistrer</button></form>}
        </article>;
      })}
      <h3>Invitations en cours</h3>
      {!team.invitations.length && <p>Aucune invitation en cours.</p>}
      {team.invitations.map(item=><div className="field-row" key={item.digest}><p>{roleLabels[item.role]} · expire le {time(item.expires_at)} {item.phone&&' · '+item.phone}</p>
        {(data.member.role==='owner'||item.role!=='manager')&&<button className="secondary" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{await api(path+'/invite/'+item.digest,undefined,'DELETE');await load();})}>Révoquer</button>}
      </div>)}
    </section>
  </div>;
}
