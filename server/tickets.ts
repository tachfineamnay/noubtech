import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { digest, equals, token } from './auth';
import { confirmWindow, reservation, reservedLoad, slots } from './bookings';
import { catalog, log, openNow, touch } from './commerce';
import type { Config } from './config';
import { one, type Connection } from './db';
import { estimate } from './estimate';
import { HttpError, phone } from './http';
import { decrypt, encrypt, inProgress, queueWaiting, text, uuid, type Shop, type Ticket } from './model';
import { templates, wajedActions, type Status } from '../shared/templates';
import { enqueue, approaching } from './sms';
import { automaticReview } from './reviews';

export const ticketInput = z.object({
  name:text(60), phone:z.string().trim().max(40).optional(), consent:z.boolean().default(false),
  resourceId:uuid.optional(), serviceId:uuid, detail:z.record(z.string(),z.string().trim().max(120)).default({}),
  slot:z.iso.datetime({offset:true}).optional(),
  requestId:uuid.optional(),
});
export async function waitData(db: Connection, shop: Shop, now: Date) {
  const {resources,services} = await catalog(db,shop.id);
  const {rows:tickets} = await db.query<Ticket>(`SELECT * FROM tickets WHERE shop_id=$1 AND status=ANY($2::text[])
    ORDER BY priority DESC, queued_at,id`,[shop.id,[...queueWaiting,...inProgress]]);
  const {rows:durations} = await db.query<{service_id:string;minutes:number}>(`
    SELECT service_id,(extract(epoch FROM finished_at-started_at)/60)::float AS minutes FROM tickets
    WHERE shop_id=$1 AND started_at IS NOT NULL AND finished_at>started_at AND finished_at<started_at+interval '8 hours'
    ORDER BY finished_at DESC LIMIT 200`,[shop.id]);
  const historical: Record<string,number[]> = {};
  for (const row of durations) (historical[row.service_id] ??= []).push(Math.max(1,row.minutes));
  const last = await one<{finished_at:Date}>(db,`SELECT finished_at FROM tickets WHERE shop_id=$1 AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`,[shop.id]);
  return {resources,services,tickets,historical,reserved:await reservedLoad(db,shop,now),lastPassage:last?.finished_at ?? null};
}
export async function addTicket(tx: Connection, config: Config, shop: Shop, input: z.infer<typeof ticketInput>, actor: string|null,
  scope: string|null = null) {
  if (input.requestId) {
    const previous = await one<{id:string;token_cipher:string}>(tx,`SELECT ticket_id AS id,token_cipher FROM ticket_requests
      WHERE shop_id=$1 AND request_id=$2 AND actor_id IS NOT DISTINCT FROM $3 AND expires_at>now()`,[shop.id,input.requestId,actor]);
    if (previous) return {id:previous.id,token:decrypt(config,previous.token_cipher,`request:${shop.id}:${input.requestId}`)};
  }
  const now = new Date();
  if (shop.paused || shop.closed || (!actor && !input.slot && !openNow(shop,now)))
    throw new HttpError(409,shop.paused ? 'Les entrées sont en pause.' : 'Le commerce est fermé.');
  if (!actor && shop.mode === 'wajed' && !shop.self_drop) throw new HttpError(403,'Présentez-vous au comptoir pour créer votre dépôt.');
  const data = await waitData(tx,shop,now);
  const service = data.services.find(item => item.id === input.serviceId);
  if (!service) throw new HttpError(404,'Service introuvable.');
  let resourceId = input.resourceId ?? scope ?? undefined;
  if (scope && resourceId !== scope) throw new HttpError(404,'Ressource introuvable.');
  if (resourceId && !data.resources.some(item => item.id === resourceId)) throw new HttpError(404,'Ressource introuvable.');
  let slot: Awaited<ReturnType<typeof slots>>[number] | undefined;
  if (input.slot) {
    if (!resourceId) throw new HttpError(400,'Choisissez une ressource.');
    slot = (await slots(tx,shop,data.resources.filter(item => item.id === resourceId),now))
      .find(item => item.starts_at.getTime() === new Date(input.slot!).getTime());
    if (!slot) throw new HttpError(409,'Ce créneau est complet ou indisponible.');
  }
  resourceId ??= estimate({...data,service,paused:false,now}).resourceId;
  if (!resourceId) throw new HttpError(409,'Aucune ressource disponible.');
  const detail: Record<string,string> = {};
  for (const field of templates[shop.template].fields) {
    detail[field.key] = text(field.max).parse(input.detail[field.key]);
    if (field.kind === 'integer' && !/^[1-9]\d*$/.test(detail[field.key])) throw new HttpError(400,`Valeur invalide pour le champ « ${field.label} ».`);
  }
  const number = input.phone ? phone(input.phone) : null;
  if (input.consent && !number) throw new HttpError(400,'Un téléphone est requis pour les alertes SMS.');
  const id = randomUUID();
  const publicToken = token();
  const pickup = shop.mode === 'wajed' ? String(randomInt(0,1_000_000)).padStart(6,'0') : null;
  const status: Status = slot ? 'reserved' : shop.mode === 'wajed' ? 'deposited' : actor ? 'present' : 'route';
  await tx.query(`INSERT INTO tickets (id,shop_id,resource_id,service_id,mode,name,phone_cipher,consent,detail,status,public_digest,pickup_digest,pickup_cipher,history,created_at,queued_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [id,shop.id,resourceId,service.id,shop.mode,input.name,number && encrypt(config,number,`phone:${id}`),input.consent,
      detail,status,digest(config,'ticket',publicToken),pickup && digest(config,'pickup',id+pickup),pickup && encrypt(config,pickup,`pickup:${id}`),{[status]:now.toISOString()},now,slot ? null : now]);
  if (slot) await tx.query('INSERT INTO reservations VALUES ($1,$2,$3,$4,$5)',[id,shop.id,resourceId,slot.starts_at,slot.ends_at]);
  if (input.requestId) await tx.query(`INSERT INTO ticket_requests VALUES ($1,$2,$3,$4,$5,now()+interval '24 hours')
    ON CONFLICT (shop_id,request_id) DO UPDATE SET ticket_id=EXCLUDED.ticket_id,actor_id=EXCLUDED.actor_id,
    token_cipher=EXCLUDED.token_cipher,expires_at=EXCLUDED.expires_at WHERE ticket_requests.expires_at<=now()`,
    [shop.id,input.requestId,id,actor,encrypt(config,publicToken,`request:${shop.id}:${input.requestId}`)]);
  await log(tx,shop.id,actor,id,status);
  await touch(tx,shop.id);
  if (shop.mode === 'nouba') await approaching(tx,config,shop,resourceId);
  return {id,token:publicToken};
}
export async function findPublic(tx: Connection, config: Config, shop: Shop, value: string) {
  const ticket = await one<Ticket>(tx,'SELECT * FROM tickets WHERE shop_id=$1 AND public_digest=$2',[shop.id,digest(config,'ticket',value)]);
  if (!ticket) throw new HttpError(404,'Ticket introuvable.');
  return ticket;
}
export async function findTicket(tx: Connection, shop: Shop, id: string, scope: string|null = null) {
  const ticket = await one<Ticket>(tx,'SELECT * FROM tickets WHERE shop_id=$1 AND id=$2 AND ($3::uuid IS NULL OR resource_id=$3)',[shop.id,id,scope]);
  if (!ticket) throw new HttpError(404,'Ticket introuvable.');
  return ticket;
}
export async function customerTicket(db: Connection, config: Config, shop: Shop, ticket: Ticket) {
  const now = new Date();
  const data = await waitData(db,shop,now);
  const service = data.services.find(item => item.id === ticket.service_id)!;
  const timing = [...queueWaiting,...inProgress].includes(ticket.status) ?
    estimate({...data,service,resourceId:ticket.resource_id,ticket,paused:shop.paused || shop.closed,now}) : undefined;
  const pickupCode = ticket.pickup_cipher && ['soon','ready','unclaimed'].includes(ticket.status) ?
    decrypt(config,ticket.pickup_cipher,`pickup:${ticket.id}`) : undefined;
  return {id:ticket.id,name:ticket.name,status:ticket.status,mode:ticket.mode,service:service.name,
    resource:data.resources.find(item => item.id === ticket.resource_id)?.name,history:ticket.history,timing,
    position:ticket.mode === 'nouba' && timing && queueWaiting.includes(ticket.status) ? timing.ahead+1 : undefined,pickupCode,
    pickupUntil:ticket.ready_at ? new Date(new Date(ticket.ready_at).getTime()+shop.pickup_minutes*60000).toISOString() : undefined,
    reservation:await reservation(db,shop,ticket.id)};
}
export async function transition(tx: Connection, config: Config, shop: Shop, ticket: Ticket, status: Status, actor: string|null) {
  const now = new Date();
  const ready = status === 'ready';
  const finished = ready || status === 'done';
  await tx.query(`UPDATE tickets SET status=$3, history=history || $4::jsonb,
    queued_at=CASE WHEN status='reserved' AND $3='present' THEN $5 ELSE queued_at END,
    started_at=CASE WHEN $3='active' THEN $5 ELSE started_at END,
    finished_at=CASE WHEN $6 THEN $5 ELSE finished_at END,
    ready_at=CASE WHEN $7 THEN $5 ELSE ready_at END WHERE shop_id=$1 AND id=$2`,
    [shop.id,ticket.id,status,{[status]:now.toISOString()},now,finished,ready]);
  await log(tx,shop.id,actor,ticket.id,status);
  if (status==='done'||status==='picked_up') await automaticReview(tx,config,shop,ticket,actor);
  await touch(tx,shop.id);
  if (status === 'soon' || status === 'ready' || status === 'active' && shop.mode === 'nouba' && shop.notify_turn)
    await enqueue(tx,config,shop,ticket,status);
  if (shop.mode === 'nouba') await approaching(tx,config,shop,ticket.resource_id);
}
export async function customerAction(tx: Connection, config: Config, shop: Shop, ticket: Ticket, action: 'check-in'|'delay'|'cancel') {
  const {status} = ticket;
  if (ticket.mode !== 'nouba') throw new HttpError(409,'Action indisponible après le dépôt.');
  if (action === 'check-in' && status === 'present' || action === 'delay' && status === 'late' || action === 'cancel' && status === 'cancelled') return;
  if (!['route','present','late','reserved'].includes(status)) throw new HttpError(409,'Ce ticket a déjà changé d’état.');
  if (action === 'delay' && status === 'reserved') throw new HttpError(409,'Annulez et choisissez un autre créneau.');
  if (action === 'check-in' && status === 'reserved') {
    if (shop.paused || !openNow(shop)) throw new HttpError(409,'Le commerce n’accepte pas d’arrivées actuellement.');
    await confirmWindow(tx,shop,ticket.id,new Date());
  }
  const target = action === 'check-in' ? 'present' : action === 'delay' ? 'late' : 'cancelled';
  await transition(tx,config,shop,ticket,target,null);
}
export async function wajedAction(tx: Connection, config: Config, shop: Shop, ticket: Ticket, target: Status, actor:string, code?:string) {
  if (ticket.mode !== 'wajed') throw new HttpError(409,'Ce ticket appartient à la file Nouba.');
  if (ticket.status === target) return;
  if (!wajedActions[ticket.status]?.includes(target)) throw new HttpError(409,'Ce dépôt a déjà changé d’état.');
  if (target === 'active' && await one(tx,`SELECT id FROM tickets WHERE shop_id=$1 AND resource_id=$2 AND status IN ('active','soon')`,[shop.id,ticket.resource_id]))
    throw new HttpError(409,'Terminez le dépôt en cours sur cette ressource.');
  if (target === 'picked_up' && (!code || !ticket.pickup_digest || !equals(ticket.pickup_digest,digest(config,'pickup',ticket.id+code))))
    throw new HttpError(400,'Code de retrait incorrect.');
  await transition(tx,config,shop,ticket,target,actor);
}
export async function nextNouba(tx: Connection, config: Config, shop: Shop, resourceId: string, actor: string,
  expected: {activeId:string|null;candidateId:string|null;confirm:boolean}) {
  if (shop.mode !== 'nouba') throw new HttpError(409,'Ce commerce traite des dépôts Wajed.');
  const {rows} = await tx.query<Ticket>(`SELECT * FROM tickets WHERE shop_id=$1 AND resource_id=$2 AND status IN ('active','present','route')
    ORDER BY priority DESC,queued_at,id`,[shop.id,resourceId]);
  const current = rows.find(ticket => ticket.status === 'active');
  const candidate = rows.find(ticket => ticket.status === 'present' || shop.call_policy === 'confirm' && ticket.status === 'route');
  if ((current?.id ?? null) !== expected.activeId || (candidate?.id ?? null) !== expected.candidateId)
    throw new HttpError(409,'La file a changé. Actualisez avant de continuer.');
  if (candidate?.status === 'route' && !expected.confirm) throw new HttpError(409,'Le prochain client n’est pas arrivé. Confirmez son appel.');
  if (current) await transition(tx,config,shop,current,'done',actor);
  if (candidate) await transition(tx,config,shop,candidate,'active',actor);
}
