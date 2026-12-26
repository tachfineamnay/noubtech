import { Router } from 'express';
import { z } from 'zod';
import { currentUser,digest,token } from './auth';
import { access,log,touch } from './commerce';
import type { Config } from './config';
import { bypassRls,one,setTenant,type Connection,type Database } from './db';
import { HttpError,phone,route } from './http';
import { permissions,rights,roles,slug,tokenInput,uuid,type Member } from './model';

const memberInput = z.object({
  role:z.enum(roles).exclude(['owner']),
  permissions:z.partialRecord(z.enum(permissions),z.boolean()).default({}),
  resource_id:uuid.nullable().default(null),
});
async function scopeMember(tx: Connection, shopId: string, input: z.infer<typeof memberInput>) {
  if (input.resource_id && (input.role !== 'employee' || !await one(tx,'SELECT id FROM resources WHERE shop_id=$1 AND id=$2',[shopId,input.resource_id])))
    throw new HttpError(400,'Affectation de ressource invalide.');
}
function canManage(actor: Member, target: string) {
  if (!rights(actor).team || target === 'owner' || actor.role !== 'owner' && target === 'manager')
    throw new HttpError(403,'Permission équipe insuffisante.');
}
export function teamRoutes(db: Database, config: Config) {
  const router = Router();
  router.get('/pro/:shop/team',route((req,res) => db.transaction(async db => {
    const {shop,member} = await access(db,config,req,slug.parse(req.params.shop));
    canManage(member,'employee');
    const {rows} = await db.query<{user_id:string,role:string,permissions:unknown,resource_id:string|null,active:boolean,phone:string}>(`
      SELECT m.user_id,m.role,m.permissions,m.resource_id,m.active,u.phone FROM members m JOIN pro_users u ON u.id=m.user_id
      WHERE m.shop_id=$1 ORDER BY m.role,m.user_id`,[shop.id]);
    const invites = await db.query<{digest:string;role:string;expires_at:Date;phone:string}>(
      `SELECT digest,role,expires_at,phone FROM invitations WHERE shop_id=$1 AND expires_at>now() ORDER BY expires_at DESC`,[shop.id]);
    res.json({
      members:rows.map(({phone:number,...row}) => ({...row,phone:rights(member).numbers ? number : undefined})),
      invitations:invites.rows.map(({phone:number,...row}) => ({...row,phone:rights(member).numbers ? number : undefined})),
    });
  })));
  router.post('/pro/:shop/team/invite',route(async (req,res) => {
    const input = memberInput.extend({phone:z.string().max(40).transform(phone)}).parse(req.body);
    const result = await db.transaction(async tx => {
      const {shop,member,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      canManage(member,input.role);
      if (member.role !== 'owner' && Object.entries(rights(input)).some(([key,enabled]) => enabled && !rights(member)[key]))
        throw new HttpError(403,'Vous ne pouvez déléguer une permission que vous détenez.');
      await scopeMember(tx,shop.id,input);
      if (await one(tx,`SELECT 1 FROM members m JOIN pro_users u ON u.id=m.user_id WHERE m.shop_id=$1 AND u.phone=$2`,[shop.id,input.phone]))
        throw new HttpError(409,'Ce numéro fait déjà partie de l’équipe.');
      await tx.query('DELETE FROM invitations WHERE shop_id=$1 AND phone=$2',[shop.id,input.phone]);
      const value = token();
      await tx.query(`INSERT INTO invitations VALUES ($1,$2,$3,$4,$5,$6,$7,now()+interval '2 days')`,
        [digest(config,'invite',value),shop.id,input.phone,input.role,input.permissions,input.resource_id,user.id]);
      await log(tx,shop.id,user.id,null,'invitation équipe',{role:input.role,resource_id:input.resource_id});
      await touch(tx,shop.id);
      const url = new URL('/invitation/'+value,config.APP_URL).href;
      return {url,whatsapp:rights(member).numbers ? 'https://wa.me/'+input.phone.slice(1)+'?text='+encodeURIComponent('Votre invitation Noubtech.ma : '+url) : undefined};
    });
    res.status(201).json(result);
  }));
  router.delete('/pro/:shop/team/invite/:key',route(async (req,res) => {
    const key = z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.key);
    await db.transaction(async tx => {
      const {shop,member,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      const invite = await one<{role:string}>(tx,'SELECT role FROM invitations WHERE shop_id=$1 AND digest=$2',[shop.id,key]);
      if (!invite) throw new HttpError(404,'Invitation introuvable.');
      canManage(member,invite.role);
      await tx.query('DELETE FROM invitations WHERE shop_id=$1 AND digest=$2',[shop.id,key]);
      await log(tx,shop.id,user.id,null,'invitation révoquée',{role:invite.role});
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/team/:id',route(async (req,res) => {
    const input = z.discriminatedUnion('action',[
      z.object({action:z.literal('edit'),member:memberInput}),
      z.object({action:z.enum(['suspend','reactivate','remove'])}),
    ]).parse(req.body);
    const id = uuid.parse(req.params.id);
    await db.transaction(async tx => {
      const {shop,member,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      const target = await one<Member>(tx,'SELECT role,permissions,resource_id FROM members WHERE shop_id=$1 AND user_id=$2',[shop.id,id]);
      if (!target) throw new HttpError(404,'Membre introuvable.');
      canManage(member,target.role);
      if (user.id === id) throw new HttpError(403,'Demandez à un autre responsable de modifier votre accès.');
      if (input.action === 'edit') {
        canManage(member,input.member.role);
        if (member.role !== 'owner' && Object.entries(rights(input.member)).some(([key,enabled]) => enabled && !rights(member)[key]))
          throw new HttpError(403,'Vous ne pouvez déléguer une permission que vous détenez.');
        await scopeMember(tx,shop.id,input.member);
        await tx.query('UPDATE members SET role=$3,permissions=$4,resource_id=$5 WHERE shop_id=$1 AND user_id=$2',
          [shop.id,id,input.member.role,input.member.permissions,input.member.resource_id]);
      } else if (input.action === 'remove') {
        await tx.query('DELETE FROM members WHERE shop_id=$1 AND user_id=$2',[shop.id,id]);
      } else {
        await tx.query('UPDATE members SET active=$3 WHERE shop_id=$1 AND user_id=$2',[shop.id,id,input.action === 'reactivate']);
      }
      await log(tx,shop.id,user.id,null,`équipe · ${input.action} · ${id}`,{
        action:input.action,
        target_user_id:id,
        previous_role:target.role,
        ...(input.action==='edit'?{role:input.member.role,resource_id:input.member.resource_id}:{}),
      });
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/ownership',route(async (req,res) => {
    const input = z.object({userId:uuid}).parse(req.body);
    await db.transaction(async tx => {
      const {shop,member,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      if (member.role !== 'owner') throw new HttpError(403,'Seul le propriétaire peut transférer le commerce.');
      if (input.userId === user.id || !await one(tx,'SELECT 1 FROM members WHERE shop_id=$1 AND user_id=$2 AND active',[shop.id,input.userId]))
        throw new HttpError(404,'Choisissez un membre actif de l’équipe.');
      await tx.query(`INSERT INTO ownership_transfers VALUES ($1,$2,$3,now()+interval '2 days')
        ON CONFLICT (shop_id) DO UPDATE SET from_user=EXCLUDED.from_user,to_user=EXCLUDED.to_user,expires_at=EXCLUDED.expires_at`,[shop.id,user.id,input.userId]);
      await log(tx,shop.id,user.id,null,'transfert de propriété proposé',{target_user_id:input.userId});
      await touch(tx,shop.id);
    });
    res.status(201).json({ok:true});
  }));
  router.delete('/pro/:shop/ownership',route(async (req,res) => {
    await db.transaction(async tx => {
      const {shop,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      if (!await one(tx,'DELETE FROM ownership_transfers WHERE shop_id=$1 AND (from_user=$2 OR to_user=$2) RETURNING shop_id',[shop.id,user.id]))
        throw new HttpError(404,'Aucun transfert en attente.');
      await log(tx,shop.id,user.id,null,'transfert de propriété annulé');
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/ownership/accept',route(async (req,res) => {
    await db.transaction(async tx => {
      const {shop,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      const offer = await one<{from_user:string}>(tx,
        'DELETE FROM ownership_transfers WHERE shop_id=$1 AND to_user=$2 AND expires_at>now() RETURNING from_user',[shop.id,user.id]);
      // Un propriétaire qui a changé entre-temps ne peut plus céder le commerce.
      if (!offer || !await one(tx,`UPDATE members SET role='manager',permissions='{}' WHERE shop_id=$1 AND user_id=$2 AND role='owner' RETURNING user_id`,[shop.id,offer.from_user]))
        throw new HttpError(404,'Aucun transfert en attente.');
      await tx.query(`UPDATE members SET role='owner',permissions='{}',resource_id=NULL WHERE shop_id=$1 AND user_id=$2`,[shop.id,user.id]);
      await log(tx,shop.id,user.id,null,'transfert de propriété accepté',{previous_owner:offer.from_user});
      await touch(tx,shop.id);
    });
    res.json({ok:true});
  }));
  router.post('/invitation/:token',route(async (req,res) => {
    const key = digest(config,'invite',tokenInput.parse(req.params.token));
    const result = await bypassRls(db).transaction(async tx => {
      const user = await currentUser(tx,config,req);
      const invite = await one<{shop_id:string;phone:string;role:string;permissions:unknown;resource_id:string|null}>(tx,
        'SELECT * FROM invitations WHERE digest=$1 AND expires_at>now()',[key]);
      if (!invite || invite.phone !== user.phone) throw new HttpError(404,'Invitation introuvable, expirée ou destinée à un autre numéro.');
      await setTenant(tx,invite.shop_id);
      const shop = await one<{slug:string}>(tx,'SELECT slug FROM shops WHERE id=$1 FOR UPDATE',[invite.shop_id]);
      if (!shop || !await one(tx,'DELETE FROM invitations WHERE digest=$1 AND expires_at>now() RETURNING digest',[key]))
        throw new HttpError(404,'Invitation introuvable.');
      await tx.query(`INSERT INTO members (shop_id,user_id,role,permissions,resource_id) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (shop_id,user_id) DO NOTHING`,[invite.shop_id,user.id,invite.role,invite.permissions,invite.resource_id]);
      await log(tx,invite.shop_id,user.id,null,'invitation acceptée',{role:invite.role,resource_id:invite.resource_id});
      await touch(tx,invite.shop_id);
      return {slug:shop.slug};
    });
    res.json(result);
  }));
  return router;
}
