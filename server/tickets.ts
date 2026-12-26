import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { digest, equals, token } from './auth';
import { confirmWindow, reservation, reservedLoad, slots } from './bookings';
import { catalog, log, openNow, touch } from './commerce';
import type { Config } from './config';
import { one, type Connection } from './db';
import { estimate, resourceCanServe, worksAt } from './estimate';
import { HttpError, phone } from './http';
import { decrypt, encrypt, inProgress, queueWaiting, text, uuid, type Shop, type Ticket } from './model';
import { type Mode,
  ACTIVE_STATUSES,
  REMOTE_ORIGINS,
  TERMINAL_STATUSES,
  isTransitionAllowed,
  presenceForStatus,
  templateVersion,
  templates,
  wajedActions,
  type Presence,
  type Status,
  type TicketOrigin,
} from '../shared/templates';
import { enqueue, approaching } from './sms';
import { automaticReview } from './reviews';

export const origins = ['counter', 'onsite_qr', 'remote', 'whatsapp', 'instagram', 'qrib'] as const;
export const presences = ['unknown', 'on_site', 'remote', 'delayed'] as const;
const ACCESS_TTL_MS = 7 * 86400_000;
export const MAX_PICKUP_ATTEMPTS = 5;
const PICKUP_LOCKOUT_MS = 15 * 60_000;

export const ticketInput = z.object({
  name:text(60), phone:z.string().trim().max(40).optional(), consent:z.boolean().default(false),
  resourceId:uuid.optional(),
  serviceId:uuid.optional(),
  serviceIds:z.array(uuid).min(1).max(10).optional(),
  mode:z.enum(['nouba','wajed']).optional(),
  detail:z.record(z.string(),z.string().trim().max(120)).default({}),
  slot:z.iso.datetime({offset:true}).optional(),
  requestId:uuid.optional(),
  newJourney:z.boolean().optional(),
  origin:z.enum(origins).optional(),
  presence:z.enum(presences).optional(),
}).refine(value => Boolean(value.serviceId || value.serviceIds?.length), {
  message: 'Sélectionnez au moins une prestation.',
  path: ['serviceId'],
});

export function resolveServiceIds(input: { serviceId?: string; serviceIds?: string[] }): string[] {
  const raw = input.serviceIds?.length ? input.serviceIds : input.serviceId ? [input.serviceId] : [];
  return Array.from(new Set(raw));
}

export function ticketPhoneHash(config: Config, shopId: string, normalizedPhone: string) {
  return digest(config, 'ticket-phone', `${shopId}:${normalizedPhone}`);
}

const orderStatusForTicket: Partial<Record<Status, 'en_cours'|'prete'|'terminee'|'annulee'>> = {
  active: 'en_cours', soon: 'en_cours', ready: 'prete', unclaimed: 'prete',
  done: 'terminee', picked_up: 'terminee', cancelled: 'annulee', absent: 'annulee', no_show: 'annulee',
};
const orderStatusesBefore = {
  en_cours: ['demande', 'confirmee'],
  prete: ['demande', 'confirmee', 'en_cours'],
  terminee: ['demande', 'confirmee', 'en_cours', 'prete'],
  annulee: ['demande', 'confirmee', 'en_cours', 'prete'],
};

export const MAX_ACTIVE_PER_PHONE = 5;
// N05 : un second parcours exige une confirmation explicite ; l'autre ticket n'est jamais révélé.
// L'appelant verrouille le commerce, le comptage est donc sans course.
export async function assertPhoneCanQueue(tx: Connection, shopId: string, phoneHash: string, newJourney = false) {
  const row = await one<{count:number}>(tx,
    'SELECT count(*)::int AS count FROM tickets WHERE shop_id=$1 AND phone_hash=$2 AND mode<>\'cod\' AND status=ANY($3::text[])',
    [shopId, phoneHash, ACTIVE_STATUSES]);
  if (row!.count >= MAX_ACTIVE_PER_PHONE)
    throw new HttpError(409,`Ce numéro a déjà ${MAX_ACTIVE_PER_PHONE} tickets en cours dans ce commerce.`,'PHONE_LIMIT');
  if (row!.count && !newJourney)
    throw new HttpError(409,'Un ticket actif existe déjà pour ce numéro. Créer un nouveau ticket distinct ?','ACTIVE_TICKET');
}

export async function appendTicketEvent(
  tx: Connection,
  input: {
    shopId: string;
    ticketId: string;
    version: number;
    eventType: string;
    fromStatus?: Status | null;
    toStatus?: Status | null;
    fromPresence?: Presence | null;
    toPresence?: Presence | null;
    actorId?: string | null;
    meta?: Record<string, unknown>;
  },
) {
  await tx.query(
    `INSERT INTO ticket_events (shop_id,ticket_id,version,event_type,from_status,to_status,from_presence,to_presence,actor_id,meta)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (shop_id,ticket_id,version,event_type) DO NOTHING`,
    [
      input.shopId,
      input.ticketId,
      input.version,
      input.eventType,
      input.fromStatus ?? null,
      input.toStatus ?? null,
      input.fromPresence ?? null,
      input.toPresence ?? null,
      input.actorId ?? null,
      input.meta ?? {},
    ],
  );
  const orderStatus = input.toStatus && orderStatusForTicket[input.toStatus];
  if (orderStatus) {
    // La commande Vitrine suit son ticket, sans jamais revenir en arrière.
    await tx.query(
      `UPDATE vitrine_orders SET status=$3, updated_at=now()
       WHERE shop_id=$1 AND ticket_id=$2 AND status=ANY($4::text[])`,
      [input.shopId, input.ticketId, orderStatus, orderStatusesBefore[orderStatus]],
    );
  }
}

export async function enqueueOutbox(
  tx: Connection,
  input: {
    shopId: string;
    ticketId: string;
    eventType: string;
    idempotencyKey: string;
    payload?: Record<string, unknown>;
  },
) {
  await tx.query(
    `INSERT INTO ticket_outbox (id,shop_id,ticket_id,event_type,idempotency_key,payload)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (shop_id,idempotency_key) DO NOTHING`,
    [randomUUID(), input.shopId, input.ticketId, input.eventType, input.idempotencyKey, input.payload ?? {}],
  );
}

export async function waitData(db: Connection, shop: Shop, now: Date) {
  const {resources: listed,services} = await catalog(db,shop.id);
  const resources = listed.map(item => ({...item, offShift: !worksAt(item, now)}));
  const {rows:tickets} = await db.query<Ticket>(`SELECT * FROM tickets WHERE shop_id=$1 AND mode<>'cod' AND status=ANY($2::text[])
    ORDER BY priority DESC, queued_at,id`,[shop.id,[...queueWaiting,...inProgress]]);
  const ticketIds = tickets.map(t => t.id);
  const ticketServices: Record<string, { service_id: string; duration_minutes: number }[]> = {};
  if (ticketIds.length) {
    const {rows:tsRows} = await db.query<{ticket_id:string;service_id:string;duration_minutes:number}>(
      `SELECT ticket_id,service_id,duration_minutes FROM ticket_services
       WHERE shop_id=$1 AND ticket_id=ANY($2::uuid[]) ORDER BY position,service_id`,
      [shop.id, ticketIds],
    );
    for (const row of tsRows) (ticketServices[row.ticket_id] ??= []).push({ service_id: row.service_id, duration_minutes: row.duration_minutes });
  }
  const {rows:durations} = await db.query<{service_id:string;minutes:number}>(`
    SELECT service_id,(extract(epoch FROM finished_at-started_at)/60)::float AS minutes FROM tickets
    WHERE shop_id=$1 AND started_at IS NOT NULL AND finished_at>started_at AND finished_at<started_at+interval '8 hours'
    ORDER BY finished_at DESC LIMIT 200`,[shop.id]);
  const historical: Record<string,number[]> = {};
  for (const row of durations) (historical[row.service_id] ??= []).push(Math.max(1,row.minutes));
  const last = await one<{finished_at:Date}>(db,`SELECT finished_at FROM tickets WHERE shop_id=$1 AND mode<>'cod' AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`,[shop.id]);
  return {resources,services,tickets,ticketServices,historical,reserved:await reservedLoad(db,shop,now),lastPassage:last?.finished_at ?? null};
}

export async function addTicket(tx: Connection, config: Config, shop: Shop, input: z.infer<typeof ticketInput>, actor: string|null,
  scope: string|null = null) {
  if (input.requestId) {
    const previous = await one<{id:string;token_cipher:string}>(tx,`SELECT ticket_id AS id,token_cipher FROM ticket_requests
      WHERE shop_id=$1 AND request_id=$2 AND actor_id IS NOT DISTINCT FROM $3 AND expires_at>now()`,[shop.id,input.requestId,actor]);
    if (previous) {
      return {id:previous.id,token:decrypt(config,previous.token_cipher,`request:${shop.id}:${input.requestId}`)};
    }
  }
  const now = new Date();
  if (shop.closed) throw new HttpError(409,'Le commerce est fermé.');
  const preferredMode = shop.mode === 'nouba'
    ? (shop.nouba_enabled ? 'nouba' : shop.wajed_enabled ? 'wajed' : 'nouba')
    : (shop.wajed_enabled ? 'wajed' : shop.nouba_enabled ? 'nouba' : 'wajed');
  const ticketMode = input.mode ?? preferredMode;
  if (ticketMode === 'nouba' && !shop.nouba_enabled)
    throw new HttpError(409,'Le module Nouba est désactivé pour ce commerce.');
  if (ticketMode === 'wajed' && !shop.wajed_enabled)
    throw new HttpError(409,'Le module Wajed est désactivé pour ce commerce.');
  if (ticketMode === 'wajed' && input.slot)
    throw new HttpError(400,'Les créneaux Men be3d s’appliquent uniquement à Nouba.');
  // PRD §13 : file en pause ou hors horaires -> aucun nouveau ticket Daba, réservation Men be3d toujours possible.
  if (shop.paused && !input.slot)
    throw new HttpError(409,'Les entrées sont en pause. Réservez un créneau Men be3d.');
  if (!actor && !input.slot && !openNow(shop,now))
    throw new HttpError(409,'Le commerce est fermé. Choisissez un créneau Men be3d.');
  if (!actor && ticketMode === 'wajed' && !shop.self_drop) throw new HttpError(403,'Présentez-vous au comptoir pour créer votre dépôt.');
  const origin: TicketOrigin = input.origin ?? (actor ? 'counter' : 'onsite_qr');
  const number = input.phone ? phone(input.phone) : null;
  if (REMOTE_ORIGINS.has(origin) && !number)
    throw new HttpError(400,'Un numéro de téléphone est obligatoire pour un ticket à distance.');
  if (input.consent && !number) throw new HttpError(400,'Un téléphone est requis pour les alertes SMS.');

  const data = await waitData(tx,shop,now);
  const serviceIds = resolveServiceIds(input);
  const selectedServices = serviceIds.map(sid => data.services.find(item => item.id === sid));
  if (selectedServices.some(item => !item)) throw new HttpError(404,'Service introuvable.');
  const resolvedServices = selectedServices as NonNullable<typeof selectedServices[number]>[];
  const primaryService = resolvedServices[0];
  let resourceId = input.resourceId ?? scope ?? undefined;
  if (scope && resourceId !== scope) throw new HttpError(404,'Ressource introuvable.');
  if (resourceId) {
    const chosen = data.resources.find(item => item.id === resourceId);
    if (!chosen) throw new HttpError(404,'Ressource introuvable.');
    if (!resourceCanServe(chosen, serviceIds)) {
      throw new HttpError(409, chosen.available === false
        ? 'Cette ressource est temporairement indisponible.'
        : 'Cette ressource ne propose pas toutes les prestations sélectionnées.');
    }
  }
  const eligibleResources = data.resources.filter(item => resourceCanServe(item, serviceIds));
  if (!eligibleResources.length) throw new HttpError(409,'Aucune ressource disponible pour ces prestations.');
  let slot: Awaited<ReturnType<typeof slots>>[number] | undefined;
  if (input.slot) {
    if (!resourceId) throw new HttpError(400,'Choisissez une ressource.');
    slot = (await slots(tx,shop,eligibleResources.filter(item => item.id === resourceId),now,serviceIds))
      .find(item => item.starts_at.getTime() === new Date(input.slot!).getTime());
    if (!slot) throw new HttpError(409,'Ce créneau est complet ou indisponible.');
  }
  resourceId ??= estimate({...data,resources:eligibleResources,service:primaryService,serviceIds,paused:false,now,lastPassage:data.lastPassage}).resourceId;
  if (!resourceId) throw new HttpError(409,'Aucune ressource disponible.');
  const detail: Record<string,string> = {};
  if (ticketMode === 'wajed') {
    for (const field of templates[shop.template].fields) {
      detail[field.key] = text(field.max).parse(input.detail[field.key]);
      if (field.kind === 'integer' && !/^[1-9]\d*$/.test(detail[field.key])) throw new HttpError(400,`Valeur invalide pour le champ « ${field.label} ».`);
    }
  } else if (templates[shop.template].pattern === 'nouba') {
    for (const field of templates[shop.template].fields) {
      detail[field.key] = text(field.max).parse(input.detail[field.key]);
      if (field.kind === 'integer' && !/^[1-9]\d*$/.test(detail[field.key])) throw new HttpError(400,`Valeur invalide pour le champ « ${field.label} ».`);
    }
  }

  const phoneHash = number ? ticketPhoneHash(config, shop.id, number) : null;
  if (phoneHash) await assertPhoneCanQueue(tx, shop.id, phoneHash, input.newJourney);

  const id = randomUUID();
  const publicToken = token();
  const pickup = ticketMode === 'wajed' ? String(randomInt(0,1_000_000)).padStart(6,'0') : null;
  const status: Status = slot ? 'reserved' : ticketMode === 'wajed' ? 'deposited' : actor ? 'present' : 'route';
  const defaultPresence: Presence = origin === 'counter' || origin === 'onsite_qr' && !slot && status === 'present'
    ? 'on_site'
    : REMOTE_ORIGINS.has(origin) || status === 'reserved' || status === 'route'
      ? 'remote'
      : 'on_site';
  const presence: Presence = input.presence ?? defaultPresence;
  const tVersion = templateVersion(shop.template);
  const accessExpiresAt = new Date(now.getTime() + ACCESS_TTL_MS);

  await tx.query(
    `INSERT INTO tickets (
      id,shop_id,resource_id,service_id,mode,name,phone_cipher,phone_hash,consent,detail,status,presence,origin,
      template_id,template_version,version,public_digest,access_expires_at,pickup_digest,pickup_cipher,history,created_at,queued_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,1,$16,$17,$18,$19,$20,$21,$22)`,
    [
      id,shop.id,resourceId,primaryService.id,ticketMode,input.name,
      number && encrypt(config,number,`phone:${id}`),phoneHash,input.consent,
      detail,status,presence,origin,shop.template,tVersion,
      digest(config,'ticket',publicToken),accessExpiresAt,
      pickup && digest(config,'pickup',id+pickup),pickup && encrypt(config,pickup,`pickup:${id}`),
      {[status]:now.toISOString()},now,slot ? null : now,
    ],
  );

  for (const [position, srv] of resolvedServices.entries()) {
    await tx.query(
      `INSERT INTO ticket_services (shop_id,ticket_id,service_id,position,duration_minutes)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (shop_id,ticket_id,service_id) DO NOTHING`,
      [shop.id, id, srv.id, position, srv.minutes],
    );
  }

  if (slot) await tx.query('INSERT INTO reservations VALUES ($1,$2,$3,$4,$5)',[id,shop.id,resourceId,slot.starts_at,slot.ends_at]);
  if (input.requestId) await tx.query(`INSERT INTO ticket_requests VALUES ($1,$2,$3,$4,$5,now()+interval '24 hours')
    ON CONFLICT (shop_id,request_id) DO UPDATE SET ticket_id=EXCLUDED.ticket_id,actor_id=EXCLUDED.actor_id,
    token_cipher=EXCLUDED.token_cipher,expires_at=EXCLUDED.expires_at WHERE ticket_requests.expires_at<=now()`,
    [shop.id,input.requestId,id,actor,encrypt(config,publicToken,`request:${shop.id}:${input.requestId}`)]);

  await appendTicketEvent(tx, {
    shopId: shop.id,
    ticketId: id,
    version: 1,
    eventType: 'ticket.created',
    toStatus: status,
    toPresence: presence,
    actorId: actor,
    meta: { mode: ticketMode, origin, template_id: shop.template, template_version: tVersion, service_count: resolvedServices.length },
  });
  await enqueueOutbox(tx, {
    shopId: shop.id,
    ticketId: id,
    eventType: 'ticket.created',
    idempotencyKey: `ticket:${id}:v1:created`,
    payload: { mode: ticketMode, status, presence, origin, template_id: shop.template, template_version: tVersion, service_count: resolvedServices.length },
  });
  await log(tx,shop.id,actor,id,status,{ origin, presence, version: 1, template_version: tVersion, mode: ticketMode, service_count: resolvedServices.length });
  await touch(tx,shop.id);
  if (ticketMode === 'nouba') await approaching(tx,config,shop,resourceId);
  return {id,token:publicToken};
}

/** Déplace (ou pose) la réservation : l’ancien créneau reste intact tant que le nouveau n’est pas acquis. L’appelant verrouille le commerce. */
export async function reschedule(tx: Connection, config: Config, shop: Shop, ticket: Ticket, startsAt: string, actor: string | null, now = new Date()) {
  if (ticket.mode !== 'nouba' || !['reserved', 'route', 'present', 'late'].includes(ticket.status))
    throw new HttpError(409, 'Ce ticket ne peut plus changer de créneau.');
  const data = await waitData(tx, shop, now);
  const { rows } = await tx.query<{ service_id: string }>('SELECT service_id FROM ticket_services WHERE shop_id=$1 AND ticket_id=$2', [shop.id, ticket.id]);
  const serviceIds = rows.length ? rows.map(row => row.service_id) : [ticket.service_id];
  const free = (await slots(tx, shop, data.resources, now, serviceIds))
    .filter(slot => slot.starts_at.getTime() === new Date(startsAt).getTime());
  const chosen = free.find(slot => slot.resource_id === ticket.resource_id) ?? free[0];
  if (!chosen) throw new HttpError(409, 'Ce créneau est complet ou indisponible.');
  await tx.query('DELETE FROM reservations WHERE shop_id=$1 AND ticket_id=$2', [shop.id, ticket.id]);
  await tx.query('INSERT INTO reservations VALUES ($1,$2,$3,$4,$5)', [ticket.id, shop.id, chosen.resource_id, chosen.starts_at, chosen.ends_at]);
  const updated = (await one<Ticket>(tx,
    `UPDATE tickets SET status='reserved', resource_id=$3, queued_at=NULL, version=version+1,
       access_expires_at=greatest(access_expires_at, $4::timestamptz + interval '7 days')
     WHERE shop_id=$1 AND id=$2 RETURNING *`,
    [shop.id, ticket.id, chosen.resource_id, chosen.ends_at]))!;
  // Le rappel de l’ancien créneau reste dans le journal, sans bloquer celui du nouveau.
  await tx.query(`UPDATE notifications SET event=event || ':v' || $3 WHERE shop_id=$1 AND ticket_id=$2 AND event='booking_reminder'`,
    [shop.id, ticket.id, String(updated.version)]);
  await appendTicketEvent(tx, { shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.rescheduled',
    fromStatus: ticket.status, toStatus: 'reserved', actorId: actor, meta: { starts_at: chosen.starts_at } });
  await enqueueOutbox(tx, { shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.rescheduled',
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:rescheduled` });
  await log(tx, shop.id, actor, ticket.id, 'créneau modifié', { starts_at: chosen.starts_at });
  await touch(tx, shop.id);
  return updated;
}

export async function findPublic(tx: Connection, config: Config, shop: Shop, value: string) {
  const ticket = await one<Ticket>(tx,'SELECT * FROM tickets WHERE shop_id=$1 AND public_digest=$2',[shop.id,digest(config,'ticket',value)]);
  if (!ticket) throw new HttpError(404,'Ticket introuvable.');
  // PRD WAJ : un dépôt non retiré (garde non résolue) n'expire jamais côté suivi client.
  const custodyActive = ticket.mode === 'wajed' && ticket.status !== 'picked_up' && ticket.status !== 'cancelled';
  if (!custodyActive && ticket.access_expires_at && new Date(ticket.access_expires_at).getTime() <= Date.now()) {
    throw new HttpError(410,'Ce lien de suivi a expiré.');
  }
  return ticket;
}

export async function findTicket(tx: Connection, shop: Shop, id: string, scope: string|null = null) {
  const ticket = await one<Ticket>(tx,'SELECT * FROM tickets WHERE shop_id=$1 AND id=$2 AND mode<>\'cod\' AND ($3::uuid IS NULL OR resource_id=$3)',[shop.id,id,scope]);
  if (!ticket) throw new HttpError(404,'Ticket introuvable.');
  return ticket;
}

export async function customerTicket(db: Connection, config: Config, shop: Shop, ticket: Ticket) {
  const now = new Date();
  const data = await waitData(db,shop,now);
  const service = data.services.find(item => item.id === ticket.service_id)!;
  const {rows:tsRows} = await db.query<{id:string;name:string;minutes:number}>(
    `SELECT s.id, s.name, ts.duration_minutes AS minutes
     FROM ticket_services ts JOIN services s ON s.shop_id=ts.shop_id AND s.id=ts.service_id
     WHERE ts.shop_id=$1 AND ts.ticket_id=$2 ORDER BY ts.position, s.name`,
    [shop.id, ticket.id],
  );
  const distinctServices = tsRows.length ? tsRows : [{ id: service.id, name: service.name, minutes: service.minutes }];
  const serviceIds = distinctServices.map(item => item.id);
  const totalMinutes = distinctServices.reduce((sum, item) => sum + item.minutes, 0);
  const timing = [...queueWaiting,...inProgress].includes(ticket.status) ?
    estimate({...data,service,serviceIds,resourceId:ticket.resource_id,ticket,paused:shop.paused || shop.closed,now,lastPassage:data.lastPassage}) : undefined;
  const pickupCode = ticket.pickup_cipher && ['soon','ready','unclaimed'].includes(ticket.status) ?
    decrypt(config,ticket.pickup_cipher,`pickup:${ticket.id}`) : undefined;
  const {rows:events} = await db.query<{version:number;event_type:string;to_status:Status|null;to_presence:Presence|null;created_at:Date}>(
    `SELECT version,event_type,to_status,to_presence,created_at FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2 ORDER BY id LIMIT 100`,
    [shop.id, ticket.id],
  );
  return {
    id:ticket.id,name:ticket.name,status:ticket.status,presence:ticket.presence,origin:ticket.origin,
    mode:ticket.mode,service:service.name,services:distinctServices,totalMinutes,version:ticket.version,
    templateId:ticket.template_id ?? shop.template,templateVersion:ticket.template_version,
    accessExpiresAt:ticket.access_expires_at ? new Date(ticket.access_expires_at).toISOString() : undefined,
    calledAt:ticket.called_at ? new Date(ticket.called_at).toISOString() : undefined,
    priorityReason:ticket.priority_reason ?? undefined,
    delayCount:ticket.delay_count,maxDelays:shop.max_delays,
    resource:data.resources.find(item => item.id === ticket.resource_id)?.name,history:ticket.history,events,timing,
    position:ticket.mode === 'nouba' && timing && queueWaiting.includes(ticket.status) ? timing.ahead+1 : undefined,pickupCode,
    pickupUntil:ticket.ready_at ? new Date(new Date(ticket.ready_at).getTime()+shop.pickup_minutes*60000).toISOString() : undefined,
    reservation:await reservation(db,shop,ticket.id),
  };
}

export async function transition(
  tx: Connection,
  config: Config,
  shop: Shop,
  ticket: Ticket,
  status: Status,
  actor: string|null,
  options: { expectedVersion?: number; presence?: Presence; overrideReason?: string } = {},
) {
  if (options.expectedVersion !== undefined && options.expectedVersion !== ticket.version) {
    throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  }
  if (ticket.mode === 'wajed' && ['cancelled', 'absent', 'no_show', 'done'].includes(status)) {
    throw new HttpError(409,'Un dépôt ne peut pas être annulé ni clôturé sans résolution de garde.');
  }
  if (!isTransitionAllowed(ticket.mode as Mode, ticket.status, status)) {
    throw new HttpError(409,'Transition non autorisée pour ce ticket.');
  }
  const now = new Date();
  const ready = status === 'ready';
  const called = status === 'called';
  const pickedUp = status === 'picked_up';
  const finished = ready || status === 'done';
  const nextPresence = options.presence ?? presenceForStatus(status, ticket.presence);
  const extendAccess = status === 'done' || pickedUp
    ? new Date(now.getTime() + ACCESS_TTL_MS)
    : ticket.access_expires_at;

  const protectSlot = ticket.mode === 'nouba' && shop.protect_slots && ticket.status === 'reserved' && status === 'present';
  let updated: Ticket | undefined;
  try {
    updated = await one<Ticket>(
      tx,
      `UPDATE tickets SET
        status=$3,
        presence=$8,
        priority=CASE WHEN $11 THEN true ELSE priority END,
        version=version+1,
        history=history || $4::jsonb,
        access_expires_at=$9,
        queued_at=CASE WHEN status='reserved' AND $3='present' THEN $5 ELSE queued_at END,
        called_at=CASE WHEN $14 THEN $5 ELSE called_at END,
        started_at=CASE WHEN $3='active' THEN $5 ELSE started_at END,
        finished_at=CASE WHEN $6 THEN $5 ELSE finished_at END,
        ready_at=CASE WHEN $7 THEN $5 ELSE ready_at END,
        pickup_digest=CASE WHEN $12 THEN NULL ELSE pickup_digest END,
        pickup_cipher=CASE WHEN $12 THEN NULL ELSE pickup_cipher END,
        pickup_used_at=CASE WHEN $12 THEN $5 ELSE pickup_used_at END,
        pickup_locked_until=CASE WHEN $12 THEN NULL ELSE pickup_locked_until END,
        pickup_override_reason=CASE WHEN $12 AND $13::text IS NOT NULL THEN $13 ELSE pickup_override_reason END
       WHERE shop_id=$1 AND id=$2 AND version=$10
       RETURNING *`,
      [
        shop.id, ticket.id, status, {[status]:now.toISOString()}, now, finished, ready,
        nextPresence, extendAccess, ticket.version, protectSlot, pickedUp, options.overrideReason ?? null, called,
      ],
    );
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && error.code === '23505') {
      throw new HttpError(409,'Un autre ticket est déjà actif sur cette ressource.');
    }
    throw error;
  }
  if (!updated) throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');

  await appendTicketEvent(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    version: updated.version,
    eventType: 'ticket.status_changed',
    fromStatus: ticket.status,
    toStatus: status,
    fromPresence: ticket.presence,
    toPresence: nextPresence,
    actorId: actor,
  });
  await enqueueOutbox(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    eventType: 'ticket.status_changed',
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:status:${status}`,
    payload: { fromStatus: ticket.status, toStatus: status, fromPresence: ticket.presence, toPresence: nextPresence },
  });
  if (called) {
    await appendTicketEvent(tx, {
      shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.called',
      fromStatus: ticket.status, toStatus: 'called', fromPresence: ticket.presence, toPresence: nextPresence, actorId: actor,
    });
    await enqueueOutbox(tx, {
      shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.called',
      idempotencyKey: `ticket:${ticket.id}:v${updated.version}:called`,
      payload: { status: 'called' },
    });
  }
  if (status === 'active') {
    await appendTicketEvent(tx, {
      shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.started',
      fromStatus: ticket.status, toStatus: 'active', fromPresence: ticket.presence, toPresence: nextPresence, actorId: actor,
    });
    await enqueueOutbox(tx, {
      shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.started',
      idempotencyKey: `ticket:${ticket.id}:v${updated.version}:started`,
      payload: { status: 'active' },
    });
  }
  if (ready) {
    await appendTicketEvent(tx, {
      shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.ready',
      fromStatus: ticket.status, toStatus: 'ready', fromPresence: ticket.presence, toPresence: nextPresence, actorId: actor,
    });
    await enqueueOutbox(tx, {
      shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.ready',
      idempotencyKey: `ticket:${ticket.id}:v${updated.version}:ready`,
      payload: { status: 'ready' },
    });
  }
  if (pickedUp || status === 'done') {
    const override = Boolean(options.overrideReason);
    if (override) {
      await appendTicketEvent(tx, {
        shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.pickup_override',
        fromStatus: ticket.status, toStatus: 'picked_up', fromPresence: ticket.presence, toPresence: nextPresence, actorId: actor,
        meta: { reason: options.overrideReason },
      });
      await enqueueOutbox(tx, {
        shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.pickup_override',
        idempotencyKey: `ticket:${ticket.id}:v${updated.version}:pickup_override`,
        payload: { reason: options.overrideReason },
      });
    }
    await appendTicketEvent(tx, {
      shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.completed',
      fromStatus: ticket.status, toStatus: status, fromPresence: ticket.presence, toPresence: nextPresence, actorId: actor,
      meta: { mode: ticket.mode, override },
    });
    await enqueueOutbox(tx, {
      shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.completed',
      idempotencyKey: `ticket:${ticket.id}:v${updated.version}:completed`,
      payload: { mode: ticket.mode, status, override },
    });
  }
  await log(
    tx, shop.id, actor, ticket.id,
    options.overrideReason ? `retrait dérogation · ${options.overrideReason}` : status,
    { version: updated.version, presence: nextPresence, ...(options.overrideReason ? { override: true } : {}) },
  );
  if (status==='done'||pickedUp) await automaticReview(tx,config,shop,updated,actor);
  await touch(tx,shop.id);
  if (status === 'soon' || ready || (called || status === 'active' && ticket.status !== 'called') && ticket.mode === 'nouba' && shop.notify_turn)
    await enqueue(tx,config,shop,updated,called ? 'called' : status === 'active' ? 'active' : status);
  if (ticket.mode === 'nouba') await approaching(tx,config,shop,ticket.resource_id);
  return updated;
}

export async function updatePresence(
  tx: Connection,
  shop: Shop,
  ticket: Ticket,
  nextPresence: Presence,
  actor: string | null,
  expectedVersion?: number,
) {
  if (expectedVersion !== undefined && expectedVersion !== ticket.version) {
    throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  }
  if (TERMINAL_STATUSES.includes(ticket.status)) {
    throw new HttpError(409,'Ce ticket est déjà clôturé.');
  }
  if (ticket.presence === nextPresence) return ticket;
  const updated = await one<Ticket>(
    tx,
    `UPDATE tickets SET presence=$3, version=version+1 WHERE shop_id=$1 AND id=$2 AND version=$4 RETURNING *`,
    [shop.id, ticket.id, nextPresence, ticket.version],
  );
  if (!updated) throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');

  await appendTicketEvent(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    version: updated.version,
    eventType: 'ticket.presence_changed',
    fromStatus: ticket.status,
    toStatus: ticket.status,
    fromPresence: ticket.presence,
    toPresence: nextPresence,
    actorId: actor,
  });
  await enqueueOutbox(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    eventType: 'ticket.presence_changed',
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:presence:${nextPresence}`,
    payload: { fromPresence: ticket.presence, toPresence: nextPresence },
  });
  await log(tx, shop.id, actor, ticket.id, 'présence · ' + nextPresence, { version: updated.version, presence: nextPresence });
  await touch(tx, shop.id);
  return updated;
}

export async function rotateTicketAccess(
  tx: Connection,
  config: Config,
  shop: Shop,
  ticket: Ticket,
  kind: 'renew' | 'revoke' | 'recover',
  actor: string | null,
  expectedVersion?: number,
) {
  if (expectedVersion !== undefined && expectedVersion !== ticket.version) {
    throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  }
  const value = kind === 'revoke' ? null : token();
  const nextExpiry = value ? new Date(Date.now() + ACCESS_TTL_MS) : null;
  const updated = await one<Ticket>(
    tx,
    `UPDATE tickets SET public_digest=$3, access_expires_at=$4, version=version+1
     WHERE shop_id=$1 AND id=$2 AND version=$5 RETURNING *`,
    [shop.id, ticket.id, value && digest(config, 'ticket', value), nextExpiry, ticket.version],
  );
  if (!updated) throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  await tx.query('DELETE FROM ticket_requests WHERE shop_id=$1 AND ticket_id=$2', [shop.id, ticket.id]);

  const eventType = kind === 'revoke' ? 'ticket.link_revoked' : kind === 'recover' ? 'ticket.link_recovered' : 'ticket.link_renewed';
  await appendTicketEvent(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    version: updated.version,
    eventType,
    fromStatus: ticket.status,
    toStatus: ticket.status,
    fromPresence: ticket.presence,
    toPresence: ticket.presence,
    actorId: actor,
  });
  await enqueueOutbox(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    eventType,
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:${kind}`,
    payload: { kind, version: updated.version },
  });
  const label = kind === 'revoke' ? 'révocation lien ticket' : kind === 'recover' ? 'récupération lien ticket' : 'nouveau lien ticket';
  await log(tx, shop.id, actor, ticket.id, label, { version: updated.version });
  await touch(tx, shop.id);
  return { id: ticket.id, token: value, version: updated.version, accessExpiresAt: nextExpiry };
}

export async function recoverTicketLink(tx: Connection, config: Config, shop: Shop, rawPhone: string) {
  const number = phone(rawPhone);
  const hash = ticketPhoneHash(config, shop.id, number);
  // Tous les tickets en cours ; à défaut, le plus récent des sept derniers jours.
  const {rows} = await tx.query<Ticket>(
    `SELECT * FROM tickets
     WHERE shop_id=$1 AND phone_hash=$2
       AND (status=ANY($3::text[]) OR created_at>now()-interval '7 days')
     ORDER BY (status=ANY($3::text[])) DESC, created_at DESC LIMIT $4`,
    [shop.id, hash, ACTIVE_STATUSES, MAX_ACTIVE_PER_PHONE],
  );
  const active = rows.filter(row => ACTIVE_STATUSES.includes(row.status));
  for (const ticket of active.length ? active : rows.slice(0, 1)) await sendRecoveryLink(tx, config, shop, ticket);
  return rows.length > 0;
}

// Sans envoi possible, remplacer le lien le détruirait : l'ancien reste valide.
// shortcut: un refus du fournisseur après rotation perd quand même l'ancien lien ; garder les deux empreintes si observé.
async function canSendSms(tx: Connection, config: Config, shop: Shop, ticket: Ticket) {
  if (!ticket.consent || !ticket.phone_cipher || !config.SMS_HTTP_URL || shop.demo && config.NODE_ENV !== 'test') return false;
  const row = await one<{free:number}>(tx,`SELECT (sms_balance - sms_reserved - (SELECT count(*) FROM notifications
    WHERE shop_id=$1 AND state IN ('pending','sending','unknown') AND NOT (ticket_id IS NOT DISTINCT FROM $2 AND event LIKE 'link_recovery%')))::int AS free
    FROM shops WHERE id=$1`,[shop.id,ticket.id]);
  return row!.free > 0;
}

async function sendRecoveryLink(tx: Connection, config: Config, shop: Shop, ticket: Ticket) {
  if (!await canSendSms(tx, config, shop, ticket)) return;
  const rotated = await rotateTicketAccess(tx, config, shop, ticket, 'recover', null);
  if (rotated.token) {
    const link = new URL(`/${shop.slug}/t/${rotated.token}`, config.APP_URL).href;
    const id = randomUUID();
    const message = `${shop.name} · Nouveau lien de suivi de votre ticket : ${link}`;
    await tx.query(
      `UPDATE notifications SET state='disabled'
       WHERE shop_id=$1 AND ticket_id=$2 AND event LIKE 'link_recovery%' AND state='pending'`,
      [shop.id, ticket.id],
    );
    await tx.query(
      `INSERT INTO notifications (id,shop_id,ticket_id,event,body_cipher)
       VALUES ($1,$2,$3,$4,$5)`,
      [id, shop.id, ticket.id, `link_recovery:${rotated.version}`, encrypt(config, message, `sms:${id}`)],
    );
  }
}

async function requeueQueuedAt(tx: Connection, shop: Shop, ticket: Ticket, positions: number, now: Date) {
  if (positions <= 0) return ticket.queued_at ?? now;
  const {rows: peers} = await tx.query<{id:string;queued_at:Date|null;created_at:Date}>(
    `SELECT id,queued_at,created_at FROM tickets
     WHERE shop_id=$1 AND resource_id=$2 AND id<>$3 AND status IN ('route','present','late')
       AND priority=$4
       AND (coalesce(queued_at,created_at), id) >= ($5::timestamptz, $3::uuid)
     ORDER BY coalesce(queued_at,created_at), id
     LIMIT $6`,
    [shop.id, ticket.resource_id, ticket.id, ticket.priority, ticket.queued_at ?? ticket.created_at, positions],
  );
  if (!peers.length) return ticket.queued_at ?? now;
  const anchor = peers.at(-1)!;
  return new Date(new Date(anchor.queued_at ?? anchor.created_at).getTime() + 1000);
}

export async function markAbsent(
  tx: Connection,
  config: Config,
  shop: Shop,
  ticket: Ticket,
  actor: string,
  expectedVersion?: number,
) {
  if (ticket.mode !== 'nouba' || !['route','present','late','called','reserved'].includes(ticket.status)) {
    throw new HttpError(409,'Ce ticket ne peut pas être marqué absent.');
  }
  if (expectedVersion !== undefined && expectedVersion !== ticket.version) {
    throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  }
  if (ticket.status === 'reserved') {
    await transition(tx, config, shop, ticket, 'no_show', actor, { expectedVersion });
    return;
  }
  const nextCount = ticket.absent_count + 1;
  if (nextCount >= shop.max_absences) {
    await tx.query('UPDATE tickets SET absent_count=$3 WHERE shop_id=$1 AND id=$2', [shop.id, ticket.id, nextCount]);
    await transition(tx, config, shop, { ...ticket, absent_count: nextCount }, 'absent', actor, { expectedVersion });
    return;
  }
  const now = new Date();
  const nextQueuedAt = await requeueQueuedAt(tx, shop, ticket, shop.absent_requeue_positions, now);
  const updated = await one<Ticket>(
    tx,
    `UPDATE tickets
     SET status='late', presence='delayed', absent_count=$3, queued_at=$4, version=version+1,
         history=history || $5::jsonb
     WHERE shop_id=$1 AND id=$2 AND version=$6
     RETURNING *`,
    [shop.id, ticket.id, nextCount, nextQueuedAt, { late: now.toISOString() }, ticket.version],
  );
  if (!updated) throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  await appendTicketEvent(tx, {
    shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.absent_requeued',
    fromStatus: ticket.status, toStatus: 'late', fromPresence: ticket.presence, toPresence: 'delayed', actorId: actor,
    meta: { absent_count: nextCount, requeue_positions: shop.absent_requeue_positions },
  });
  await enqueueOutbox(tx, {
    shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.absent_requeued',
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:absent_requeued`,
    payload: { absent_count: nextCount, requeue_positions: shop.absent_requeue_positions },
  });
  await log(tx, shop.id, actor, ticket.id, `absence · replacé (${nextCount}/${shop.max_absences})`, { version: updated.version });
  await touch(tx, shop.id);
}

export async function delayTicket(
  tx: Connection,
  config: Config,
  shop: Shop,
  ticket: Ticket,
  actor: string | null,
  options: { expectedVersion?: number; reason?: string } = {},
) {
  if (ticket.mode !== 'nouba') throw new HttpError(409,'Action indisponible après le dépôt.');
  if (ticket.status === 'reserved') throw new HttpError(409,'Annulez et choisissez un autre créneau.');
  if (ticket.status === 'late' && ticket.delay_count >= shop.max_delays) return ticket;
  if (!['route','present','late','called'].includes(ticket.status)) throw new HttpError(409,'Ce ticket a déjà changé d’état.');
  if (ticket.delay_count >= shop.max_delays) {
    throw new HttpError(409, actor ? 'Nombre maximal de retards atteint pour ce ticket.' : 'Vous avez déjà signalé un retard pour ce ticket.');
  }
  if (options.expectedVersion !== undefined && options.expectedVersion !== ticket.version) {
    throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  }
  const now = new Date();
  const nextQueuedAt = await requeueQueuedAt(tx, shop, ticket, shop.delay_positions, now);
  const updated = await one<Ticket>(
    tx,
    `UPDATE tickets
     SET status='late', presence='delayed', delay_count=delay_count+1, queued_at=$3, version=version+1,
         history=history || $4::jsonb
     WHERE shop_id=$1 AND id=$2 AND version=$5
     RETURNING *`,
    [shop.id, ticket.id, nextQueuedAt, { late: now.toISOString() }, ticket.version],
  );
  if (!updated) throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  const reason = options.reason?.trim() || undefined;
  await appendTicketEvent(tx, {
    shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.delayed',
    fromStatus: ticket.status, toStatus: 'late', fromPresence: ticket.presence, toPresence: 'delayed', actorId: actor,
    meta: { delay_count: updated.delay_count, delay_positions: shop.delay_positions, ...(reason ? { reason } : {}) },
  });
  await enqueueOutbox(tx, {
    shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.delayed',
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:delayed`,
    payload: { delay_count: updated.delay_count, delay_positions: shop.delay_positions, ...(reason ? { reason } : {}) },
  });
  await log(tx, shop.id, actor, ticket.id, `late · +${shop.delay_positions} pos.${reason ? ' · ' + reason : ''}`, { version: updated.version, ...(reason ? { reason } : {}) });
  await touch(tx, shop.id);
  await approaching(tx, config, shop, ticket.resource_id);
  return updated;
}

export async function reassignTicket(
  tx: Connection,
  config: Config,
  shop: Shop,
  ticket: Ticket,
  targetResourceId: string,
  actor: string,
  options: { reason?: string; expectedVersion?: number } = {},
) {
  if (options.expectedVersion !== undefined && options.expectedVersion !== ticket.version) {
    throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  }
  if (TERMINAL_STATUSES.includes(ticket.status) || ticket.status === 'active') {
    throw new HttpError(409,'Impossible de réaffecter un ticket en cours ou clôturé.');
  }
  if (ticket.resource_id === targetResourceId) return ticket;
  const target = await one<{ id: string; name: string; available: boolean; skills: string[] | null }>(
    tx,
    'SELECT id,name,available,skills FROM resources WHERE shop_id=$1 AND id=$2',
    [shop.id, targetResourceId],
  );
  if (!target) throw new HttpError(404,'Ressource cible introuvable.');
  const { rows: tsRows } = await tx.query<{ service_id: string }>(
    'SELECT service_id FROM ticket_services WHERE shop_id=$1 AND ticket_id=$2 ORDER BY position',
    [shop.id, ticket.id],
  );
  const serviceIds = tsRows.length ? tsRows.map(row => row.service_id) : [ticket.service_id];
  if (!resourceCanServe(target, serviceIds)) {
    throw new HttpError(409, target.available === false
      ? 'La ressource cible est temporairement indisponible.'
      : 'La ressource cible ne couvre pas toutes les prestations de ce ticket.');
  }
  const updated = await one<Ticket>(
    tx,
    `UPDATE tickets SET resource_id=$3, version=version+1
     WHERE shop_id=$1 AND id=$2 AND version=$4 RETURNING *`,
    [shop.id, ticket.id, targetResourceId, ticket.version],
  );
  if (!updated) throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  await tx.query('UPDATE reservations SET resource_id=$3 WHERE shop_id=$1 AND ticket_id=$2', [shop.id, ticket.id, targetResourceId]);
  const reason = options.reason?.trim() || undefined;
  await appendTicketEvent(tx, {
    shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.reassigned',
    fromStatus: ticket.status, toStatus: ticket.status, fromPresence: ticket.presence, toPresence: ticket.presence, actorId: actor,
    meta: { from_resource_id: ticket.resource_id, to_resource_id: targetResourceId, ...(reason ? { reason } : {}) },
  });
  await enqueueOutbox(tx, {
    shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.reassigned',
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:reassigned`,
    payload: { from_resource_id: ticket.resource_id, to_resource_id: targetResourceId, ...(reason ? { reason } : {}) },
  });
  await log(tx, shop.id, actor, ticket.id, `affectation · ${target.name}${reason ? ' · ' + reason : ''}`, {
    version: updated.version, from_resource_id: ticket.resource_id, to_resource_id: targetResourceId, ...(reason ? { reason } : {}),
  });
  await touch(tx, shop.id);
  if (ticket.mode === 'nouba') {
    await approaching(tx, config, shop, ticket.resource_id);
    await approaching(tx, config, shop, targetResourceId);
  }
  return updated;
}

export async function customerAction(
  tx: Connection,
  config: Config,
  shop: Shop,
  ticket: Ticket,
  action: 'check-in'|'delay'|'cancel',
  expectedVersion?: number,
) {
  const {status} = ticket;
  if (ticket.mode !== 'nouba') throw new HttpError(409,'Action indisponible après le dépôt.');
  if (action === 'check-in' && status === 'present' || action === 'cancel' && status === 'cancelled') return;
  if (action === 'delay') {
    await delayTicket(tx, config, shop, ticket, null, { expectedVersion });
    return;
  }
  if (!['route','present','late','called','reserved'].includes(status)) throw new HttpError(409,'Ce ticket a déjà changé d’état.');
  if (action === 'check-in' && status === 'called') {
    await updatePresence(tx, shop, ticket, 'on_site', null, expectedVersion);
    return;
  }
  if (action === 'check-in' && status === 'reserved') {
    if (shop.paused || shop.closed || !openNow(shop)) throw new HttpError(409,'Le commerce n’accepte pas d’arrivées actuellement.');
    await confirmWindow(tx,shop,ticket.id,new Date());
  }
  const target = action === 'check-in' ? 'present' : 'cancelled';
  await transition(tx,config,shop,ticket,target,null,{ expectedVersion });
}

export async function depositFromNouba(
  tx: Connection,
  config: Config,
  shop: Shop,
  ticket: Ticket,
  actor: string,
  detailInput: Record<string, string> = {},
  expectedVersion?: number,
) {
  if (!shop.wajed_enabled) {
    throw new HttpError(409,'Le module Wajed est désactivé pour ce commerce.');
  }
  if (expectedVersion !== undefined && expectedVersion !== ticket.version) {
    throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  }
  if (ticket.mode !== 'nouba' || !['present', 'called', 'active', 'late'].includes(ticket.status)) {
    throw new HttpError(409,'Ce ticket ne peut pas être converti en dépôt Wajed.');
  }
  const merged: Record<string, string> = { ...ticket.detail };
  for (const [key, value] of Object.entries(detailInput)) {
    if (key.length <= 40 && typeof value === 'string') merged[key] = value.trim().slice(0, 120);
  }
  const now = new Date();
  const pickup = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const updated = await one<Ticket>(
    tx,
    `UPDATE tickets
     SET mode='wajed', status='deposited', presence='on_site', detail=$3,
         pickup_digest=$4, pickup_cipher=$5, pickup_attempts=0, pickup_locked_until=NULL, pickup_used_at=NULL,
         history=history || $6::jsonb, version=version+1
     WHERE shop_id=$1 AND id=$2 AND version=$7
     RETURNING *`,
    [
      shop.id, ticket.id, merged,
      digest(config, 'pickup', ticket.id + pickup),
      encrypt(config, pickup, `pickup:${ticket.id}`),
      { deposited: now.toISOString() },
      ticket.version,
    ],
  );
  if (!updated) throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  await appendTicketEvent(tx, {
    shopId: shop.id, ticketId: ticket.id, version: updated.version, eventType: 'ticket.deposited',
    fromStatus: ticket.status, toStatus: 'deposited', fromPresence: ticket.presence, toPresence: 'on_site', actorId: actor,
    meta: { from_mode: 'nouba', to_mode: 'wajed' },
  });
  await enqueueOutbox(tx, {
    shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.deposited',
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:deposited`,
    payload: { from_mode: 'nouba', to_mode: 'wajed', status: 'deposited' },
  });
  await log(tx, shop.id, actor, ticket.id, 'dépôt après Nouba', { version: updated.version });
  await touch(tx, shop.id);
  return updated;
}

export async function wajedAction(
  tx: Connection,
  config: Config,
  shop: Shop,
  ticket: Ticket,
  target: Status,
  actor: string,
  code?: string,
  expectedVersion?: number,
  options: { override?: boolean; reason?: string; canOverride?: boolean } = {},
): Promise<{ pickupError?: HttpError } | void> {
  if (ticket.mode !== 'wajed') throw new HttpError(409,'Ce ticket appartient à la file Nouba.');
  if (expectedVersion !== undefined && expectedVersion !== ticket.version) {
    throw new HttpError(409,'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  }
  if (ticket.status === target) return;
  if (!wajedActions[ticket.status]?.includes(target)) throw new HttpError(409,'Ce dépôt a déjà changé d’état.');
  if (target === 'active' && await one(tx,`SELECT id FROM tickets WHERE shop_id=$1 AND resource_id=$2 AND status IN ('active','soon')`,[shop.id,ticket.resource_id]))
    throw new HttpError(409,'Terminez le dépôt en cours sur cette ressource.');
  if (target === 'picked_up') {
    if (options.override) {
      if (!options.canOverride) throw new HttpError(403,'Dérogation de retrait réservée au responsable.');
      const reason = options.reason?.trim() ?? '';
      if (reason.length < 5) throw new HttpError(400,'Un motif explicite est obligatoire pour la dérogation.');
      await transition(tx, config, shop, ticket, 'picked_up', actor, { expectedVersion, overrideReason: reason });
      return;
    }
    if (ticket.pickup_used_at || !ticket.pickup_digest) {
      throw new HttpError(409,'Ce code de retrait a déjà été utilisé.');
    }
    if (ticket.pickup_locked_until && new Date(ticket.pickup_locked_until).getTime() > Date.now()) {
      return { pickupError: new HttpError(429,'Trop d’essais incorrects. Réessayez plus tard ou utilisez une dérogation motivée.') };
    }
    if (!code || !equals(ticket.pickup_digest, digest(config, 'pickup', ticket.id + code))) {
      const nextAttempts = ticket.pickup_attempts + 1;
      const locked = nextAttempts >= MAX_PICKUP_ATTEMPTS;
      const lockedUntil = locked ? new Date(Date.now() + PICKUP_LOCKOUT_MS) : null;
      await tx.query(
        `UPDATE tickets SET pickup_attempts=$3, pickup_locked_until=$4 WHERE shop_id=$1 AND id=$2`,
        [shop.id, ticket.id, nextAttempts, lockedUntil],
      );
      await log(tx, shop.id, actor, ticket.id, locked ? 'retrait verrouillé (essais)' : 'retrait refusé (code)', { attempts: nextAttempts });
      return {
        pickupError: locked
          ? new HttpError(429,'Trop d’essais incorrects. Saisie verrouillée 15 min.')
          : new HttpError(400,'Code de retrait incorrect.'),
      };
    }
  }
  await transition(tx,config,shop,ticket,target,actor,{ expectedVersion });
}

export async function nextNouba(tx: Connection, config: Config, shop: Shop, resourceId: string, actor: string,
  expected: {activeId:string|null;candidateId:string|null;confirm:boolean}) {
  if (!shop.nouba_enabled) throw new HttpError(409,'Le module Nouba est désactivé pour ce commerce.');
  const {rows} = await tx.query<Ticket>(`SELECT * FROM tickets WHERE shop_id=$1 AND resource_id=$2 AND mode='nouba' AND status IN ('active','called','present','route')
    ORDER BY (status='called') DESC, priority DESC,queued_at,id`,[shop.id,resourceId]);
  const current = rows.find(ticket => ticket.status === 'active');
  const candidate = rows.find(ticket => ticket.status === 'called' || ticket.status === 'present' || shop.call_policy === 'confirm' && ticket.status === 'route');
  if ((current?.id ?? null) !== expected.activeId || (candidate?.id ?? null) !== expected.candidateId)
    throw new HttpError(409,'La file a changé. Actualisez avant de continuer.');
  if (candidate?.status === 'route' && !expected.confirm) throw new HttpError(409,'Le prochain client n’est pas arrivé. Confirmez son appel.');
  if (current) await transition(tx,config,shop,current,'done',actor);
  if (candidate) await transition(tx,config,shop,candidate,'active',actor);
}
