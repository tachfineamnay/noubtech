import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { access,log,shopBySlug,touch,visibleShop } from './commerce';
import type { Config } from './config';
import { one,withTenant,type Database } from './db';
import { HttpError,limit,phone,route } from './http';
import { resourceScope,rights,slug,text,tokenInput,uuid,type Member } from './model';
import { appendReviewTicketEvent,availableSms,createReview,enqueueReviewSms,findReview,googleDestination,manualChannels,publicReview,recentPhoneReview,
  reviewEnabled,reviewForTicket,reviewLink,reviewMessage,reviewPath,reviewVisible,ticketNumber,type ReviewRequest } from './reviews';
import { findTicket } from './tickets';

const settingsInput=z.object({
  google:z.string().trim().max(2048),enabled:z.boolean(),automatic:z.boolean(),
  reminderMinutes:z.number().int().min(1).max(10079),reminderSms:z.boolean(),
  startRating:z.number().min(0).max(5).nullable(),startCount:z.number().int().min(0).max(2147483647).nullable(),
});
const requestInput=z.object({
  ticketId:uuid.optional(),resourceId:uuid.optional(),name:z.string().trim().max(60).optional(),
  phone:z.string().trim().max(40).optional(),consent:z.boolean().default(false),channel:z.enum(manualChannels),
});
const customerInput=z.discriminatedUnion('action',[
  z.object({action:z.enum(['display','later','decline'])}),
  z.object({action:z.literal('feedback'),message:text(1600)}),
]);
const channels={screen:'écran automatique',whatsapp:'WhatsApp',sms:'SMS',qr:'QR',link:'lien à copier'};
function reviewScope(member:Member) {
  const scope=resourceScope(member);
  if (member.role==='employee'&&!scope) throw new HttpError(403,'Affectez une ressource à cet employé pour utiliser les demandes d’avis.');
  return scope;
}
export function reviewRoutes(db:Database,config:Config) {
  const router=Router();
  router.get('/pro/:shop/reviews',route((req,res)=>db.transaction(async db=>{
    const {shop,member}=await access(db,config,req,slug.parse(req.params.shop));
    const scope=reviewScope(member);
    const stats=await one(db,`SELECT
      count(*) FILTER(WHERE r.source='automatic')::int AS automatic,
      count(*) FILTER(WHERE r.source='manual')::int AS manual,
      count(r.displayed_at)::int AS displayed,
      count(r.whatsapp_opened_at)::int AS "whatsappOpened",
      count(*) FILTER(WHERE n.state='sent')::int AS "sentConfirmed",
      count(r.clicked_at)::int AS clicks,
      count(r.observed_at)::int AS observed
      FROM review_requests r
      LEFT JOIN notifications n ON n.shop_id=r.shop_id AND n.review_id=r.id AND n.event='review_request'
      WHERE r.shop_id=$1 AND ($2::uuid IS NULL OR r.resource_id=$2)`,[shop.id,scope]);
    const unread=await one<{count:number}>(db,`SELECT count(*)::int AS count FROM private_feedback f JOIN review_requests r ON r.shop_id=f.shop_id AND r.id=f.review_id
      WHERE f.shop_id=$1 AND ($2::uuid IS NULL OR r.resource_id=$2) AND f.read_at IS NULL`,[shop.id,scope]);
    const {rows:feedback}=await db.query(`SELECT f.id,f.message,f.created_at,f.read_at,r.ticket_id
      FROM private_feedback f JOIN review_requests r ON r.shop_id=f.shop_id AND r.id=f.review_id
      WHERE f.shop_id=$1 AND ($2::uuid IS NULL OR r.resource_id=$2) ORDER BY f.read_at IS NOT NULL,f.created_at DESC LIMIT 100`,[shop.id,scope]);
    const {rows:requests}=await db.query(`SELECT r.id,r.ticket_id,r.resource_id,r.source,r.channel,r.state,r.created_at,
      r.displayed_at,r.whatsapp_opened_at,r.clicked_at,r.observed_at,r.copied_at,r.reminded_at,r.later_at,r.declined_at,r.expires_at,r.expired_at,n.state AS sms_state
      FROM review_requests r LEFT JOIN notifications n ON n.shop_id=r.shop_id AND n.review_id=r.id AND n.event='review_request'
      WHERE r.shop_id=$1 AND ($2::uuid IS NULL OR r.resource_id=$2) ORDER BY r.created_at DESC LIMIT 100`,[shop.id,scope]);
    res.json({stats:{...stats,unread:unread!.count},feedback,requests,canSms:Boolean(config.SMS_HTTP_URL)&&!shop.demo,
      settings:{enabled:shop.reviews_enabled,configured:Boolean(shop.google_review_url),automatic:shop.reviews_automatic,
        google:shop.google_place_id ?? shop.google_review_url ?? '',url:shop.google_review_url,reminderMinutes:shop.review_reminder_minutes,
        reminderSms:shop.review_reminder_sms,startRating:shop.google_start_rating===null?null:Number(shop.google_start_rating),startCount:shop.google_start_count},
    });
  })));
  router.post('/pro/:shop/reviews/settings',route(async (req,res)=>{
    const input=settingsInput.parse(req.body);
    await db.transaction(async tx=>{
      const {shop,member,user}=await access(tx,config,req,slug.parse(req.params.shop),{write:true,lock:true});
      if (!['owner','manager'].includes(member.role)) throw new HttpError(403,'Réglages réservés au responsable.');
      const destination=input.google ? googleDestination(input.google) : null;
      await tx.query(`UPDATE shops SET google_place_id=$2,google_review_url=$3,reviews_enabled=$4,reviews_automatic=$5,
        review_reminder_minutes=$6,review_reminder_sms=$7,google_start_rating=$8,google_start_count=$9 WHERE id=$1`,
      [shop.id,destination?.placeId??null,destination?.url??null,input.enabled,input.automatic,input.reminderMinutes,input.reminderSms,input.startRating,input.startCount]);
      await log(tx,shop.id,user.id,null,'réglages avis');
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/reviews',route(async (req,res)=>{
    const shopSlug=slug.parse(req.params.shop);
    const input=requestInput.parse(req.body);
    const pre=await db.transaction(tx=>access(tx,config,req,shopSlug,{write:true}));
    await limit(db,`review-manual:${pre.shop.id}:${pre.user.id}`,30,3600);
    const result=await db.transaction(async tx=>{
      const {shop,member,user}=await access(tx,config,req,shopSlug,{write:true,lock:true});
      if (!reviewEnabled(shop)) throw new HttpError(409,'Activez les avis et configurez le lien Google du commerce.');
      const scope=reviewScope(member);
      const ticket=input.ticketId ? await findTicket(tx,shop,input.ticketId,scope) : undefined;
      if (ticket && !['done','picked_up','cancelled'].includes(ticket.status)) throw new HttpError(409,'Ce ticket n’est pas clôturé.');
      if (ticket && input.channel==='whatsapp' && !rights(member).numbers)
        throw new HttpError(403,'La permission de voir les numéros est requise pour ouvrir WhatsApp sur ce ticket.');
      if (scope&&input.resourceId&&input.resourceId!==scope) throw new HttpError(404,'Ressource introuvable.');
      const resource=scope??input.resourceId;
      if (!ticket && resource && !await one(tx,'SELECT id FROM resources WHERE shop_id=$1 AND id=$2',[shop.id,resource]))
        throw new HttpError(404,'Ressource introuvable.');
      const number=ticket ? ticketNumber(config,ticket) : input.phone ? phone(input.phone) : null;
      const existing=(ticket && await reviewForTicket(tx,shop,ticket.id)) || (number && await recentPhoneReview(tx,config,shop,number));
      if (existing) {
        if (scope&&existing.resource_id!==scope) throw new HttpError(409,'Une demande récente empêche cette sollicitation.');
        const channel=existing.channel==='link'&&existing.copied_at?'lien copié':channels[existing.channel];
        throw new HttpError(409,`Avis déjà demandé le ${new Intl.DateTimeFormat('fr-MA',{timeZone:'Africa/Casablanca',dateStyle:'short',timeStyle:'short'}).format(new Date(existing.created_at))} · ${channel}.`);
      }
      if (!number) throw new HttpError(400,'Un numéro client joignable est requis.');
      if (input.channel==='sms') {
        if (!config.SMS_HTTP_URL || shop.demo) throw new HttpError(503,'Le fournisseur SMS de ce commerce est indisponible.');
        if (!await availableSms(tx,shop)) throw new HttpError(409,'Solde SMS insuffisant. Choisissez un autre canal ou rechargez le pack.');
      }
      const request=await createReview(tx,config,shop,{ticket,number,actor:user.id,name:ticket?undefined:input.name,
        resourceId:resource,consent:input.consent,source:'manual',channel:input.channel});
      const link=reviewLink(config,shop,request);
      const whatsapp=input.channel==='whatsapp' ? 'https://wa.me/'+number.slice(1)+'?text='+encodeURIComponent(reviewMessage(shop,link)) : undefined;
      if (input.channel==='sms') await enqueueReviewSms(tx,config,shop,request,number);
      await log(tx,shop.id,user.id,ticket?.id??null,'avis manuel · '+channels[input.channel]);
      await touch(tx,shop.id);
      return {id:request.id,link,whatsapp,qr:input.channel==='qr'?'/api/pro/'+shop.slug+'/reviews/'+request.id+'/qr':undefined};
    });
    res.status(201).json(result);
  }));
  router.get('/pro/:shop/reviews/:id/status',route((req,res)=>db.transaction(async db=>{
    const {shop,member}=await access(db,config,req,slug.parse(req.params.shop));
    const result=await one(db,`SELECT n.state FROM notifications n JOIN review_requests r ON r.shop_id=n.shop_id AND r.id=n.review_id
      WHERE n.shop_id=$1 AND n.review_id=$2 AND n.event='review_request' AND ($3::uuid IS NULL OR r.resource_id=$3)`,
    [shop.id,uuid.parse(req.params.id),reviewScope(member)]);
    if (!result) throw new HttpError(404,'Demande SMS introuvable.');
    res.json(result);
  })));
  router.post('/pro/:shop/reviews/:id/copied',route(async (req,res)=>{
    await db.transaction(async tx=>{
      const {shop,member}=await access(tx,config,req,slug.parse(req.params.shop),{write:true,lock:true});
      const result=await one(tx,`UPDATE review_requests SET copied_at=coalesce(copied_at,now())
        WHERE shop_id=$1 AND id=$2 AND source='manual' AND expires_at>now() AND declined_at IS NULL
          AND ($3::uuid IS NULL OR resource_id=$3) RETURNING id`,[shop.id,uuid.parse(req.params.id),reviewScope(member)]);
      if (!result) throw new HttpError(404,'Demande d’avis introuvable.');
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/reviews/:id/whatsapp-opened',route(async (req,res)=>{
    await db.transaction(async tx=>{
      const {shop,member,user}=await access(tx,config,req,slug.parse(req.params.shop),{write:true,lock:true});
      const id=uuid.parse(req.params.id);
      const scope=reviewScope(member);
      const current=await one<ReviewRequest>(tx,`SELECT * FROM review_requests
        WHERE shop_id=$1 AND id=$2 AND channel='whatsapp' AND expires_at>now() AND declined_at IS NULL
          AND ($3::uuid IS NULL OR resource_id=$3)`,[shop.id,id,scope]);
      if (!current) throw new HttpError(404,'Demande WhatsApp introuvable.');
      if (!current.whatsapp_opened_at) {
        await tx.query('UPDATE review_requests SET whatsapp_opened_at=now() WHERE shop_id=$1 AND id=$2',[shop.id,id]);
        await appendReviewTicketEvent(tx,shop.id,current.ticket_id,'review.whatsapp_opened',user.id,
          `ticket:${current.ticket_id}:review:${id}:whatsapp-opened`,{reviewId:id,channel:'whatsapp'});
        await log(tx,shop.id,user.id,current.ticket_id,'avis · composeur WhatsApp ouvert');
        await touch(tx,shop.id);
      }
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/reviews/:id/observed',route(async (req,res)=>{
    await db.transaction(async tx=>{
      const {shop,member,user}=await access(tx,config,req,slug.parse(req.params.shop),{write:true,lock:true});
      if (!['owner','manager'].includes(member.role))
        throw new HttpError(403,'La confirmation d’un avis Google constaté est réservée au responsable.');
      const id=uuid.parse(req.params.id);
      const current=await one<ReviewRequest>(tx,'SELECT * FROM review_requests WHERE shop_id=$1 AND id=$2',[shop.id,id]);
      if (!current) throw new HttpError(404,'Demande d’avis introuvable.');
      if (!current.observed_at) {
        await tx.query('UPDATE review_requests SET observed_at=now(),observed_by=$3 WHERE shop_id=$1 AND id=$2',[shop.id,id,user.id]);
        await appendReviewTicketEvent(tx,shop.id,current.ticket_id,'review.observed',user.id,
          `ticket:${current.ticket_id}:review:${id}:observed`,{reviewId:id,channel:current.channel});
        await log(tx,shop.id,user.id,current.ticket_id,'avis Google constaté');
        await touch(tx,shop.id);
      }
    });
    res.status(204).end();
  }));
  router.get('/pro/:shop/reviews/:id/qr',route((req,res)=>db.transaction(async db=>{
    const {shop,member}=await access(db,config,req,slug.parse(req.params.shop),{write:true});
    if (!reviewEnabled(shop)) throw new HttpError(404,'QR avis indisponible.');
    const scope=reviewScope(member);
    const id=req.params.id;
    const request=id==='counter' ? undefined : await one<ReviewRequest>(db,`SELECT * FROM review_requests
      WHERE shop_id=$1 AND id=$2 AND channel='qr' AND expires_at>now() AND declined_at IS NULL AND ($3::uuid IS NULL OR resource_id=$3)`,
    [shop.id,uuid.parse(id),scope]);
    if (id!=='counter' && !request) throw new HttpError(404,'QR avis introuvable.');
    const link=request ? reviewLink(config,shop,request) : new URL(reviewPath(shop),config.APP_URL).href;
    res.type('png').send(await QRCode.toBuffer(link,{width:720,margin:4,errorCorrectionLevel:'M'}));
  })));
  router.post('/pro/:shop/reviews/feedback/:id/read',route(async (req,res)=>{
    await db.transaction(async tx=>{
      const {shop,member}=await access(tx,config,req,slug.parse(req.params.shop),{write:true,lock:true});
      const result=await one(tx,`UPDATE private_feedback f SET read_at=coalesce(f.read_at,now()) FROM review_requests r
        WHERE f.shop_id=$1 AND f.id=$2 AND r.shop_id=f.shop_id AND r.id=f.review_id AND ($3::uuid IS NULL OR r.resource_id=$3) RETURNING f.id`,
      [shop.id,uuid.parse(req.params.id),reviewScope(member)]);
      if (!result) throw new HttpError(404,'Retour privé introuvable.');
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.post('/public/:shop/reviews',route(async (req,res)=>{
    const name=slug.parse(req.params.shop);
    await limit(db,`review-counter:${name}:${req.ip}`,45,3600);
    const outcome=await db.transaction(async tx=>{
      const shop=await shopBySlug(tx,name,true);
      if (!reviewEnabled(shop)) throw new HttpError(404,'Les avis sont indisponibles pour ce commerce.');
      const request=await createReview(tx,config,shop,{number:null,source:'manual',channel:'qr'});
      await touch(tx,shop.id);
      return {url:reviewLink(config,shop,request)};
    });
    res.status(201).json(outcome);
  }));
  router.get('/public/:shop/reviews/:token',route((req,res)=>db.transaction(async db=>{
    const shop=await shopBySlug(db,slug.parse(req.params.shop));
    const request=await findReview(db,config,shop,tokenInput.parse(req.params.token));
    res.json({shop:visibleShop(shop),review:await publicReview(db,config,shop,request),state:request.state});
  })));
  router.post('/public/:shop/reviews/:token',route(async (req,res)=>{
    const name=slug.parse(req.params.shop);
    const value=tokenInput.parse(req.params.token);
    const input=customerInput.parse(req.body);
    await db.transaction(async tx=>{
      const shop=await shopBySlug(tx,name,true);
      const request=await findReview(tx,config,shop,value);
      if (input.action==='decline' && request.declined_at) return;
      if (!reviewEnabled(shop)||!reviewVisible(request)) throw new HttpError(409,'Cet écran d’avis est fermé.');
      if (input.action==='display') {
        if (request.displayed_at) return;
        await tx.query(`UPDATE review_requests SET displayed_at=now(),state=CASE WHEN state='created' THEN 'displayed' ELSE state END
          WHERE shop_id=$1 AND id=$2`,[shop.id,request.id]);
      } else if (input.action==='later') {
        await tx.query(`UPDATE review_requests SET later_at=now(),state='later' WHERE shop_id=$1 AND id=$2`,[shop.id,request.id]);
      } else if (input.action==='decline') {
        await tx.query(`UPDATE review_requests SET declined_at=now(),state='declined',reminder_phone_cipher=NULL WHERE shop_id=$1 AND id=$2`,[shop.id,request.id]);
      } else if (input.action==='feedback') {
        const saved=await one(tx,`INSERT INTO private_feedback (id,shop_id,review_id,ticket_id,message) VALUES ($1,$2,$3,$4,$5)
          ON CONFLICT (shop_id,review_id) DO NOTHING RETURNING id`,[randomUUID(),shop.id,request.id,request.ticket_id,input.message]);
        if (!saved) throw new HttpError(409,'Un retour privé a déjà été enregistré pour cette demande.');
      }
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.get('/public/:shop/reviews/:token/qr',route(async (req,res)=>{
    const name=slug.parse(req.params.shop);
    const value=tokenInput.parse(req.params.token);
    await limit(db,`review-qr:${name}:${req.ip}`,120,3600);
    const shop=await shopBySlug(db,name);
    const request=await withTenant(db,shop.id,tx=>findReview(tx,config,shop,value));
    if (!reviewEnabled(shop)||!reviewVisible(request)) throw new HttpError(410,'Cette demande d’avis est fermée.');
    res.type('png').send(await QRCode.toBuffer(reviewLink(config,shop,request),{width:720,margin:4,errorCorrectionLevel:'M'}));
  }));
  router.get('/public/:shop/reviews/:token/google',route(async (req,res)=>{
    const name=slug.parse(req.params.shop);
    const value=tokenInput.parse(req.params.token);
    const destination=await db.transaction(async tx=>{
      const shop=await shopBySlug(tx,name,true);
      const request=await findReview(tx,config,shop,value);
      if (!reviewEnabled(shop)||!reviewVisible(request)) throw new HttpError(410,'Cette demande d’avis est fermée.');
      const url=googleDestination(shop.google_review_url!).url;
      if (!request.clicked_at) {
        await tx.query(`UPDATE review_requests SET clicked_at=now(),state='clicked',reminder_phone_cipher=NULL WHERE shop_id=$1 AND id=$2`,[shop.id,request.id]);
        await appendReviewTicketEvent(tx,shop.id,request.ticket_id,'review.clicked',null,
          `ticket:${request.ticket_id}:review:${request.id}:clicked`,{reviewId:request.id,channel:request.channel});
        await touch(tx,shop.id);
      }
      return url;
    });
    res.redirect(303,destination);
  }));
  return router;
}
