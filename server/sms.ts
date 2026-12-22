import { randomUUID } from 'node:crypto';
import type { Config } from './config';
import { one,type Connection,type Database } from './db';
import { decrypt,encrypt,type Shop,type Ticket } from './model';
import { templates } from '../shared/templates';

export type Send = (input: {to:string;message:string;idempotencyKey:string}) => Promise<{accepted:boolean;id?:string}>;
export function httpSms(config: Config): Send | undefined {
  if (!config.SMS_HTTP_URL) return;
  return async input => {
    const response = await fetch(config.SMS_HTTP_URL!, {
      method:'POST',
      headers:{'Content-Type':'application/json',Authorization:`Bearer ${config.SMS_HTTP_TOKEN ?? ''}`,'Idempotency-Key':input.idempotencyKey},
      body:JSON.stringify(input),
      redirect:'error',
      signal:AbortSignal.timeout(8000),
    });
    const result = await response.json();
    if (result.accepted === false) return {accepted:false};
    if (!response.ok || result.accepted !== true || typeof result.id !== 'string' || !result.id || result.id.length>200)
      throw new Error('Réponse SMS indéterminée.');
    return {accepted:true,id:result.id};
  };
}
export async function readyText(tx: Connection, shop: Shop, ticketId: string) {
  const order = await one<{action:string}>(tx,'SELECT action FROM orders WHERE shop_id=$1 AND ticket_id=$2',[shop.id,ticketId]);
  return order?.action === 'commander' ? 'Votre commande est prête.' : templates[shop.template].sms;
}
type Event = 'approaching'|'called'|'active'|'soon'|'ready'|'pickup_reminder'|'booking_reminder';
export async function enqueue(tx: Connection, config: Config, shop: Shop, ticket: Ticket, event: Event) {
  if (!ticket.consent || !ticket.phone_cipher) return;
  const pickup = ticket.pickup_cipher && (event === 'ready' || event === 'pickup_reminder') ?
    ` Code de retrait : ${decrypt(config,ticket.pickup_cipher,`pickup:${ticket.id}`)}.` : '';
  const messages: Record<Event,string> = {
    approaching:'Votre tour approche. Qreb dourk !',called:'C’est votre tour, présentez-vous au comptoir. Daba !',
    active:'Votre prestation démarre. Daba !',
    soon:'Votre dépôt sera bientôt disponible. Chwiya !',ready:(event === 'ready' ? await readyText(tx,shop,ticket.id) : '') + ' Wajed !',
    pickup_reminder:'Votre dépôt vous attend au comptoir.',booking_reminder:'Votre créneau approche. Ouvrez votre ticket pour signaler votre arrivée.',
  };
  const id = randomUUID();
  await tx.query(`INSERT INTO notifications (id,shop_id,ticket_id,event,body_cipher) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (shop_id,ticket_id,event) DO NOTHING`,[id,shop.id,ticket.id,event,encrypt(config,`${shop.name} · ${messages[event]}${pickup}`,`sms:${id}`)]);
}
export async function approaching(tx: Connection, config: Config, shop: Shop, resourceId: string) {
  const {rows} = await tx.query<Ticket>(`
    SELECT * FROM tickets WHERE shop_id=$1 AND resource_id=$2 AND status IN ('active','called','present','route')
    ORDER BY (status='active') DESC, (status='called') DESC, priority DESC,queued_at,id LIMIT 2`,[shop.id,resourceId]);
  const ticket = rows[1];
  if (ticket && ticket.status !== 'active' && ticket.status !== 'called') await enqueue(tx,config,shop,ticket,'approaching');
}
type Job = {id:string;shop_id:string;ticket_id:string|null;review_id:string|null;body_cipher:string;
  phone_cipher:string|null;recipient_cipher:string|null;review_closed:boolean};
export async function dispatchOne(db: Database, config: Config, send?: Send) {
  const candidate = await one<{id:string;shop_id:string}>(db,`SELECT id,shop_id FROM notifications WHERE state='pending' ORDER BY created_at,id LIMIT 1`);
  if (!candidate) return false;
  const job = await db.transaction(async tx => {
    const shop = await one<Pick<Shop,'sms_balance'|'demo'|'reviews_enabled'|'google_review_url'> & {sms_reserved:number}>(tx,
      'SELECT sms_balance,sms_reserved,demo,reviews_enabled,google_review_url FROM shops WHERE id=$1 FOR UPDATE',[candidate.shop_id]);
    const pending = await one<Job>(tx,`SELECT n.*,t.phone_cipher, (r.declined_at IS NOT NULL OR r.expires_at<=now()
      OR n.event='review_reminder' AND r.clicked_at IS NOT NULL) AS review_closed
      FROM notifications n LEFT JOIN tickets t ON t.shop_id=n.shop_id AND t.id=n.ticket_id
      LEFT JOIN review_requests r ON r.shop_id=n.shop_id AND r.id=n.review_id
      WHERE n.id=$1 AND n.shop_id=$2 AND n.state='pending'`,[candidate.id,candidate.shop_id]);
    if (!shop || !pending) return;
    const held = await one<{count:number}>(tx,`SELECT count(*)::int AS count FROM notifications WHERE shop_id=$1 AND state IN ('sending','unknown')`,[candidate.shop_id]);
    const disabled=!send || shop.demo && config.NODE_ENV !== 'test' ||
      pending.review_id && (!shop.reviews_enabled||!shop.google_review_url||pending.review_closed);
    const state = disabled ? 'disabled' : (shop.sms_balance - shop.sms_reserved) <= held!.count ? 'no_balance' : 'sending';
    await tx.query(`UPDATE notifications SET state=$3,attempt_at=now(),
      recipient_cipher=CASE WHEN $3='sending' THEN recipient_cipher ELSE NULL END WHERE id=$1 AND shop_id=$2`,[candidate.id,candidate.shop_id,state]);
    await tx.query('UPDATE shops SET revision=revision+1 WHERE id=$1',[candidate.shop_id]);
    if (state === 'sending') return pending;
  });
  if (!job || !send) return true;
  let state: 'sent'|'failed'|'unknown' = 'unknown';
  let providerId: string|undefined;
  try {
    const result = await send({
      to:job.review_id ? decrypt(config,job.recipient_cipher!,`sms-phone:${job.id}`) : decrypt(config,job.phone_cipher!,`phone:${job.ticket_id}`),
      message:decrypt(config,job.body_cipher,`sms:${job.id}`),
      idempotencyKey:job.id,
    });
    state = result.accepted ? 'sent' : 'failed';
    providerId = result.id;
  } catch (error) {
    console.warn('Confirmation SMS indéterminée',job.id,error instanceof Error ? error.name : '');
  }
  await settle(db,job.shop_id,job.id,state,providerId);
  return true;
}
export async function settle(db: Database, shopId: string, id: string, state: 'sent'|'failed'|'unknown', providerId?: string, actor?: string) {
  return db.transaction(async tx => {
    await tx.query('SELECT id FROM shops WHERE id=$1 FOR UPDATE',[shopId]);
    const result = await one(tx,`UPDATE notifications SET state=$3,provider_id=$4,recipient_cipher=NULL,sent_at=CASE WHEN $3='sent' THEN now() ELSE NULL END
      WHERE id=$1 AND shop_id=$2 AND state=$5 RETURNING id`,[id,shopId,state,providerId ?? null,actor ? 'unknown' : 'sending']);
    if (!result) return false;
    if (state === 'sent') {
      await tx.query(`INSERT INTO sms_movements (shop_id,delta,kind,reference) VALUES ($1,-1,'envoi',$2)`,[shopId,id]);
      await tx.query('UPDATE shops SET sms_balance=sms_balance-1 WHERE id=$1',[shopId]);
    }
    if (actor) await tx.query('INSERT INTO actions (shop_id,actor_id,action) VALUES ($1,$2,$3)',[shopId,actor,`rapprochement SMS · ${id} · ${state}`]);
    await tx.query('UPDATE shops SET revision=revision+1 WHERE id=$1',[shopId]);
    return true;
  });
}
export async function recoverSending(db: Database) {
  await db.query(`UPDATE notifications SET state='unknown',recipient_cipher=NULL WHERE state='sending' AND attempt_at<now()-interval '2 minutes'`);
}
