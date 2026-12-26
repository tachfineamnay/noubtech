import { translate, type Lang } from '../shared/i18n';
import { randomUUID } from 'node:crypto';
import { digest,token } from './auth';
import type { Config } from './config';
import { one,withTenant,type Connection,type Database } from './db';
import { HttpError } from './http';
import { decrypt,encrypt,type Shop,type Ticket } from './model';

export const manualChannels=['whatsapp','sms','qr','link'] as const;
export type Channel = typeof manualChannels[number] | 'screen';
export type ReviewState = 'created'|'displayed'|'clicked'|'reminded'|'later'|'declined'|'expired';
export type ReviewRequest = {
  id:string; shop_id:string; ticket_id:string|null; resource_id:string|null; guest_name:string|null;
  public_digest:string; public_cipher:string; source:'automatic'|'manual'; channel:Channel; state:ReviewState;
  reminder_phone_cipher:string|null; displayed_at:Date|null; clicked_at:Date|null; created_at:Date;
  expires_at:Date; declined_at:Date|null; later_at:Date|null; reminded_at:Date|null; copied_at:Date|null;
  whatsapp_opened_at:Date|null; observed_at:Date|null; observed_by:string|null;
};
const placePattern=/^[A-Za-z0-9_-]{10,255}$/;
export function googleDestination(input:string) {
  let placeId:string|undefined;
  if (placePattern.test(input)) placeId=input;
  else {
    let url:URL;
    try { url=new URL(input); } catch { throw new HttpError(400,'Indiquez un lien Google d’avis ou un Place ID valide.'); }
    if (url.protocol!=='https:' || url.username || url.password || url.port)
      throw new HttpError(400,'Le lien Google doit utiliser HTTPS.');
    if (url.hostname==='g.page' && /^\/r\/[A-Za-z0-9_-]+\/review\/?$/.test(url.pathname))
      return {placeId:null,url:'https://g.page'+url.pathname.replace(/\/$/,'')};
    if (url.hostname==='search.google.com' && url.pathname==='/local/writereview')
      placeId=url.searchParams.get('placeid') ?? undefined;
    if (['www.google.com','google.com','maps.google.com','www.google.co.ma','google.co.ma'].includes(url.hostname)
      && /^\/maps(?:\/|$)/.test(url.pathname)) {
      placeId=url.searchParams.get('query_place_id') ?? url.searchParams.get('placeid')
        ?? /!1s(ChI[A-Za-z0-9_-]{7,252})(?:!|\/|$)/.exec(url.pathname)?.[1];
    }
  }
  if (!placeId || !placePattern.test(placeId))
    throw new HttpError(400,'Collez le lien « Demander des avis » de Google ou renseignez le Place ID de la fiche.');
  return {placeId,url:'https://search.google.com/local/writereview?placeid='+encodeURIComponent(placeId)};
}
export function reviewEnabled(shop:Shop) {
  return shop.reviews_enabled && Boolean(shop.google_review_url);
}
export function reviewVisible(request:ReviewRequest, now:Date = new Date()) {
  return !request.declined_at && new Date(request.expires_at)>now &&
    (!request.later_at || request.reminded_at && new Date(request.reminded_at)>new Date(request.later_at));
}
export function ticketNumber(config:Config,ticket:Ticket) {
  return ticket.phone_cipher ? decrypt(config,ticket.phone_cipher,`phone:${ticket.id}`) : null;
}
function secret(config:Config, request:ReviewRequest) {
  return decrypt(config,request.public_cipher,`review:${request.id}`);
}
export function reviewPath(shop:Shop, value?:string) {
  return '/'+shop.slug+'/avis'+(value?'/'+value:'');
}
export function reviewLink(config:Config,shop:Shop,request:ReviewRequest) {
  return new URL(reviewPath(shop,secret(config,request)),config.APP_URL).href;
}
export function reviewMessage(shop:Shop,link:string,reminder=false,lang:Lang='fr') {
  return reminder
    ? `${shop.name} · ${translate(lang,'Si vous souhaitez partager votre expérience sur Google : {link}',{link})}`
    : translate(lang,'Merci de votre visite chez {shop}. Votre avis sur Google est bienvenu : {link}',{shop:shop.name,link});
}
export async function reviewForTicket(tx:Connection,shop:Shop,ticketId:string) {
  return one<ReviewRequest>(tx,'SELECT * FROM review_requests WHERE shop_id=$1 AND ticket_id=$2',[shop.id,ticketId]);
}
export async function recentPhoneReview(tx:Connection,config:Config,shop:Shop,number:string) {
  return one<ReviewRequest>(tx,`SELECT * FROM review_requests WHERE shop_id=$1 AND phone_hash=$2 AND created_at>now()-interval '90 days'
    ORDER BY created_at DESC LIMIT 1`,[shop.id,digest(config,'review-phone',shop.id+':'+number)]);
}
// All callers hold the shop lock, serializing ticket and phone deduplication.
export async function createReview(tx:Connection,config:Config,shop:Shop,input:{
  ticket?:Ticket; actor?:string; resourceId?:string; name?:string; number:string|null;
  source:'automatic'|'manual'; channel:Channel; consent?:boolean;
}) {
  const id=randomUUID();
  const value=token();
  const ticket=input.ticket;
  const consent=ticket?.consent ?? input.consent ?? false;
  const schedule=consent && input.number ? shop.review_reminder_minutes : null;
  const created = (await one<ReviewRequest>(tx,`INSERT INTO review_requests
    (id,shop_id,ticket_id,resource_id,actor_id,guest_name,phone_hash,reminder_phone_cipher,public_digest,public_cipher,source,channel,reminder_due_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now()+$13::int*interval '1 minute') RETURNING *`,[
    id,shop.id,ticket?.id??null,ticket?.resource_id??input.resourceId??null,input.actor??null,input.name??null,
    input.number ? digest(config,'review-phone',shop.id+':'+input.number) : null,
    !ticket && schedule ? encrypt(config,input.number!,`review-phone:${id}`) : null,
    digest(config,'review',value),encrypt(config,value,`review:${id}`),input.source,input.channel,schedule,
  ]))!;
  if (ticket) {
    await appendReviewTicketEvent(tx,shop.id,ticket.id,'review.requested',input.actor??null,
      `ticket:${ticket.id}:review:${id}`,{reviewId:id,source:input.source,channel:input.channel},ticket);
  }
  return created;
}
export async function appendReviewTicketEvent(
  tx:Connection,shopId:string,ticketId:string|null,eventType:'review.requested'|'review.whatsapp_opened'|'review.clicked'|'review.observed',
  actorId:string|null,idempotencyKey:string,meta:Record<string,string|null>,knownTicket?:Ticket,
) {
  if (!ticketId) return;
  const ticket=knownTicket ?? await one<Ticket>(tx,'SELECT id,version,status,presence FROM tickets WHERE shop_id=$1 AND id=$2',[shopId,ticketId]);
  if (!ticket) return;
  await tx.query(
    `INSERT INTO ticket_events (shop_id,ticket_id,version,event_type,from_status,to_status,from_presence,to_presence,actor_id,meta)
     VALUES ($1,$2,$3,$4,$5,$5,$6,$6,$7,$8)
     ON CONFLICT (shop_id,ticket_id,version,event_type) DO NOTHING`,
    [shopId,ticket.id,ticket.version,eventType,ticket.status,ticket.presence,actorId,meta],
  );
  await tx.query(
    `INSERT INTO ticket_outbox (id,shop_id,ticket_id,event_type,idempotency_key,payload)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (shop_id,idempotency_key) DO NOTHING`,
    [randomUUID(),shopId,ticket.id,eventType,idempotencyKey,meta],
  );
}
export async function automaticReview(tx:Connection,config:Config,shop:Shop,ticket:Ticket,actor:string|null) {
  if (!actor || !reviewEnabled(shop) || !shop.reviews_automatic || await reviewForTicket(tx,shop,ticket.id)) return;
  const number=ticketNumber(config,ticket);
  if (number && await recentPhoneReview(tx,config,shop,number)) return;
  await createReview(tx,config,shop,{ticket,number,actor,source:'automatic',channel:'screen'});
}
export async function availableSms(tx:Connection,shop:Shop) {
  const held=await one<{count:number}>(tx,`SELECT count(*)::int AS count FROM notifications
    WHERE shop_id=$1 AND state IN ('pending','sending','unknown')`,[shop.id]);
  return shop.sms_balance>held!.count;
}
export async function enqueueReviewSms(tx:Connection,config:Config,shop:Shop,request:ReviewRequest,number:string,reminder=false) {
  const id=randomUUID();
  const event=reminder?'review_reminder':'review_request';
  const source=await one<{lang:Lang}>(tx,'SELECT lang FROM tickets WHERE shop_id=$1 AND id=$2',[shop.id,request.ticket_id]);
  await tx.query(`INSERT INTO notifications (id,shop_id,review_id,event,body_cipher,recipient_cipher) VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (shop_id,review_id,event) DO NOTHING`,[id,shop.id,request.id,event,
    encrypt(config,reviewMessage(shop,reviewLink(config,shop,request),reminder,source?.lang),`sms:${id}`),
    encrypt(config,number,`sms-phone:${id}`)]);
}
export async function reviewMaintenance(db:Database,config:Config) {
  const {rows}=await db.query<{shop_id:string}>(`SELECT DISTINCT r.shop_id FROM review_requests r JOIN shops s ON s.id=r.shop_id
    WHERE (r.expires_at<=now() AND r.expired_at IS NULL)
      OR (s.reviews_enabled AND s.google_review_url IS NOT NULL AND r.expires_at>now()
        AND r.reminder_due_at<=now() AND r.reminded_at IS NULL AND r.declined_at IS NULL AND r.clicked_at IS NULL)`);
  for (const {shop_id} of rows) {
    await withTenant(db,shop_id,async tx=>{
      const shop=await one<Shop>(tx,'SELECT * FROM shops WHERE id=$1 FOR UPDATE',[shop_id]);
      if (!shop) return;
      const {rows:expired}=await tx.query(`UPDATE review_requests SET expired_at=now(),state='expired',reminder_phone_cipher=NULL
        WHERE shop_id=$1 AND expires_at<=now() AND expired_at IS NULL RETURNING id`,[shop_id]);
      let changed=expired.length>0;
      if (reviewEnabled(shop)) {
        const {rows:due}=await tx.query<ReviewRequest>(`SELECT * FROM review_requests WHERE shop_id=$1 AND expires_at>now()
          AND reminder_due_at<=now() AND reminded_at IS NULL AND declined_at IS NULL AND clicked_at IS NULL`,[shop_id]);
        for (const request of due) {
          if (shop.review_reminder_sms && config.SMS_HTTP_URL && !shop.demo && await availableSms(tx,shop)) {
            const ticket=request.ticket_id ? await one<Ticket>(tx,'SELECT * FROM tickets WHERE shop_id=$1 AND id=$2',[shop.id,request.ticket_id]) : null;
            const number=ticket ? ticketNumber(config,ticket) : request.reminder_phone_cipher
              ? decrypt(config,request.reminder_phone_cipher,`review-phone:${request.id}`) : null;
            if (number) await enqueueReviewSms(tx,config,shop,request,number,true);
          }
          await tx.query(`UPDATE review_requests SET reminded_at=now(),state='reminded',reminder_phone_cipher=NULL WHERE shop_id=$1 AND id=$2`,[shop_id,request.id]);
          changed=true;
        }
      }
      if (changed) await tx.query('UPDATE shops SET revision=revision+1 WHERE id=$1',[shop_id]);
    });
  }
}
export async function findReview(tx:Connection,config:Config,shop:Shop,value:string) {
  const request=await one<ReviewRequest>(tx,'SELECT * FROM review_requests WHERE shop_id=$1 AND public_digest=$2',[shop.id,digest(config,'review',value)]);
  if (!request) throw new HttpError(404,'Demande d’avis introuvable.');
  return request;
}
const confidential=new Set(['laboratoire','radiologie','pharmacie','cabinet']);
export async function publicReview(tx:Connection,config:Config,shop:Shop,request:ReviewRequest,ticket?:Ticket) {
  if (!reviewEnabled(shop)||!reviewVisible(request)) return null;
  const target=ticket ?? (request.ticket_id ? await one<Ticket>(tx,'SELECT * FROM tickets WHERE shop_id=$1 AND id=$2',[shop.id,request.ticket_id]) : undefined);
  const facts:{key:string;label:string;sentence:string}[]=[];
  let service:string|undefined;
  if (target && !confidential.has(shop.template) && ['done','picked_up'].includes(target.status)) {
    service=(await one<{name:string}>(tx,'SELECT name FROM services WHERE shop_id=$1 AND id=$2',[shop.id,target.service_id]))?.name;
    const resource=(await one<{name:string}>(tx,'SELECT name FROM resources WHERE shop_id=$1 AND id=$2',[shop.id,target.resource_id]))?.name;
    const minutes=target.started_at && target.finished_at ? Math.round((+new Date(target.finished_at)-+new Date(target.started_at))/60000) : 0;
    if (service) facts.push({key:'service',label:service,sentence:`Service : ${service}.`});
    if (minutes>0) facts.push({key:'duration',label:`${minutes} min`,sentence:`Durée du service : ${minutes} min.`});
    if (resource) facts.push({key:'resource',label:resource,sentence:`Poste : ${resource}.`});
  }
  const name=target?.name??request.guest_name;
  const greeting=name ? 'Merci '+name : 'Merci';
  const title=target?.status==='picked_up' ? (service ? `${greeting}, ${service} récupéré.` : `${greeting}, c’est terminé.`)
    : target?.status==='done' ? `${greeting}, c’est terminé.` : `${greeting} pour votre visite.`;
  const value=secret(config,request);
  const shareUrl=new URL(reviewPath(shop,value),config.APP_URL).href;
  return {id:request.id,token:value,title,facts,displayed:Boolean(request.displayed_at),reminded:Boolean(request.reminded_at),
    googlePath:'/api/public/'+shop.slug+'/reviews/'+value+'/google',
    qrPath:'/api/public/'+shop.slug+'/reviews/'+value+'/qr',shareUrl};
}
