import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { currentUser,digest,token } from './auth';
import { slots } from './bookings';
import { access,addShop,assertModulesFree,catalog,log,openNow,shopBySlug,shopInput,shopSettings,touch,visibleShop } from './commerce';
import type { Config } from './config';
import { bypassRls,one,withTenant,type Database } from './db';
import { populateDemo } from './demo';
import { estimate } from './estimate';
import { HttpError,limit,route } from './http';
import { decrypt,inProgress,resourceScope,rights,slug,text,tokenInput,uuid,type Ticket } from './model';
import { addTicket,appendTicketEvent,customerAction,customerTicket,delayTicket,depositFromNouba,enqueueOutbox,findPublic,findTicket,markAbsent,nextNouba,presences,reassignTicket,recoverTicketLink,rotateTicketAccess,ticketInput,transition,updatePresence,waitData,wajedAction } from './tickets';
import { approaching } from './sms';
import { getLedgerSummary } from './ledger';
import { providerStatus } from './providers';
import { publicReview,reviewEnabled,reviewForTicket,type Channel } from './reviews';
import { publicOrderForTicket } from './vitrineRoutes';
import { codForTicket } from './cod';

function stream(res: Response, initial: string, load: () => Promise<string>) {
  res.status(200).set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});
  res.flushHeaders();
  let last = initial;
  let busy = false;
  let checks = 0;
  res.write('retry: 2000\nevent: change\ndata: {}\n\n');
  const check = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const version = await load();
      if (version !== last) {
        last = version;
        res.write('event: change\ndata: {}\n\n');
      } else if (++checks % 8 === 0) res.write(': heartbeat\n\n');
    } catch {
      res.write('event: unavailable\ndata: {}\n\n');
      res.end();
    } finally {
      busy = false;
    }
  },1750);
  const timeout = setTimeout(() => res.end(),120_000);
  res.on('close',() => {clearInterval(check);clearTimeout(timeout);});
}
function adBlock(config: Config, shop: {plan:string}) {
  if (shop.plan === 'premium') return 'La publicité est interdite et désactivée sur l’offre premium.';
  if (config.ADS_ENABLED !== '1') return 'La publicité est désactivée pendant le pilote.';
}
const selection = z.object({resourceId:uuid.optional(),serviceId:uuid.optional(),serviceIds:z.string().max(400).optional()});
const expectedVersion = z.number().int().min(1).optional();
const actionInput = z.discriminatedUnion('action',[
  z.object({action:z.literal('next'),resourceId:uuid,activeId:uuid.nullable(),candidateId:uuid.nullable(),confirm:z.boolean().default(false)}),
  z.object({action:z.enum(['absent','revoke','renew','check-in','call','start','finish']),id:uuid,expectedVersion}),
  z.object({action:z.literal('priority'),id:uuid,reason:z.string().trim().max(200).optional(),expectedVersion}),
  z.object({action:z.literal('delay'),id:uuid,reason:z.string().trim().max(200).optional(),expectedVersion}),
  z.object({action:z.literal('reassign'),id:uuid,resourceId:uuid,reason:z.string().trim().max(200).optional(),expectedVersion}),
  z.object({action:z.literal('deposit'),id:uuid,detail:z.record(z.string(),z.string().trim().max(120)).default({}),expectedVersion}),
  z.object({action:z.literal('presence'),id:uuid,presence:z.enum(presences),expectedVersion}),
  z.object({action:z.enum(['waiting','active','soon','ready','picked_up','unclaimed']),id:uuid,code:z.string().regex(/^\d{6}$/).optional(),override:z.boolean().optional(),reason:z.string().trim().max(200).optional(),expectedVersion}),
]);
export function commerceRoutes(db: Database, config: Config) {
  const router = Router();
  router.get('/shops',route(async (req,res) => {
    const user = await currentUser(db,config,req);
    const {rows} = await bypassRls(db).query(`SELECT s.slug,s.name,s.mode,m.role FROM shops s JOIN members m ON m.shop_id=s.id
      WHERE m.user_id=$1 AND m.active ORDER BY s.name,s.id`,[user.id]);
    res.json(rows);
  }));
  router.post('/shops',route(async (req,res) => {
    const user = await currentUser(db,config,req);
    await limit(db,`shops:${user.id}`,8,86400);
    const data = shopInput.parse(req.body);
    const created = await db.transaction(tx => addShop(tx,user,data,config.WELCOME_SMS));
    res.status(201).json(visibleShop(created));
  }));
  router.get('/public/:shop',route((req,res) => db.transaction(async db => {
    const shop = await shopBySlug(db,slug.parse(req.params.shop));
    const selected = selection.parse(req.query);
    const parsedIds = selected.serviceIds
      ? Array.from(new Set(selected.serviceIds.split(',').map(part => uuid.parse(part.trim()))))
      : selected.serviceId ? [selected.serviceId] : [];
    const now = new Date();
    const data = await waitData(db,shop,now);
    const resource = data.resources.find(item => item.id === selected.resourceId);
    const matchedServices = parsedIds.map(id => data.services.find(item => item.id === id));
    if (selected.resourceId && !resource || matchedServices.some(item => !item)) throw new HttpError(404,'Ressource ou service introuvable.');
    const service = matchedServices[0] ?? { id:'default', name:'', minutes:shop.avg_minutes };
    const isOpen = openNow(shop,now);
    const timing = estimate({...data,service,serviceIds:parsedIds.length ? parsedIds : undefined,resourceId:resource?.id,paused:!isOpen || shop.paused || shop.closed,now,lastPassage:data.lastPassage});
    const count = data.tickets.filter(item => !resource || item.resource_id === resource.id).length;
    const ad = config.ADS_ENABLED !== '1' || shop.plan === 'premium' ? null : await one(db,'SELECT title,body FROM advertisements WHERE shop_id=$1 AND enabled',[shop.id]);
    const available = shop.nouba_enabled ? await slots(db,shop,resource ? [resource] : data.resources,now,parsedIds.length ? parsedIds : undefined) : [];
    res.json({shop:visibleShop(shop),resources:data.resources,services:data.services,lastPassage:data.lastPassage,count,timing,isOpen,slots:available,ad});
  })));
  router.post('/public/:shop/scan',route(async (req,res) => {
    const shop = await shopBySlug(db,slug.parse(req.params.shop));
    await limit(db,`scan:${shop.id}:${req.ip}`,20,3600);
    await withTenant(db,shop.id,tx => tx.query(`INSERT INTO scans (shop_id,scan_day) VALUES ($1,(now() AT TIME ZONE 'Africa/Casablanca')::date)
      ON CONFLICT(shop_id,scan_day) DO UPDATE SET hits=scans.hits+1`,[shop.id]));
    res.status(204).end();
  }));
  router.post('/public/:shop/tickets',route(async (req,res) => {
    const name = slug.parse(req.params.shop);
    const input = ticketInput.parse(req.body);
    await limit(db,`ticket:${req.ip}`,35,3600);
    const result = await db.transaction(async tx => addTicket(tx,config,await shopBySlug(tx,name,true),input,null));
    res.status(201).json(result);
  }));
  router.post('/public/:shop/tickets/recover',route(async (req,res) => {
    const name = slug.parse(req.params.shop);
    const input = z.object({phone:z.string().trim().min(1).max(40)}).parse(req.body);
    await limit(db,`recover:${name}:${req.ip}`,15,900);
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx,name,true);
      await recoverTicketLink(tx,config,shop,input.phone);
    });
    res.status(202).json({message:'Si un ticket de ce numéro peut recevoir des SMS, un nouveau lien lui est envoyé. Sinon, demandez-le au comptoir.'});
  }));
  router.get('/public/:shop/t/:token',route((req,res) => db.transaction(async db => {
    const shop = await shopBySlug(db,slug.parse(req.params.shop));
    const ticket = await findPublic(db,config,shop,tokenInput.parse(req.params.token));
    const lang = z.enum(['fr','darija','ar']).safeParse(req.get('x-lang'));
    if (lang.success && lang.data !== ticket.lang) await db.query('UPDATE tickets SET lang=$3 WHERE shop_id=$1 AND id=$2',[shop.id,ticket.id,lang.data]);
    const request=reviewEnabled(shop) ? await reviewForTicket(db,shop,ticket.id) : undefined;
    if (ticket.mode === 'cod') {
      res.json({shop:visibleShop(shop),ticket:{id:ticket.id,name:ticket.name,status:ticket.status,mode:'cod',history:ticket.history},
        cod:await codForTicket(db,config,shop,ticket.id),review:request ? await publicReview(db,config,shop,request,ticket) : null});
      return;
    }
    const order=await publicOrderForTicket(db,shop.id,ticket.id);
    res.json({shop:visibleShop(shop),ticket:await customerTicket(db,config,shop,ticket),
      review:request ? await publicReview(db,config,shop,request,ticket) : null,order});
  })));
  router.post('/public/:shop/t/:token',route(async (req,res) => {
    const name = slug.parse(req.params.shop);
    const value = tokenInput.parse(req.params.token);
    const input = z.discriminatedUnion('action',[
      z.object({action:z.enum(['check-in','delay','cancel']),expectedVersion}),
      z.object({action:z.literal('presence'),presence:z.enum(presences),expectedVersion}),
    ]).parse(req.body);
    await limit(db,`customer-actions:${digest(config,'ticket-rate',value)}`,40,3600);
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx,name,true);
      const ticket = await findPublic(tx,config,shop,value);
      if (ticket.mode === 'cod') throw new HttpError(409,'Suivez cette commande depuis son écran de livraison.');
      if (input.action === 'presence') await updatePresence(tx,shop,ticket,input.presence,null,input.expectedVersion);
      else await customerAction(tx,config,shop,ticket,input.action,input.expectedVersion);
    });
    res.status(204).end();
  }));
  router.get('/public/:shop/events',route(async (req,res) => {
    const name = slug.parse(req.params.shop);
    const value = req.query.ticket ? tokenInput.parse(req.query.ticket) : null;
    const get = () => db.transaction(async tx => {
      const shop = await shopBySlug(tx,name);
      if (value) await findPublic(tx,config,shop,value);
      return String(shop.revision);
    });
    stream(res,await get(),get);
  }));
  router.get('/pro/:shop/events',route(async (req,res) => {
    const name = slug.parse(req.params.shop);
    const get = () => db.transaction(async tx => String((await access(tx,config,req,name)).shop.revision));
    stream(res,await get(),get);
  }));
  router.get('/pro/:shop',route((req,res) => db.transaction(async db => {
    const {shop,member,user} = await access(db,config,req,slug.parse(req.params.shop));
    const allowed = rights(member);
    const scope = resourceScope(member);
    const canAccessReviews=member.role!=='employee'||Boolean(scope);
    const data = await catalog(db,shop.id);
    const {rows:tickets} = await db.query<Ticket & {slot_start:Date|null;slot_end:Date|null;review_created_at:Date|null;review_channel:Channel|null;review_copied_at:Date|null}>(`
      SELECT t.*,r.starts_at AS slot_start,r.ends_at AS slot_end,rv.created_at AS review_created_at,rv.channel AS review_channel,rv.copied_at AS review_copied_at
      FROM tickets t LEFT JOIN reservations r ON r.shop_id=t.shop_id AND r.ticket_id=t.id
      LEFT JOIN review_requests rv ON rv.shop_id=t.shop_id AND rv.ticket_id=t.id
      WHERE t.shop_id=$1 AND t.mode<>'cod' AND ($2::uuid IS NULL OR t.resource_id=$2)
      AND (t.status NOT IN ('done','picked_up','absent','cancelled','no_show')
        OR coalesce((t.history->>t.status)::timestamptz,t.created_at)>now()-interval '7 days')
      AND ($3 OR t.status <> 'reserved')
      ORDER BY t.priority DESC,t.queued_at NULLS LAST,t.created_at,t.id LIMIT 1000`,[shop.id,scope,allowed.reservations]);
    const {rows:journal} = await db.query<{actor_id:string|null;phone:string|null;action:string;ticket_id:string|null;created_at:Date}>(`
      SELECT a.actor_id,u.phone,a.action,a.ticket_id,a.created_at FROM actions a LEFT JOIN pro_users u ON u.id=a.actor_id
      LEFT JOIN tickets t ON t.shop_id=a.shop_id AND t.id=a.ticket_id
      WHERE a.shop_id=$1 AND ($2::uuid IS NULL OR t.resource_id=$2) AND ($3 OR t.status IS DISTINCT FROM 'reserved')
      ORDER BY a.id DESC LIMIT 40`,[shop.id,scope,allowed.reservations]);
    const ticketIds = tickets.map(t => t.id);
    const serviceMap: Record<string, { id: string; name: string; minutes: number }[]> = {};
    if (ticketIds.length) {
      const {rows:tsRows} = await db.query<{ticket_id:string;id:string;name:string;minutes:number}>(
        `SELECT ts.ticket_id, s.id, s.name, ts.duration_minutes AS minutes
         FROM ticket_services ts JOIN services s ON s.shop_id=ts.shop_id AND s.id=ts.service_id
         WHERE ts.shop_id=$1 AND ts.ticket_id=ANY($2::uuid[]) ORDER BY ts.position, s.name`,
        [shop.id, ticketIds],
      );
      for (const row of tsRows) (serviceMap[row.ticket_id] ??= []).push({ id: row.id, name: row.name, minutes: row.minutes });
    }
    const alerts = allowed.sms ? (await db.query(`SELECT state,count(*)::int AS count FROM notifications
      WHERE shop_id=$1 AND state IN ('failed','unknown','no_balance','disabled') GROUP BY state`,[shop.id])).rows : undefined;
    const packs = allowed.sms ? (await db.query('SELECT id,credits,price_dh FROM sms_packs ORDER BY credits')).rows : undefined;
    const movements = allowed.sms ? (await db.query(`SELECT delta,kind,reference,created_at FROM sms_movements WHERE shop_id=$1 ORDER BY id DESC LIMIT 25`,[shop.id])).rows : undefined;
    const ledger = allowed.sms ? await getLedgerSummary(db,shop.id) : undefined;
    const providers = allowed.sms ? providerStatus(config) : undefined;
    const smsReserved = shop.sms_reserved ?? 0;
    const canPriority = allowed.priority || (member.role === 'secretary' && member.permissions.priority !== false);
    res.json({shop:visibleShop(shop),member:{role:member.role,permissions:allowed,id:user.id,canPriority},
      resources:data.resources.filter(item => !scope || item.id === scope),services:data.services,
      ownershipOffered:Boolean(await one(db,'SELECT 1 FROM ownership_transfers WHERE shop_id=$1 AND to_user=$2 AND expires_at>now()',[shop.id,user.id])),
      callPolicy:shop.call_policy,demoReset:shop.demo&&config.DEMO_MODE==='1'&&config.NODE_ENV!=='production'&&member.role==='owner',
      reviews:{enabled:shop.reviews_enabled,configured:Boolean(shop.google_review_url),automatic:shop.reviews_automatic,
        canSms:Boolean(config.SMS_HTTP_URL)&&!shop.demo,canAccess:canAccessReviews},
      settings:member.role === 'owner' || member.role === 'manager' ? {
        opens:shop.opens,closes:shop.closes,days:shop.days,avg_minutes:shop.avg_minutes,slot_minutes:shop.slot_minutes,capacity:shop.capacity,self_drop:shop.self_drop,
        call_policy:shop.call_policy,accent:shop.accent,appearance:shop.appearance,notify_turn:shop.notify_turn,pickup_minutes:shop.pickup_minutes,
        reminder_minutes:shop.reminder_minutes,no_show_minutes:shop.no_show_minutes,booking_reminder_minutes:shop.booking_reminder_minutes,
        district:shop.district,lat:shop.lat,lng:shop.lng,qrib_visible:shop.qrib_visible,
        google_rating:shop.google_rating === null ? null : Number(shop.google_rating),google_rating_count:shop.google_rating_count,
        cod_enabled:shop.cod_enabled,checkin_minutes:shop.checkin_minutes,delay_positions:shop.delay_positions,max_delays:shop.max_delays,absent_requeue_positions:shop.absent_requeue_positions,
        max_absences:shop.max_absences,protect_slots:shop.protect_slots,
        nouba_enabled:shop.nouba_enabled,wajed_enabled:shop.wajed_enabled,reviews_enabled:shop.reviews_enabled,
      } : undefined,
      tickets:tickets.map(t => {
        const list = serviceMap[t.id] ?? [];
        const totalMinutes = list.length ? list.reduce((sum, item) => sum + item.minutes, 0) : data.services.find(s => s.id === t.service_id)?.minutes;
        return {id:t.id,mode:t.mode,name:t.name,resource_id:t.resource_id,service_id:t.service_id,
          service_ids:list.length ? list.map(s => s.id) : [t.service_id],
          services:list.length ? list : undefined,total_minutes:totalMinutes,
          status:t.status,presence:t.presence,origin:t.origin,version:t.version,template_version:t.template_version,access_expires_at:t.access_expires_at,
          priority:t.priority,priority_reason:t.priority_reason,delay_count:t.delay_count,absent_count:t.absent_count,
          pickup_attempts:t.pickup_attempts,pickup_locked_until:t.pickup_locked_until,
          detail:t.detail,created_at:t.created_at,called_at:t.called_at,started_at:t.started_at,slot_start:t.slot_start,slot_end:t.slot_end,
          reachable:Boolean(t.phone_cipher),review:canAccessReviews&&t.review_created_at ? {createdAt:t.review_created_at,channel:t.review_channel,copiedAt:t.review_copied_at} : undefined,
          phone:allowed.numbers && t.phone_cipher ? decrypt(config,t.phone_cipher,`phone:${t.id}`) : undefined};
      }),
      journal:journal.map(({phone,...entry}) => ({...entry,phone:allowed.numbers ? phone : undefined})),
      sms:allowed.sms ? {balance:shop.sms_balance,reserved:smsReserved,available:Math.max(0,shop.sms_balance-smsReserved),alerts,packs,movements,providers,costCents:ledger?.totals.total_cost_cents ?? 0,ledger:ledger?.recent} : undefined});
  })));
  router.post('/pro/:shop/catalog',route(async (req,res) => {
    const input=z.discriminatedUnion('kind',[
      z.object({kind:z.literal('resource'),id:uuid.optional(),name:text(50),available:z.boolean().optional(),skills:z.array(uuid).max(20).nullable().optional()}),
      z.object({kind:z.literal('service'),id:uuid.optional(),name:text(60),minutes:z.number().int().min(1).max(480)}),
    ]).parse(req.body);
    await db.transaction(async tx=>{
      const {shop,member,user}=await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      if (!['owner','manager'].includes(member.role)) throw new HttpError(403,'Catalogue réservé au responsable.');
      const table=input.kind==='resource'?'resources':'services';
      if (input.id&&!await one(tx,`SELECT id FROM ${table} WHERE shop_id=$1 AND id=$2`,[shop.id,input.id]))
        throw new HttpError(404,'Élément introuvable.');
      if (await one(tx,`SELECT id FROM ${table} WHERE shop_id=$1 AND lower(name)=lower($2) AND id IS DISTINCT FROM $3::uuid`,[shop.id,input.name,input.id??null]))
        throw new HttpError(409,'Ce nom est déjà utilisé dans le commerce.');
      if (!input.id) {
        const count=await one<{count:number}>(tx,`SELECT count(*)::int AS count FROM ${table} WHERE shop_id=$1 AND archived_at IS NULL`,[shop.id]);
        if (count!.count>=20) throw new HttpError(409,'Le catalogue contient déjà 20 éléments.');
      }
      const id=input.id??randomUUID();
      if (input.kind==='resource') {
        const uniqueSkills = input.skills === undefined ? undefined : (input.skills === null ? null : Array.from(new Set(input.skills)));
        if (uniqueSkills && uniqueSkills.length) {
          const valid = await one<{count:number}>(tx,'SELECT count(*)::int AS count FROM services WHERE shop_id=$1 AND id=ANY($2::uuid[])',[shop.id,uniqueSkills]);
          if (valid!.count !== uniqueSkills.length) throw new HttpError(400,'Un service sélectionné est introuvable dans ce commerce.');
        }
        await tx.query(
          `INSERT INTO resources (shop_id,id,name,available,skills) VALUES ($1,$2,$3,coalesce($4,true),$5)
           ON CONFLICT (shop_id,id) DO UPDATE SET
             name=EXCLUDED.name,
             available=coalesce($4,resources.available),
             skills=CASE WHEN $6 THEN $5 ELSE resources.skills END`,
          [shop.id,id,input.name,input.available ?? null,uniqueSkills ?? null,uniqueSkills !== undefined],
        );
      } else await tx.query(`INSERT INTO services (shop_id,id,name,minutes) VALUES ($1,$2,$3,$4)
        ON CONFLICT (shop_id,id) DO UPDATE SET name=EXCLUDED.name,minutes=EXCLUDED.minutes`,[shop.id,id,input.name,input.minutes]);
      await log(tx,shop.id,user.id,null,'catalogue · '+input.kind+' · '+id);
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/settings',route(async (req,res) => {
    const settings = shopSettings.parse(req.body);
    await db.transaction(async tx => {
      const {shop,member,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      if (!['owner','manager'].includes(member.role)) throw new HttpError(403,'Réglages réservés au responsable.');
      if ((settings.opens ?? shop.opens) >= (settings.closes ?? shop.closes)) throw new HttpError(400,'La fermeture doit suivre l’ouverture.');
      await assertModulesFree(tx,shop,settings);
      const entries: [string, unknown][] = Object.entries(settings);
      if ('google_rating' in settings || 'google_rating_count' in settings) entries.push(['google_rating_at', new Date()]);
      if (entries.length) await tx.query(`UPDATE shops SET ${entries.map(([key],i) => key+'=$'+(i+2)).join(',')} WHERE id=$1`,[shop.id,...entries.map(([,value]) => value)]);
      await log(tx,shop.id,user.id,null,'réglages');
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.get('/pro/:shop/advertisement',route((req,res) => db.transaction(async db => {
    const {shop,member} = await access(db,config,req,slug.parse(req.params.shop));
    if (!['owner','manager'].includes(member.role)) throw new HttpError(403,'Réglages réservés au responsable.');
    const reason = adBlock(config, shop);
    const item=await one<{title:string;body:string;enabled:boolean}>(db,'SELECT title,body,enabled FROM advertisements WHERE shop_id=$1',[shop.id]);
    res.json({
      ad:item && {title:item.title,body:item.body},
      enabled:reason ? false : (item?.enabled ?? false),
      blocked:Boolean(reason),
      reason,
    });
  })));
  router.post('/pro/:shop/demo-reset',route(async (req,res) => {
    await db.transaction(async tx => {
      const {shop,member,user}=await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      if (!shop.demo || config.DEMO_MODE!=='1' || config.NODE_ENV==='production' || member.role!=='owner') throw new HttpError(404,'Démo introuvable.');
      await tx.query('DELETE FROM tickets WHERE shop_id=$1',[shop.id]);
      await tx.query('DELETE FROM actions WHERE shop_id=$1',[shop.id]);
      await tx.query('DELETE FROM scans WHERE shop_id=$1',[shop.id]);
      await tx.query('UPDATE shops SET paused=false,closed=false WHERE id=$1',[shop.id]);
      await populateDemo(tx,config,{...shop,paused:false,closed:false},user.id);
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/advertisement',route(async (req,res) => {
    const input = z.object({enabled:z.boolean(),title:text(80),body:text(240)}).parse(req.body);
    await db.transaction(async tx => {
      const {shop,member,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      if (!['owner','manager'].includes(member.role)) throw new HttpError(403,'Réglages réservés au responsable.');
      const reason = adBlock(config, shop);
      if (reason && input.enabled) throw new HttpError(403,reason);
      await tx.query(`INSERT INTO advertisements VALUES ($1,$2,$3,$4) ON CONFLICT (shop_id) DO UPDATE
        SET enabled=EXCLUDED.enabled,title=EXCLUDED.title,body=EXCLUDED.body`,[shop.id,input.enabled,input.title,input.body]);
      await log(tx,shop.id,user.id,null,'publicité locale');
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/state',route(async (req,res) => {
    const status = z.object({paused:z.boolean(),closed:z.boolean()}).parse(req.body);
    await db.transaction(async tx => {
      const {shop,member,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      if (!rights(member).pause) throw new HttpError(403,'Permission pause ou fermeture manquante.');
      await tx.query('UPDATE shops SET paused=$2,closed=$3 WHERE id=$1',[shop.id,status.paused,status.closed]);
      await log(tx,shop.id,user.id,null,status.closed ? 'fermeture' : status.paused ? 'pause' : 'réouverture');
      await touch(tx,shop.id);
    });
    res.status(204).end();
  }));
  router.post('/pro/:shop/tickets',route(async (req,res) => {
    const input = ticketInput.parse(req.body);
    const result = await db.transaction(async tx => {
      const {shop,member,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      if (input.slot && !rights(member).reservations) throw new HttpError(403,'Permission réservations manquante.');
      return addTicket(tx,config,shop,input,user.id,resourceScope(member));
    });
    res.status(201).json(result);
  }));
  router.post('/pro/:shop/actions',route(async (req,res) => {
    const data = actionInput.parse(req.body);
    if (data.action === 'picked_up') await limit(db,`pickup:${req.ip}:${data.id}`,12,900);
    const result = await db.transaction(async tx => {
      const {shop,member,user} = await access(tx,config,req,slug.parse(req.params.shop),{lock:true,write:true});
      const scope = resourceScope(member);
      if (data.action === 'next') {
        if (scope && data.resourceId !== scope || !await one(tx,'SELECT id FROM resources WHERE shop_id=$1 AND id=$2',[shop.id,data.resourceId]))
          throw new HttpError(404,'Ressource introuvable.');
        await nextNouba(tx,config,shop,data.resourceId,user.id,{
          activeId:data.activeId ?? null,candidateId:data.candidateId ?? null,confirm:data.confirm,
        });
        return;
      }
      const ticket = await findTicket(tx,shop,data.id,scope);
      if (ticket.status === 'reserved' && !rights(member).reservations) throw new HttpError(403,'Permission réservations manquante.');
      if (data.action === 'presence') {
        await updatePresence(tx,shop,ticket,data.presence,user.id,data.expectedVersion);
      } else if (data.action === 'call') {
        if (ticket.mode !== 'nouba') throw new HttpError(409,'L’appel s’applique uniquement à la file Nouba.');
        await transition(tx,config,shop,ticket,'called',user.id,{expectedVersion:data.expectedVersion});
      } else if (data.action === 'start') {
        if (ticket.mode !== 'nouba') throw new HttpError(409,'Utilisez l’action de démarrage Wajed.');
        await transition(tx,config,shop,ticket,'active',user.id,{expectedVersion:data.expectedVersion});
      } else if (data.action === 'finish') {
        if (ticket.mode!=='nouba'||!['active','done'].includes(ticket.status)) throw new HttpError(409,'Seul un service Nouba en cours peut être terminé.');
        if (ticket.status==='active') await transition(tx,config,shop,ticket,'done',user.id,{expectedVersion:data.expectedVersion});
      } else if (data.action === 'delay') {
        await delayTicket(tx,config,shop,ticket,user.id,{expectedVersion:data.expectedVersion,reason:data.reason});
      } else if (data.action === 'reassign') {
        if (scope) throw new HttpError(403,'La réaffectation entre ressources est réservée au responsable ou à la secrétaire.');
        await reassignTicket(tx,config,shop,ticket,data.resourceId,user.id,{reason:data.reason,expectedVersion:data.expectedVersion});
      } else if (data.action === 'priority') {
        const secretaryWithMotif = member.role === 'secretary' && member.permissions.priority !== false;
        if (!rights(member).priority && !secretaryWithMotif) throw new HttpError(403,'Permission priorité manquante.');
        if (!['route','present','late','called','deposited','waiting'].includes(ticket.status)) throw new HttpError(409,'Ce ticket ne peut plus être priorisé.');
        if (data.expectedVersion !== undefined && data.expectedVersion !== ticket.version)
          throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
        const reason = data.reason?.trim() ?? '';
        if (reason.length < 3) throw new HttpError(400,'Un motif explicite (3 caractères min.) est obligatoire pour la priorité forcée.');
        const updated = await one<Ticket>(
          tx,
          'UPDATE tickets SET priority=true,priority_reason=$4,version=version+1 WHERE shop_id=$1 AND id=$2 AND version=$3 RETURNING *',
          [shop.id,ticket.id,ticket.version,reason],
        );
        if (!updated) throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
        await appendTicketEvent(tx,{
          shopId:shop.id,ticketId:ticket.id,version:updated.version,eventType:'ticket.prioritized',
          fromStatus:ticket.status,toStatus:ticket.status,fromPresence:ticket.presence,toPresence:ticket.presence,actorId:user.id,
          meta:{reason},
        });
        await enqueueOutbox(tx,{
          shopId:shop.id,ticketId:ticket.id,eventType:'ticket.prioritized',
          idempotencyKey:`ticket:${ticket.id}:v${updated.version}:prioritized`,
          payload:{priority:true,reason,version:updated.version},
        });
        await log(tx,shop.id,user.id,ticket.id,`priorité · ${reason}`,{version:updated.version,reason});
        await touch(tx,shop.id);
        if (ticket.mode === 'nouba') await approaching(tx,config,shop,ticket.resource_id);
      } else if (data.action === 'check-in') {
        if (ticket.status !== 'reserved') throw new HttpError(409,'Cette réservation est déjà traitée.');
        await transition(tx,config,shop,ticket,'present',user.id,{expectedVersion:data.expectedVersion});
      } else if (data.action === 'deposit') {
        await depositFromNouba(tx,config,shop,ticket,user.id,data.detail,data.expectedVersion);
      } else if (data.action === 'absent') {
        await markAbsent(tx,config,shop,ticket,user.id,data.expectedVersion);
      } else if (data.action === 'revoke' || data.action === 'renew') {
        const rotated = await rotateTicketAccess(tx,config,shop,ticket,data.action,user.id,data.expectedVersion);
        if (rotated.token) return {id:rotated.id,token:rotated.token};
      } else if ('code' in data || ['waiting','active','soon','ready','picked_up','unclaimed'].includes(data.action)) {
        const canOverride = ['owner','manager'].includes(member.role);
        return await wajedAction(
          tx, config, shop, ticket,
          data.action as Parameters<typeof wajedAction>[4],
          user.id,
          'code' in data ? data.code : undefined,
          data.expectedVersion,
          { override: 'override' in data ? data.override : undefined, reason: 'reason' in data ? data.reason : undefined, canOverride },
        );
      }
    });
    if (result && 'pickupError' in result && result.pickupError) throw result.pickupError;
    if (result && 'token' in result) res.json(result);
    else res.status(204).end();
  }));
  router.get('/pro/:shop/qr',route((req,res) => db.transaction(async db => {
    const {shop,member} = await access(db,config,req,slug.parse(req.params.shop));
    const resource = req.query.resource ? uuid.parse(req.query.resource) : null;
    if (resource && (resourceScope(member) && resourceScope(member) !== resource ||
      !await one(db,'SELECT id FROM resources WHERE shop_id=$1 AND id=$2',[shop.id,resource]))) throw new HttpError(404,'Ressource introuvable.');
    const url = new URL('/'+shop.slug,config.APP_URL);
    url.searchParams.set('qr','1');
    if (resource) url.searchParams.set('resource',resource);
    const png = await QRCode.toBuffer(url.href,{width:640,margin:4,errorCorrectionLevel:'M'});
    res.type('png').send(png);
  })));
  router.get('/pro/:shop/stats',route((req,res) => db.transaction(async db => {
    const {shop,member} = await access(db,config,req,slug.parse(req.params.shop));
    if (!['owner','manager'].includes(member.role)) throw new HttpError(403,'Statistiques réservées au responsable.');
    const {rows:days} = await db.query(`
      SELECT (created_at AT TIME ZONE 'Africa/Casablanca')::date::text AS day,count(*)::int AS tickets FROM tickets
      WHERE shop_id=$1 AND mode<>'cod' AND created_at>=now()-interval '30 days' GROUP BY 1 ORDER BY 1 DESC`,[shop.id]);
    const metrics = await one(db,`SELECT count(ready_at)::int AS ready,
      round(avg(extract(epoch FROM ready_at-created_at)/60))::int AS average_ready_minutes,
      (count(*) FILTER(WHERE status='unclaimed'))::int AS unclaimed,
      (count(*) FILTER(WHERE history ? 'reserved' AND history ? 'present'))::int AS bookings_honored
      FROM tickets WHERE shop_id=$1 AND mode<>'cod' AND created_at>=now()-interval '30 days'`,[shop.id]);
    const sms = await one(db,`SELECT count(*)::int AS sent FROM notifications WHERE shop_id=$1 AND state='sent' AND sent_at>=now()-interval '30 days'`,[shop.id]);
    const scans = await one(db,`SELECT coalesce(sum(hits),0)::int AS scans FROM scans WHERE shop_id=$1 AND scan_day>=current_date-29`,[shop.id]);
    res.json({days,...metrics,...sms,...scans});
  })));
  return router;
}
