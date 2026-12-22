import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from './auth';
import { log,shopBySlug,touch } from './commerce';
import type { Config } from './config';
import { one,type Database } from './db';
import { HttpError,route } from './http';
import { slug,text,uuid } from './model';
import { settle } from './sms';

export function adminRoutes(db: Database, config: Config) {
  const router = Router();
  router.use('/admin',(req,res,next) => {
    void currentUser(db,config,req).then(user => {
      if (!config.ADMIN_PHONES.split(',').map(value => value.trim()).includes(user.phone))
        throw new HttpError(403,'Espace réservé à l’administration.');
      res.locals.admin = user;
      next();
    }).catch(next);
  });
  router.get('/admin',route(async (_req,res) => {
    const shops = (await db.query('SELECT slug,name,city,sms_balance,demo FROM shops ORDER BY name,id')).rows;
    const packs = (await db.query('SELECT id,credits,price_dh FROM sms_packs ORDER BY credits')).rows;
    const failures = (await db.query(`SELECT n.id,s.slug,n.event,n.state,n.attempt_at FROM notifications n JOIN shops s ON s.id=n.shop_id
      WHERE n.state IN ('failed','unknown','no_balance','disabled') ORDER BY n.attempt_at DESC LIMIT 100`)).rows;
    res.json({shops,packs,failures,provider:config.SMS_HTTP_URL ? 'configuré' : 'désactivé'});
  }));
  router.post('/admin/packs',route(async (req,res) => {
    const input = z.object({id:z.string().regex(/^[a-z0-9-]{1,24}$/),credits:z.number().int().min(1).max(100000),priceDh:z.number().int().min(0).max(1000000)}).parse(req.body);
    await db.query(`INSERT INTO sms_packs VALUES ($1,$2,$3) ON CONFLICT(id) DO UPDATE SET credits=EXCLUDED.credits,price_dh=EXCLUDED.price_dh`,
      [input.id,input.credits,input.priceDh]);
    res.status(204).end();
  }));
  router.post('/admin/activate',route(async (req,res) => {
    const input = z.object({shop:slug,pack:text(24),reference:text(100)}).parse(req.body);
    const outcome = await db.transaction(async tx => {
      const shop = await shopBySlug(tx,input.shop,true);
      if (shop.demo) throw new HttpError(409,'Les crédits de démonstration sont désactivés.');
      const pack = await one<{credits:number}>(tx,'SELECT credits FROM sms_packs WHERE id=$1',[input.pack]);
      if (!pack) throw new HttpError(404,'Pack introuvable.');
      const previous = await one<{pack_id:string}>(tx,`SELECT pack_id FROM sms_movements WHERE shop_id=$1 AND kind='pack' AND reference=$2`,[shop.id,input.reference]);
      if (previous) {
        if (previous.pack_id !== input.pack) throw new HttpError(409,'Référence de paiement déjà utilisée pour un autre pack.');
        return {balance:shop.sms_balance,added:0};
      }
      await tx.query(`INSERT INTO sms_movements (shop_id,delta,kind,reference,pack_id,actor_id) VALUES ($1,$2,'pack',$3,$4,$5)`,
        [shop.id,pack.credits,input.reference,input.pack,res.locals.admin.id]);
      await tx.query('UPDATE shops SET sms_balance=sms_balance+$2 WHERE id=$1',[shop.id,pack.credits]);
      await log(tx,shop.id,res.locals.admin.id,null,'activation du pack '+input.pack);
      await touch(tx,shop.id);
      return {balance:shop.sms_balance+pack.credits,added:pack.credits};
    });
    res.json(outcome);
  }));
  router.post('/admin/reconcile',route(async (req,res) => {
    const input = z.object({shop:slug,id:uuid,state:z.enum(['sent','failed']),providerId:text(200).optional()}).parse(req.body);
    if (input.state === 'sent' && !input.providerId) throw new HttpError(400,'Référence fournisseur requise.');
    const shop = await shopBySlug(db,input.shop);
    if (!await settle(db,shop.id,input.id,input.state,input.providerId,res.locals.admin.id)) throw new HttpError(409,'Envoi déjà rapproché ou introuvable.');
    res.status(204).end();
  }));
  return router;
}
