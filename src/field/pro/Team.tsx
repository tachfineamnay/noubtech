import { t } from '../lang';
import { useState,type FormEvent } from 'react';
import { OwnershipTransfer } from './Ownership';
import { api } from '../api';
import { useLive,useMutation } from '../live';
import { plural,roleLabels,time,type Permissions,type ProSnapshot,type Role } from '../types';

const descriptions:Record<keyof Permissions,string>={
  numbers:t('Voir les numéros'),
  pause:t('Pause et fermeture'),
  reservations:t('Réservations'),
  priority:t('Priorité'),
  team:t('Gérer l’équipe'),
  sms:t('Gérer les crédits SMS'),
};
type Member = {user_id:string;role:Role;permissions:Partial<Permissions>;resource_id:string|null;active:boolean;phone?:string};
type TeamData = {members:Member[];invitations:{digest:string;role:Role;expires_at:string;phone?:string}[]};
type Invitation = {url:string;whatsapp?:string};

function MemberFields({data,member}:{data:ProSnapshot;member?:Member}) {
  const [role,setRole]=useState<Role>(member?.role ?? 'employee');
  return <>
    <label>{t('Rôle')}<select name="role" value={role} onChange={event=>setRole(event.target.value as Role)}>
      {Object.entries(roleLabels).filter(([key])=>key!=='owner'&&(key!=='manager'||data.member.role==='owner')).map(([key,title])=><option key={key} value={key}>{t(title)}</option>)}
    </select></label>
    {role==='employee' && <label>{t('Ressource affectée')}<select name="resource" defaultValue={member?.resource_id ?? ''}><option value="">{t('Toutes les ressources')}</option>{data.resources.map(item=><option key={item.id} value={item.id}>{item.name}{item.available===false?' · En pause':''}</option>)}</select></label>}
    {role!=='viewer' && <details><summary>{t('Droits particuliers (facultatif)')}</summary><div className="field-form-grid">{Object.entries(descriptions).map(([key,title])=><label key={key}>{title}
      <select name={key} defaultValue={member?.permissions[key as keyof Permissions]===undefined?'default':member.permissions[key as keyof Permissions]?'allow':'deny'}>
        <option value="default">{t('Selon le rôle')}</option>
        {(data.member.role==='owner'||data.member.permissions[key as keyof Permissions])&&<option value="allow">{t('Autoriser')}</option>}
        <option value="deny">{t('Refuser')}</option>
      </select></label>)}</div></details>}
  </>;
}

function read(form:FormData) {
  return {role:form.get('role'),resource_id:form.get('resource')||null,permissions:Object.fromEntries(Object.keys(descriptions).flatMap(key=>{
    const value=form.get(key);
    return value==='allow'||value==='deny'?[[key,value==='allow']]:[];
  }))};
}

function permissionSummary(member:Member):string {
  const overrides=Object.entries(member.permissions)
    .filter(([,value])=>value!==undefined)
    .map(([key,value])=>`${descriptions[key as keyof Permissions]} : ${value?'oui':'non'}`);
  return overrides.length ? overrides.join(', ') : t('Droits habituels du rôle');
}

export function Team({data}:{data:ProSnapshot}) {
  const path=`/pro/${data.shop.slug}/team`;
  const {data:team,error,load}=useLive<TeamData>(path,`/pro/${data.shop.slug}/events`);
  const mutation=useMutation();
  const [invite,setInvite]=useState<Invitation>();
  const [editor,setEditor]=useState<string>();
  const [confirmRemove,setConfirmRemove]=useState<string>();
  const [saved,setSaved]=useState('');

  function send(event:FormEvent<HTMLFormElement>,member?:Member) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const fields=read(form);
    void mutation.run(async()=>{
      setSaved('');
      if (member) {
        await api(path+'/'+member.user_id,{action:'edit',member:fields});
        setEditor(undefined);
        setSaved(t('Membre mis à jour.'));
      } else {
        setInvite(await api<Invitation>(path+'/invite',{...fields,phone:form.get('phone')}));
        setSaved(t('Invitation créée.'));
      }
      await load();
    });
  }

  if (!team) {
    if (error) return <p role="alert" className="field-error">{error} <button type="button" className="secondary" onClick={()=>void load()}>{t('Réessayer')}</button></p>;
    return <section className="field-card field-stack" role="status" aria-busy="true">
      <span className="field-skeleton field-skeleton-title" />
      <span className="field-skeleton field-skeleton-block" />
    </section>;
  }

  const activeCount=team.members.filter(m=>m.active).length;

  return <div className="field-grid-2">
    <section className="field-card field-stack">
      <div className="field-row-between">
        <div>
          <h2>{t('Membres de l’équipe')}</h2>
          <p className="field-muted field-meta-line field-tabular">{t('{v1} sur {v2}', { v1: plural(activeCount,t('membre actif'),t('membres actifs')), v2: team.members.length })}</p>
        </div>
      </div>
      {(error||mutation.error)&&<p role="alert" className="field-error">{error||mutation.error}</p>}
      {saved&&<p role="status" className="field-meta-line">{saved}</p>}
      {team.members.map(member=>{
        const editable=member.role!=='owner'&&member.user_id!==data.member.id&&(data.member.role==='owner'||member.role!=='manager');
        const resourceName=member.role==='employee'
          ? (member.resource_id ? data.resources.find(item=>item.id===member.resource_id)?.name ?? t('Ressource supprimée') : t('Toutes les ressources'))
          : null;
        return <article className="field-divider field-stack" key={member.user_id}>
          <div className="field-stack-tight">
            <p className="field-status-line">
              <strong>{t(roleLabels[member.role])}</strong>
              <span className="field-muted field-meta-line">
                {member.active?t('Actif'):t('Suspendu')}
                {member.phone&&` · ${member.phone}`}
                {resourceName&&` · ${resourceName}`}
                {member.user_id===data.member.id&&' · Vous'}
              </span>
            </p>
            <p className="field-muted field-meta-line">{permissionSummary(member)}</p>
          </div>
          {editable && <div className="field-row">
            <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setEditor(editor===member.user_id?undefined:member.user_id)}>
              {editor===member.user_id?t('Fermer'):t('Modifier')}
            </button>
            <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{
              setSaved('');
              await api(path+'/'+member.user_id,{action:member.active?'suspend':'reactivate'});
              await load();
              setSaved(member.active?'Membre suspendu.':'Membre réactivé.');
            })}>{member.active?t('Suspendre'):t('Réactiver')}</button>
            <button type="button" className="secondary" disabled={mutation.busy} onClick={()=>setConfirmRemove(member.user_id)}>{t('Retirer')}</button>
          </div>}
          {confirmRemove===member.user_id&&<div className="field-inline-form field-confirm-box field-stack-tight" role="alertdialog" aria-label={t('Confirmer le retrait')}>
            <strong>{t('Retirer ce membre du commerce ?')}</strong>
            <div className="field-row">
              <button type="button" className="field-cta-coral" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{
                setSaved('');
                await api(path+'/'+member.user_id,{action:'remove'});
                setConfirmRemove(undefined);
                await load();
                setSaved('Membre retiré.');
              })}>{t('Confirmer le retrait')}</button>
              <button type="button" className="secondary" onClick={()=>setConfirmRemove(undefined)}>{t('Annuler')}</button>
            </div>
          </div>}
          {editor===member.user_id&&<form className="field-inline-form field-form" onSubmit={event=>send(event,member)}>
            <MemberFields data={data} member={member}/>
            <div className="field-row">
              <button disabled={mutation.busy}>{mutation.busy?t('Enregistrement…'):t('Enregistrer')}</button>
              <button type="button" className="secondary" onClick={()=>setEditor(undefined)}>{t('Annuler')}</button>
            </div>
          </form>}
        </article>;
      })}
      <div className="field-divider field-stack">
        <h3>{t('Invitations en cours')}</h3>
        {!team.invitations.length && <p className="field-muted">{t('Aucune invitation en cours.')}</p>}
        {team.invitations.map(item=><div className="field-row-between field-divider" key={item.digest}>
          <p className="field-meta-line">{t(roleLabels[item.role])}{' '}{t('· expire le')}{' '}{time(item.expires_at)} {item.phone&&' · '+item.phone}</p>
          {(data.member.role==='owner'||item.role!=='manager')&&<button type="button" className="secondary" disabled={mutation.busy} onClick={()=>void mutation.run(async()=>{
            setSaved('');
            await api(path+'/invite/'+item.digest,undefined,'DELETE');
            await load();
            setSaved('Invitation révoquée.');
          })}>{t('Révoquer')}</button>}
        </div>)}
      </div>
    </section>

    <form className="field-card field-form field-fit" onSubmit={send}>
      <h2>{t('Inviter un membre')}</h2>
      <label>{t('Numéro WhatsApp')}<input name="phone" type="tel" required maxLength={40} placeholder={t('Ex. 06 00 00 00 00')}/></label>
      <MemberFields data={data}/>
      <button disabled={mutation.busy}>{mutation.busy?t('Création…'):t('Créer l’invitation')}</button>
      {invite && <div className="field-inline-form field-stack">
        <label>{t('Lien valable 48 heures')}<input readOnly value={invite.url} onFocus={event=>event.currentTarget.select()}/></label>
        {invite.whatsapp && <a className="field-button secondary" href={invite.whatsapp}>{t('Partager sur WhatsApp')}</a>}
      </div>}
    </form>
    {data.member.role==='owner' && <OwnershipTransfer slug={data.shop.slug} members={team.members.filter(member=>member.active&&member.user_id!==data.member.id)
      .map(member=>({user_id:member.user_id,label:t(roleLabels[member.role])+(member.phone?' · '+member.phone:'')}))}/>}
  </div>;
}
