import { randomInt, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { digest, token } from './auth';
import { slots } from './bookings';
import { access, catalog, log, openNow, shopBySlug, touch } from './commerce';
import type { Config } from './config';
import { one, type Connection, type Database } from './db';
import { estimate, resourceCanServe } from './estimate';
import { HttpError, limit, phone, route } from './http';
import { decrypt, encrypt, resourceScope, rights, slug, text, tokenInput, uuid, type Member, type Shop, type Ticket } from './model';
import { automaticReview, type Channel } from './reviews';
import { approaching } from './sms';
import { appendTicketEvent, assertPhoneCanQueue, enqueueOutbox, ticketPhoneHash, findPublic, reschedule, transition, waitData } from './tickets';
import {
  TERMINAL_STATUSES,
  templateVersion,
  type Status,
} from '../shared/templates';
import {
  OFFER_ACTIONS,
  OFFER_KINDS,
  OFFER_PRICE_TYPES,
  ORDER_STATUSES,
  ORDER_TIMING_CHOICES,
  canTransitionOrder,
  maskPhoneNumber,
  orderStatusLabel,
  resolveOfferTicketMode,
  type OfferAction,
  type OfferKind,
  type OfferPriceType,
  type OrderStatus,
  type OrderTimingChoice,
  type PublicOrderSummary,
  type VitrineOffer,
} from '../shared/vitrine';

const ACCESS_TTL_MS = 7 * 86400_000;
const photoSchema = z
  .string()
  .max(450_000)
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/, 'Format d’image non supporté (PNG, JPEG ou WebP).');

const offerBodySchema = z.object({
  title: text(80),
  kind: z.enum(OFFER_KINDS),
  category: z.string().trim().max(50).default(''),
  description: z.string().trim().max(600).default(''),
  conditions: z.string().trim().max(400).default(''),
  price_type: z.enum(OFFER_PRICE_TYPES),
  price_mad: z.number().int().min(0).max(1_000_000).nullable().optional(),
  duration_minutes: z.number().int().min(1).max(1440).nullable().optional(),
  delay_text: z.string().trim().max(80).default(''),
  photo: photoSchema.nullable().optional(),
  action: z.enum(OFFER_ACTIONS),
  active: z.boolean().optional(),
  service_id: uuid.nullable().optional(),
  waitlist: z.enum(['', 'restock', 'precommande']).default(''),
}).superRefine((value, ctx) => {
  if (value.price_type === 'sur_devis') {
    if (value.price_mad !== null && value.price_mad !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['price_mad'],
        message: 'Le prix doit rester vide pour une offre sur devis.',
      });
    }
  } else if (value.price_mad === null || value.price_mad === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['price_mad'],
      message: 'Renseignez un prix en MAD.',
    });
  }
});

const offerPatchSchema = z.object({
  title: text(80).optional(),
  kind: z.enum(OFFER_KINDS).optional(),
  category: z.string().trim().max(50).optional(),
  description: z.string().trim().max(600).optional(),
  conditions: z.string().trim().max(400).optional(),
  price_type: z.enum(OFFER_PRICE_TYPES).optional(),
  price_mad: z.number().int().min(0).max(1_000_000).nullable().optional(),
  duration_minutes: z.number().int().min(1).max(1440).nullable().optional(),
  delay_text: z.string().trim().max(80).optional(),
  photo: photoSchema.nullable().optional(),
  action: z.enum(OFFER_ACTIONS).optional(),
  active: z.boolean().optional(),
  service_id: uuid.nullable().optional(),
  waitlist: z.enum(['', 'restock', 'precommande']).optional(),
});

const reorderSchema = z.object({
  ids: z.array(uuid).min(1).max(100),
});

const publicOrderSchema = z.object({
  offerId: uuid,
  price_type: z.enum(OFFER_PRICE_TYPES),
  price_mad: z.number().int().min(0).max(1_000_000).nullable(),
  name: text(60),
  phone: text(40).transform(phone),
  timing_choice: z.enum(ORDER_TIMING_CHOICES).default('daba'),
  slot: z.iso.datetime({ offset: true }).optional(),
  resourceId: uuid.optional(),
  note: z.string().trim().max(240).default(''),
  consent: z.boolean().default(false),
  requestId: uuid.optional(),
  website: z.string().max(120).optional(),
  newJourney: z.boolean().optional(),
  source: z.enum(['remote', 'onsite_qr', 'qrib', 'instagram', 'whatsapp']).default('remote'),
});

const orderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  reason: z.string().trim().max(240).optional(),
});

function assertOfferManager(member: Member) {
  if (!['owner', 'manager', 'secretary'].includes(member.role)) {
    throw new HttpError(403, 'La gestion des offres est réservée au responsable et à la secrétaire.');
  }
}

function serializeOffer(row: VitrineOffer) {
  return {
    id: row.id,
    shop_id: row.shop_id,
    title: row.title,
    kind: row.kind,
    category: row.category,
    description: row.description,
    conditions: row.conditions,
    price_type: row.price_type,
    price_mad: row.price_mad,
    duration_minutes: row.duration_minutes,
    delay_text: row.delay_text,
    photo: row.photo,
    action: row.action,
    active: row.active,
    sort_order: row.sort_order,
    ticket_mode: row.ticket_mode,
    service_id: row.service_id,
    waitlist: row.waitlist,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function serializePublicOffer(row: VitrineOffer) {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    category: row.category,
    description: row.description,
    conditions: row.conditions,
    price_type: row.price_type,
    price_mad: row.price_mad,
    duration_minutes: row.duration_minutes,
    delay_text: row.delay_text,
    photo: row.photo,
    action: row.action,
    sort_order: row.sort_order,
    ticket_mode: row.ticket_mode,
    service_id: row.service_id,
    waitlist: row.waitlist,
  };
}

type OrderRow = {
  id: string;
  shop_id: string;
  offer_id: string;
  ticket_id: string;
  resource_id: string;
  resource_name: string;
  service_id: string;
  customer_name: string;
  phone_cipher: string | null;
  timing_choice: OrderTimingChoice;
  slot_start: Date | null;
  note: string;
  status: OrderStatus;
  refusal_reason: string | null;
  ticket_mode: 'nouba' | 'wajed';
  ticket_status: Status;
  snapshot_title: string;
  snapshot_kind: OfferKind;
  snapshot_category: string;
  snapshot_description: string;
  snapshot_conditions: string;
  snapshot_price_type: OfferPriceType;
  snapshot_price_mad: number | null;
  snapshot_duration_minutes: number | null;
  snapshot_delay_text: string;
  snapshot_action: OfferAction;
  review_created_at: Date | null;
  review_channel: Channel | null;
  review_copied_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

export async function publicOrderForTicket(db: Connection, shopId: string, ticketId: string): Promise<PublicOrderSummary | null> {
  const row = await one<PublicOrderSummary>(
    db,
    `SELECT id, offer_id, status, timing_choice, note, refusal_reason,
            snapshot_title, snapshot_kind, snapshot_category, snapshot_description, snapshot_conditions,
            snapshot_price_type, snapshot_price_mad, snapshot_duration_minutes, snapshot_delay_text, snapshot_action,
            proposed_slot, created_at, updated_at
     FROM vitrine_orders
     WHERE shop_id=$1 AND ticket_id=$2`,
    [shopId, ticketId],
  );
  return row ?? null;
}

async function resolveServiceForOffer(tx: Connection, shopId: string, serviceId: string | null | undefined) {
  if (!serviceId) return null;
  const service = await one<{ id: string; minutes: number }>(
    tx,
    'SELECT id, minutes FROM services WHERE shop_id=$1 AND id=$2',
    [shopId, serviceId],
  );
  if (!service) throw new HttpError(400, 'Prestation liée introuvable dans ce commerce.');
  return service;
}

async function assertResourceFree(tx: Connection, shopId: string, ticket: Ticket) {
  if (await one(tx, `SELECT id FROM tickets WHERE shop_id=$1 AND resource_id=$2 AND id<>$3 AND status IN ('active','soon')`,
    [shopId, ticket.resource_id, ticket.id]))
    throw new HttpError(409, 'Terminez d’abord le ticket en cours sur cette ressource.');
}

async function completeTicketForOrder(
  tx: Connection,
  config: Config,
  shop: Parameters<typeof transition>[2],
  ticket: Ticket,
  actor: string,
) {
  if (TERMINAL_STATUSES.includes(ticket.status)) {
    if (ticket.status === 'done' || ticket.status === 'picked_up') {
      await automaticReview(tx, config, shop, ticket, actor);
    }
    return ticket;
  }
  // Un dépôt ne se clôt que par son code de retrait (ou la dérogation motivée) depuis la file.
  if (ticket.mode === 'wajed')
    throw new HttpError(409, 'Validez le retrait avec le code du client depuis le tableau de bord.', 'PICKUP_REQUIRED');
  if (ticket.status === 'active') return transition(tx, config, shop, ticket, 'done', actor);
  const otherActive = await one<{ id: string }>(
    tx,
    `SELECT id FROM tickets WHERE shop_id=$1 AND resource_id=$2 AND id<>$3 AND status='active' LIMIT 1`,
    [shop.id, ticket.resource_id, ticket.id],
  );
  if (!otherActive && ['reserved', 'route', 'present', 'late', 'called'].includes(ticket.status)) {
    const readyTicket = ticket.status === 'reserved'
      ? await transition(tx, config, shop, ticket, 'present', actor)
      : ticket;
    const activeTicket = await transition(tx, config, shop, readyTicket, 'active', actor);
    return transition(tx, config, shop, activeTicket, 'done', actor);
  }
  // Fallback when another ticket is currently active on the same resource: close directly so Vitrine completion never deadlocks.
  const now = new Date();
  const extendAccess = new Date(now.getTime() + ACCESS_TTL_MS);
  const updated = (await one<Ticket>(
    tx,
    `UPDATE tickets SET
       status='done',
       presence='on_site',
       version=version+1,
       history=history || $3::jsonb,
       access_expires_at=$4,
       finished_at=coalesce(finished_at, $5)
     WHERE shop_id=$1 AND id=$2
     RETURNING *`,
    [shop.id, ticket.id, { done: now.toISOString() }, extendAccess, now],
  ))!;
  await appendTicketEvent(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    version: updated.version,
    eventType: 'ticket.completed',
    fromStatus: ticket.status,
    toStatus: 'done',
    fromPresence: ticket.presence,
    toPresence: 'on_site',
    actorId: actor,
    meta: { mode: ticket.mode, source: 'vitrine' },
  });
  await enqueueOutbox(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    eventType: 'ticket.completed',
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:completed`,
    payload: { mode: ticket.mode, status: 'done', source: 'vitrine' },
  });
  await log(tx, shop.id, actor, ticket.id, 'done', { version: updated.version, source: 'vitrine' });
  await automaticReview(tx, config, shop, updated, actor);
  await touch(tx, shop.id);
  return updated;
}

async function cancelTicketForOrder(
  tx: Connection,
  config: Config,
  shop: Parameters<typeof transition>[2],
  ticket: Ticket,
  actor: string,
  reason: string,
) {
  if (TERMINAL_STATUSES.includes(ticket.status)) return ticket;
  // Un refus reste possible tant que rien n'est en garde au comptoir.
  if (ticket.mode === 'wajed' && (!['deposited', 'waiting'].includes(ticket.status) || ticket.presence === 'on_site'))
    throw new HttpError(409, 'Un dépôt en garde ne peut pas être annulé : faites le retrait depuis le tableau de bord.', 'PICKUP_REQUIRED');
  if (ticket.mode === 'nouba' && ['reserved', 'route', 'present', 'late', 'called'].includes(ticket.status)) {
    return transition(tx, config, shop, ticket, 'cancelled', actor);
  }
  const now = new Date();
  const updated = (await one<Ticket>(
    tx,
    `UPDATE tickets SET
       status='cancelled',
       version=version+1,
       history=history || $3::jsonb,
       pickup_digest=NULL,
       pickup_cipher=NULL
     WHERE shop_id=$1 AND id=$2
     RETURNING *`,
    [shop.id, ticket.id, { cancelled: now.toISOString() }],
  ))!;
  await appendTicketEvent(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    version: updated.version,
    eventType: 'ticket.status_changed',
    fromStatus: ticket.status,
    toStatus: 'cancelled',
    fromPresence: ticket.presence,
    toPresence: ticket.presence,
    actorId: actor,
    meta: { source: 'vitrine', reason },
  });
  await enqueueOutbox(tx, {
    shopId: shop.id,
    ticketId: ticket.id,
    eventType: 'ticket.status_changed',
    idempotencyKey: `ticket:${ticket.id}:v${updated.version}:status:cancelled`,
    payload: { fromStatus: ticket.status, toStatus: 'cancelled', source: 'vitrine', reason },
  });
  await touch(tx, shop.id);
  return updated;
}

export function vitrineRoutes(db: Database, config: Config) {
  const router = Router();

  // ---- Public endpoints ----
  router.get('/public/:shop/offers', route((req, res) => db.transaction(async db => {
    const shop = await shopBySlug(db, slug.parse(req.params.shop));
    const { rows } = await db.query<VitrineOffer>(
      `SELECT * FROM offers
       WHERE shop_id=$1 AND active=true AND hidden_at IS NULL
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
      [shop.id],
    );
    res.json({ offers: rows.map(serializePublicOffer) });
  })));

  router.post('/public/:shop/orders', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.shop);
    const input = publicOrderSchema.parse(req.body);
    if (input.website && input.website.trim().length > 0) {
      throw new HttpError(400, 'Requête invalide.');
    }
    const shopPre = await shopBySlug(db, shopSlug);
    await limit(db, `vitrine-order:ip:${shopPre.id}:${req.ip}`, 20, 3600);
    await limit(db, `vitrine-order:phone:${shopPre.id}:${ticketPhoneHash(config, shopPre.id, input.phone)}`, 6, 3600);

    const outcome = await db.transaction(async tx => {
      const shop = await shopBySlug(tx, shopSlug, true);

      if (input.requestId) {
        const previous = await one<{ order_id: string; ticket_id: string; token_cipher: string }>(
          tx,
          `SELECT o.id AS order_id, o.ticket_id, r.token_cipher
           FROM vitrine_orders o
           JOIN ticket_requests r ON r.shop_id=o.shop_id AND r.ticket_id=o.ticket_id
           WHERE o.shop_id=$1 AND o.request_id=$2 AND r.expires_at>now()`,
          [shop.id, input.requestId],
        );
        if (previous) {
          return {
            orderId: previous.order_id,
            id: previous.ticket_id,
            token: decrypt(config, previous.token_cipher, `request:${shop.id}:${input.requestId}`),
          };
        }
      }

      if (shop.closed) throw new HttpError(409, 'Le commerce est fermé.');
      if (!shop.nouba_enabled && !shop.wajed_enabled) {
        throw new HttpError(409, 'Activez Nouba ou Wajed pour accepter les commandes.');
      }

      const offer = await one<VitrineOffer>(
        tx,
        'SELECT * FROM offers WHERE shop_id=$1 AND id=$2 AND active=true AND hidden_at IS NULL',
        [shop.id, input.offerId],
      );
      if (!offer) throw new HttpError(404, 'Offre introuvable ou indisponible.');
      if (offer.waitlist) throw new HttpError(409, 'Cette offre se réserve par la liste d’attente.');
      if (offer.price_type !== input.price_type || offer.price_mad !== input.price_mad)
        throw new HttpError(409, 'Le prix de cette offre a changé. Vérifiez le nouveau prix avant de confirmer.', 'PRICE_CHANGED');

      const ticketMode = resolveOfferTicketMode(offer.action, shop.mode, shop.nouba_enabled, shop.wajed_enabled);
      const now = new Date();
      const useSlot = ticketMode === 'nouba' && input.timing_choice === 'men_be3d' && Boolean(input.slot);

      if (shop.paused && !useSlot && ticketMode === 'nouba' && input.timing_choice !== 'men_be3d') {
        throw new HttpError(409, 'Les entrées sont en pause. Choisissez Men be3d.');
      }
      if (!useSlot && input.timing_choice === 'daba' && ticketMode === 'nouba' && !openNow(shop, now)) {
        throw new HttpError(409, 'Le commerce est fermé. Choisissez Men be3d.');
      }

      const data = await waitData(tx, shop, now);
      const service = (offer.service_id ? data.services.find(s => s.id === offer.service_id) : undefined) ?? data.services[0];
      if (!service) throw new HttpError(409, 'Aucune prestation configurée dans ce commerce.');
      const eligibleResources = data.resources.filter(item => resourceCanServe(item, [service.id]));
      if (!eligibleResources.length) throw new HttpError(409, 'Aucune ressource disponible actuellement.');

      let resourceId = input.resourceId;
      if (resourceId) {
        const chosen = eligibleResources.find(item => item.id === resourceId);
        if (!chosen) throw new HttpError(409, 'Ressource sélectionnée indisponible.');
      }

      let chosenSlot: Awaited<ReturnType<typeof slots>>[number] | undefined;
      if (useSlot && input.slot) {
        const pool = resourceId ? eligibleResources.filter(item => item.id === resourceId) : eligibleResources;
        chosenSlot = (await slots(tx, shop, pool, now, [service.id]))
          .find(item => item.starts_at.getTime() === new Date(input.slot!).getTime());
        if (!chosenSlot) throw new HttpError(409, 'Ce créneau est complet ou indisponible.');
        resourceId = chosenSlot.resource_id;
      }

      resourceId ??= estimate({
        ...data,
        resources: eligibleResources,
        service,
        serviceIds: [service.id],
        paused: false,
        now,
        lastPassage: data.lastPassage,
      }).resourceId ?? eligibleResources[0].id;

      const phoneHash = ticketPhoneHash(config, shop.id, input.phone);
      await assertPhoneCanQueue(tx, shop.id, phoneHash, input.newJourney);

      const ticketId = randomUUID();
      const orderId = randomUUID();
      const publicToken = token();
      const pickup = ticketMode === 'wajed' ? String(randomInt(0, 1_000_000)).padStart(6, '0') : null;
      const ticketStatus: Status = chosenSlot ? 'reserved' : ticketMode === 'wajed' ? 'deposited' : 'route';
      const presence = ticketMode === 'wajed' ? 'remote' : 'remote';
      const tVersion = templateVersion(shop.template);
      const accessExpiresAt = new Date(now.getTime() + ACCESS_TTL_MS);

      const detail: Record<string, string> = { offre: offer.title.slice(0, 120) };
      if (input.note) detail.note = input.note.slice(0, 120);

      await tx.query(
        `INSERT INTO tickets (
          id,shop_id,resource_id,service_id,mode,name,phone_cipher,phone_hash,consent,detail,status,presence,origin,
          template_id,template_version,version,public_digest,access_expires_at,pickup_digest,pickup_cipher,history,created_at,queued_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$22,$13,$14,1,$15,$16,$17,$18,$19,$20,$21)`,
        [
          ticketId, shop.id, resourceId, service.id, ticketMode, input.name,
          encrypt(config, input.phone, `phone:${ticketId}`), phoneHash, input.consent,
          detail, ticketStatus, presence, shop.template, tVersion,
          digest(config, 'ticket', publicToken), accessExpiresAt,
          pickup && digest(config, 'pickup', ticketId + pickup), pickup && encrypt(config, pickup, `pickup:${ticketId}`),
          { [ticketStatus]: now.toISOString() }, now, chosenSlot ? null : now, input.source,
        ],
      );

      await tx.query(
        `INSERT INTO ticket_services (shop_id,ticket_id,service_id,position,duration_minutes)
         VALUES ($1,$2,$3,0,$4) ON CONFLICT (shop_id,ticket_id,service_id) DO NOTHING`,
        [shop.id, ticketId, service.id, offer.duration_minutes ? Math.min(480, Math.max(1, offer.duration_minutes)) : service.minutes],
      );

      if (chosenSlot) {
        await tx.query(
          'INSERT INTO reservations VALUES ($1,$2,$3,$4,$5)',
          [ticketId, shop.id, resourceId, chosenSlot.starts_at, chosenSlot.ends_at],
        );
      }

      if (input.requestId) {
        await tx.query(
          `INSERT INTO ticket_requests VALUES ($1,$2,$3,$4,$5,now()+interval '24 hours')
           ON CONFLICT (shop_id,request_id) DO UPDATE SET ticket_id=EXCLUDED.ticket_id,actor_id=EXCLUDED.actor_id,
           token_cipher=EXCLUDED.token_cipher,expires_at=EXCLUDED.expires_at WHERE ticket_requests.expires_at<=now()`,
          [shop.id, input.requestId, ticketId, null, encrypt(config, publicToken, `request:${shop.id}:${input.requestId}`)],
        );
      }

      await tx.query(
        `INSERT INTO vitrine_orders (
          id,shop_id,offer_id,ticket_id,customer_name,phone_cipher,phone_hash,timing_choice,note,status,ticket_mode,
          snapshot_title,snapshot_kind,snapshot_category,snapshot_description,snapshot_conditions,
          snapshot_price_type,snapshot_price_mad,snapshot_duration_minutes,snapshot_delay_text,snapshot_action,
          request_id,created_at,updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'demande',$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$22)`,
        [
          orderId, shop.id, offer.id, ticketId, input.name,
          encrypt(config, input.phone, `order-phone:${orderId}`), phoneHash,
          input.timing_choice, input.note, ticketMode,
          offer.title, offer.kind, offer.category, offer.description, offer.conditions,
          offer.price_type, offer.price_mad, offer.duration_minutes, offer.delay_text, offer.action,
          input.requestId ?? null, now,
        ],
      );

      await appendTicketEvent(tx, {
        shopId: shop.id,
        ticketId,
        version: 1,
        eventType: 'ticket.created',
        toStatus: ticketStatus,
        toPresence: presence,
        actorId: null,
        meta: { mode: ticketMode, origin: input.source, source: 'vitrine', order_id: orderId, offer_id: offer.id },
      });
      await enqueueOutbox(tx, {
        shopId: shop.id,
        ticketId,
        eventType: 'ticket.created',
        idempotencyKey: `ticket:${ticketId}:v1:created`,
        payload: { mode: ticketMode, status: ticketStatus, source: 'vitrine', order_id: orderId, offer_id: offer.id },
      });
      await log(tx, shop.id, null, ticketId, `vitrine · commande reçue · ${offer.title}`, {
        order_id: orderId,
        offer_id: offer.id,
        price_type: offer.price_type,
        price_mad: offer.price_mad,
        timing_choice: input.timing_choice,
      });
      await touch(tx, shop.id);
      if (ticketMode === 'nouba') await approaching(tx, config, shop, resourceId);

      return { orderId, id: ticketId, token: publicToken };
    });

    res.status(201).json(outcome);
  }));

  router.post('/public/:shop/offers/:id/view', route(async (req, res) => {
    const offerId = uuid.parse(req.params.id);
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, slug.parse(req.params.shop));
      // Une vue par adresse, par offre et par jour.
      const seen = await one<{ hits: number }>(tx, 'SELECT hits FROM rate_windows WHERE key=$1 AND resets_at>now()', [`offer-view:${offerId}:${req.ip}`]);
      if (seen) return;
      await limit(tx, `offer-view:${offerId}:${req.ip}`, 1, 86400);
      await tx.query('UPDATE offers SET views=views+1 WHERE shop_id=$1 AND id=$2 AND active AND hidden_at IS NULL', [shop.id, offerId]);
    });
    res.status(204).end();
  }));

  router.post('/public/:shop/offers/:id/report', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.shop);
    const offerId = uuid.parse(req.params.id);
    const input = z.object({ reason: text(300) }).parse(req.body);
    await limit(db, `offer-report:${req.ip}`, 3, 3600);
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, shopSlug);
      if (!await one(tx, 'SELECT id FROM offers WHERE shop_id=$1 AND id=$2 AND active AND hidden_at IS NULL', [shop.id, offerId]))
        throw new HttpError(404, 'Offre introuvable ou indisponible.');
      await tx.query('INSERT INTO offer_reports (id,shop_id,offer_id,reason) VALUES ($1,$2,$3,$4)', [randomUUID(), shop.id, offerId, input.reason]);
    });
    res.status(201).json({ ok: true });
  }));

  router.post('/public/:shop/t/:token/proposal', route(async (req, res) => {
    const value = tokenInput.parse(req.params.token);
    const input = z.object({ accept: z.boolean() }).parse(req.body);
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, slug.parse(req.params.shop), true);
      const ticket = await findPublic(tx, config, shop, value);
      const order = await one<{ id: string; proposed_slot: Date | null }>(tx,
        `SELECT id, proposed_slot FROM vitrine_orders WHERE shop_id=$1 AND ticket_id=$2 AND status IN ('demande','confirmee')`, [shop.id, ticket.id]);
      if (!order?.proposed_slot) throw new HttpError(409, 'Aucun créneau à confirmer.');
      if (input.accept) await reschedule(tx, config, shop, ticket, order.proposed_slot.toISOString(), null);
      await tx.query(`UPDATE vitrine_orders SET proposed_slot=NULL, updated_at=now(),
         status=CASE WHEN $3 THEN 'confirmee' ELSE status END WHERE shop_id=$1 AND id=$2`, [shop.id, order.id, input.accept]);
      await log(tx, shop.id, null, ticket.id, input.accept ? 'vitrine · nouveau créneau accepté' : 'vitrine · nouveau créneau refusé', { order_id: order.id });
      await touch(tx, shop.id);
    });
    res.json({ ok: true });
  }));

  async function proposableOrder(tx: Connection, shop: Shop, member: Member, orderId: string) {
    assertOfferManager(member);
    const order = await one<{ id: string; ticket_id: string }>(tx,
      `SELECT id, ticket_id FROM vitrine_orders WHERE shop_id=$1 AND id=$2 AND status IN ('demande','confirmee') AND ticket_mode='nouba'`,
      [shop.id, orderId]);
    if (!order) throw new HttpError(404, 'Aucune commande à replanifier.');
    return order;
  }

  router.get('/pro/:shop/orders/:id/slots', route((req, res) => db.transaction(async tx => {
    const { shop, member } = await access(tx, config, req, slug.parse(req.params.shop));
    const order = await proposableOrder(tx, shop, member, uuid.parse(req.params.id));
    const now = new Date();
    const data = await waitData(tx, shop, now);
    const ticket = (await one<Ticket>(tx, 'SELECT * FROM tickets WHERE shop_id=$1 AND id=$2', [shop.id, order.ticket_id]))!;
    res.json({ slots: await slots(tx, shop, data.resources, now, [ticket.service_id]) });
  })));

  router.post('/pro/:shop/orders/:id/propose', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.shop);
    const orderId = uuid.parse(req.params.id);
    const input = z.object({ slot: z.iso.datetime({ offset: true }) }).parse(req.body);
    await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, shopSlug, { lock: true, write: true });
      const order = await proposableOrder(tx, shop, member, orderId);
      const now = new Date();
      const data = await waitData(tx, shop, now);
      const ticket = (await one<Ticket>(tx, 'SELECT * FROM tickets WHERE shop_id=$1 AND id=$2', [shop.id, order.ticket_id]))!;
      const slot = (await slots(tx, shop, data.resources, now, [ticket.service_id]))
        .find(item => item.starts_at.getTime() === new Date(input.slot).getTime());
      if (!slot) throw new HttpError(409, 'Ce créneau est complet ou indisponible.');
      await tx.query('UPDATE vitrine_orders SET proposed_slot=$3, updated_at=now() WHERE shop_id=$1 AND id=$2', [shop.id, order.id, slot.starts_at]);
      await enqueueOutbox(tx, { shopId: shop.id, ticketId: order.ticket_id, eventType: 'ticket.slot_proposed',
        idempotencyKey: `order:${order.id}:proposed:${slot.starts_at.toISOString()}` });
      await log(tx, shop.id, user.id, order.ticket_id, 'vitrine · autre créneau proposé', { order_id: order.id, starts_at: slot.starts_at });
      await touch(tx, shop.id);
    });
    res.json({ ok: true });
  }));

  router.get('/pro/:shop/offers/:id/history', route((req, res) => db.transaction(async tx => {
    const { shop, member } = await access(tx, config, req, slug.parse(req.params.shop));
    assertOfferManager(member);
    const { rows } = await tx.query<{ created_at: Date; meta: { price_from: unknown; price_to: unknown } }>(
      `SELECT created_at, meta FROM actions WHERE shop_id=$1 AND meta->>'offer_id'=$2 AND meta->'price_to' IS NOT NULL ORDER BY id DESC LIMIT 50`,
      [shop.id, uuid.parse(req.params.id)]);
    res.json({ changes: rows.map(row => ({ at: row.created_at, from: row.meta.price_from, to: row.meta.price_to })) });
  })));

  // ---- Pro Offers endpoints ----
  router.get('/pro/:shop/offers', route((req, res) => db.transaction(async db => {
    const { shop, member } = await access(db, config, req, slug.parse(req.params.shop));
    const canManage = ['owner', 'manager', 'secretary'].includes(member.role);
    const { rows } = await db.query<VitrineOffer>(
      `SELECT * FROM offers
       WHERE shop_id=$1
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
      [shop.id],
    );
    const { rows: counts } = await db.query<{ offer_id: string; orders: number; confirmed: number; clicks: number }>(
      `SELECT o.offer_id, count(*)::int AS orders, count(*) FILTER (WHERE o.status NOT IN ('demande','annulee'))::int AS confirmed,
              count(rv.clicked_at)::int AS clicks
       FROM vitrine_orders o LEFT JOIN review_requests rv ON rv.shop_id=o.shop_id AND rv.ticket_id=o.ticket_id
       WHERE o.shop_id=$1 GROUP BY o.offer_id`,
      [shop.id],
    );
    const byOffer = new Map(counts.map(row => [row.offer_id, row]));
    res.json({ canManage, offers: rows.map(row => ({
      ...serializeOffer(row),
      hidden_reason: (row as VitrineOffer & { hidden_at?: Date; hidden_reason?: string }).hidden_at ? (row as VitrineOffer & { hidden_reason?: string }).hidden_reason : null,
      stats: { views: (row as VitrineOffer & { views: number }).views, orders: byOffer.get(row.id)?.orders ?? 0,
        confirmed: byOffer.get(row.id)?.confirmed ?? 0, reviewClicks: byOffer.get(row.id)?.clicks ?? 0 },
    })) });
  })));

  router.post('/pro/:shop/offers', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.shop);
    const input = offerBodySchema.parse(req.body);
    const created = await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, shopSlug, { lock: true, write: true });
      assertOfferManager(member);
      const count = await one<{ count: number }>(tx, 'SELECT count(*)::int AS count FROM offers WHERE shop_id=$1', [shop.id]);
      if (count!.count >= 100) throw new HttpError(409, 'Limite de 100 offres atteinte pour ce commerce.');
      const linkedService = await resolveServiceForOffer(tx, shop.id, input.service_id);
      const maxOrder = await one<{ max: number }>(tx, 'SELECT coalesce(max(sort_order), -1)::int AS max FROM offers WHERE shop_id=$1', [shop.id]);
      const id = randomUUID();
      const ticketMode = resolveOfferTicketMode(input.action, shop.mode, shop.nouba_enabled, shop.wajed_enabled);
      const priceMad = input.price_type === 'sur_devis' ? null : (input.price_mad ?? null);
      const row = (await one<VitrineOffer>(
        tx,
        `INSERT INTO offers (
          id,shop_id,title,kind,category,description,conditions,price_type,price_mad,
          duration_minutes,delay_text,photo,action,active,sort_order,ticket_mode,service_id,waitlist
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        RETURNING *`,
        [
          id, shop.id, input.title, input.kind, input.category, input.description, input.conditions,
          input.price_type, priceMad, input.duration_minutes ?? null, input.delay_text,
          input.photo ?? null, input.action, input.active ?? true, maxOrder!.max + 1,
          ticketMode, linkedService?.id ?? null, input.waitlist,
        ],
      ))!;
      await log(tx, shop.id, user.id, null, `offre créée · ${row.title}`, { offer_id: row.id, kind: row.kind, active: row.active });
      await touch(tx, shop.id);
      return serializeOffer(row);
    });
    res.status(201).json(created);
  }));

  router.post('/pro/:shop/offers/reorder', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.shop);
    const input = reorderSchema.parse(req.body);
    await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, shopSlug, { lock: true, write: true });
      assertOfferManager(member);
      const { rows: existing } = await tx.query<{ id: string }>('SELECT id FROM offers WHERE shop_id=$1 ORDER BY sort_order, created_at', [shop.id]);
      const validIds = new Set(existing.map(item => item.id));
      const uniqueInput = Array.from(new Set(input.ids)).filter(id => validIds.has(id));
      const remaining = existing.map(item => item.id).filter(id => !uniqueInput.includes(id));
      const ordered = [...uniqueInput, ...remaining];
      for (const [index, id] of ordered.entries()) {
        await tx.query('UPDATE offers SET sort_order=$3, updated_at=now() WHERE shop_id=$1 AND id=$2', [shop.id, id, index]);
      }
      await log(tx, shop.id, user.id, null, 'offres réordonnées', { count: ordered.length });
      await touch(tx, shop.id);
    });
    res.status(204).end();
  }));

  router.post('/pro/:shop/offers/:id', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.shop);
    const offerId = uuid.parse(req.params.id);
    const patch = offerPatchSchema.parse(req.body);
    const updated = await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, shopSlug, { lock: true, write: true });
      assertOfferManager(member);
      const current = await one<VitrineOffer>(tx, 'SELECT * FROM offers WHERE shop_id=$1 AND id=$2', [shop.id, offerId]);
      if (!current) throw new HttpError(404, 'Offre introuvable.');

      const nextPriceType = patch.price_type ?? current.price_type;
      const nextPriceMad = nextPriceType === 'sur_devis'
        ? null
        : patch.price_mad !== undefined
          ? patch.price_mad
          : current.price_mad;
      if (nextPriceType === 'sur_devis' && patch.price_mad !== undefined && patch.price_mad !== null) {
        throw new HttpError(400, 'Le prix doit rester vide pour une offre sur devis.');
      }
      if (nextPriceType !== 'sur_devis' && (nextPriceMad === null || nextPriceMad === undefined)) {
        throw new HttpError(400, 'Renseignez un prix en MAD.');
      }

      const linkedService = patch.service_id === undefined
        ? current.service_id
        : (await resolveServiceForOffer(tx, shop.id, patch.service_id))?.id ?? null;
      const nextAction = patch.action ?? current.action;
      const nextTicketMode = resolveOfferTicketMode(nextAction, shop.mode, shop.nouba_enabled, shop.wajed_enabled);
      const nextActive = patch.active ?? current.active;

      const row = (await one<VitrineOffer>(
        tx,
        `UPDATE offers SET
          title=$3,
          kind=$4,
          category=$5,
          description=$6,
          conditions=$7,
          price_type=$8,
          price_mad=$9,
          duration_minutes=$10,
          delay_text=$11,
          photo=$12,
          action=$13,
          active=$14,
          ticket_mode=$15,
          service_id=$16,
          waitlist=$17,
          updated_at=now()
         WHERE shop_id=$1 AND id=$2
         RETURNING *`,
        [
          shop.id, offerId,
          patch.title ?? current.title,
          patch.kind ?? current.kind,
          patch.category ?? current.category,
          patch.description ?? current.description,
          patch.conditions ?? current.conditions,
          nextPriceType,
          nextPriceMad,
          patch.duration_minutes !== undefined ? patch.duration_minutes : current.duration_minutes,
          patch.delay_text ?? current.delay_text,
          patch.photo !== undefined ? patch.photo : current.photo,
          nextAction,
          nextActive,
          nextTicketMode,
          linkedService,
          patch.waitlist ?? current.waitlist,
        ],
      ))!;

      if (row.price_type !== current.price_type || row.price_mad !== current.price_mad) {
        await log(tx, shop.id, user.id, null, `prix modifié · ${row.title}`, {
          offer_id: row.id,
          price_from: { price_type: current.price_type, price_mad: current.price_mad },
          price_to: { price_type: row.price_type, price_mad: row.price_mad },
        });
      }
      const changedFields = Object.keys(patch).filter(key => key !== 'active');
      if (changedFields.length > 0) {
        await log(tx, shop.id, user.id, null, `offre modifiée · ${row.title}`, { offer_id: row.id, fields: changedFields });
      }
      if (patch.active !== undefined && patch.active !== current.active) {
        await log(
          tx, shop.id, user.id, null,
          row.active ? `offre activée · ${row.title}` : `offre masquée · ${row.title}`,
          { offer_id: row.id, active: row.active },
        );
      } else if (changedFields.length === 0) {
        await log(tx, shop.id, user.id, null, `offre modifiée · ${row.title}`, { offer_id: row.id, active: row.active });
      }
      await touch(tx, shop.id);
      return serializeOffer(row);
    });
    res.json(updated);
  }));

  router.post('/pro/:shop/offers/:id/duplicate', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.shop);
    const offerId = uuid.parse(req.params.id);
    const copy = await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, shopSlug, { lock: true, write: true });
      assertOfferManager(member);
      const source = await one<VitrineOffer>(tx, 'SELECT * FROM offers WHERE shop_id=$1 AND id=$2', [shop.id, offerId]);
      if (!source) throw new HttpError(404, 'Offre introuvable.');
      const count = await one<{ count: number }>(tx, 'SELECT count(*)::int AS count FROM offers WHERE shop_id=$1', [shop.id]);
      if (count!.count >= 100) throw new HttpError(409, 'Limite de 100 offres atteinte pour ce commerce.');
      const maxOrder = await one<{ max: number }>(tx, 'SELECT coalesce(max(sort_order), -1)::int AS max FROM offers WHERE shop_id=$1', [shop.id]);
      const id = randomUUID();
      const title = `${source.title} (copie)`.slice(0, 80);
      const row = (await one<VitrineOffer>(
        tx,
        `INSERT INTO offers (
          id,shop_id,title,kind,category,description,conditions,price_type,price_mad,
          duration_minutes,delay_text,photo,action,active,sort_order,ticket_mode,service_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,false,$14,$15,$16)
        RETURNING *`,
        [
          id, shop.id, title, source.kind, source.category, source.description, source.conditions,
          source.price_type, source.price_mad, source.duration_minutes, source.delay_text, source.photo,
          source.action, maxOrder!.max + 1, source.ticket_mode, source.service_id,
        ],
      ))!;
      await log(tx, shop.id, user.id, null, `offre créée · ${row.title} (duplication)`, { offer_id: row.id, source_offer_id: source.id });
      await touch(tx, shop.id);
      return serializeOffer(row);
    });
    res.status(201).json(copy);
  }));

  // ---- Pro Orders endpoints ----
  router.get('/pro/:shop/orders', route((req, res) => db.transaction(async db => {
    const { shop, member } = await access(db, config, req, slug.parse(req.params.shop));
    const allowed = rights(member);
    const scope = resourceScope(member);
    const canAccessReviews = member.role !== 'employee' || Boolean(scope);
    const { rows } = await db.query<OrderRow>(
      `SELECT o.id, o.shop_id, o.offer_id, o.ticket_id, t.resource_id, r.name AS resource_name, t.service_id,
              o.customer_name, o.phone_cipher, o.timing_choice, res.starts_at AS slot_start, o.note,
              o.status, o.refusal_reason, o.ticket_mode, t.status AS ticket_status, o.proposed_slot,
              o.snapshot_title, o.snapshot_kind, o.snapshot_category, o.snapshot_description, o.snapshot_conditions,
              o.snapshot_price_type, o.snapshot_price_mad, o.snapshot_duration_minutes, o.snapshot_delay_text, o.snapshot_action,
              rv.created_at AS review_created_at, rv.channel AS review_channel, rv.copied_at AS review_copied_at,
              o.created_at, o.updated_at
       FROM vitrine_orders o
       JOIN tickets t ON t.shop_id=o.shop_id AND t.id=o.ticket_id
       JOIN resources r ON r.shop_id=t.shop_id AND r.id=t.resource_id
       LEFT JOIN reservations res ON res.shop_id=t.shop_id AND res.ticket_id=t.id
       LEFT JOIN review_requests rv ON rv.shop_id=t.shop_id AND rv.ticket_id=t.id
       WHERE o.shop_id=$1 AND ($2::uuid IS NULL OR t.resource_id=$2)
       ORDER BY
         CASE o.status
           WHEN 'demande' THEN 0
           WHEN 'confirmee' THEN 1
           WHEN 'en_cours' THEN 2
           WHEN 'prete' THEN 3
           ELSE 4
         END,
         o.created_at DESC
       LIMIT 300`,
      [shop.id, scope],
    );
    const orders = rows.map(row => {
      const decrypted = row.phone_cipher ? decrypt(config, row.phone_cipher, `order-phone:${row.id}`) : null;
      return {
        id: row.id,
        offer_id: row.offer_id,
        ticket_id: row.ticket_id,
        resource_id: row.resource_id,
        resource_name: row.resource_name,
        service_id: row.service_id,
        customer_name: row.customer_name,
        phone: allowed.numbers && decrypted ? decrypted : undefined,
        phone_masked: decrypted ? maskPhoneNumber(decrypted) : null,
        reachable: Boolean(decrypted),
        timing_choice: row.timing_choice,
        slot_start: row.slot_start,
        note: row.note,
        status: row.status,
        refusal_reason: row.refusal_reason,
        proposed_slot: (row as OrderRow & { proposed_slot: Date | null }).proposed_slot,
        ticket_mode: row.ticket_mode,
        ticket_status: row.ticket_status,
        snapshot_title: row.snapshot_title,
        snapshot_kind: row.snapshot_kind,
        snapshot_category: row.snapshot_category,
        snapshot_description: row.snapshot_description,
        snapshot_conditions: row.snapshot_conditions,
        snapshot_price_type: row.snapshot_price_type,
        snapshot_price_mad: row.snapshot_price_mad,
        snapshot_duration_minutes: row.snapshot_duration_minutes,
        snapshot_delay_text: row.snapshot_delay_text,
        snapshot_action: row.snapshot_action,
        review: canAccessReviews && row.review_created_at
          ? { createdAt: row.review_created_at, channel: row.review_channel, copiedAt: row.review_copied_at }
          : undefined,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    });
    res.json({
      orders,
      pendingCount: orders.filter(order => order.status === 'demande').length,
      canManage: ['owner', 'manager', 'secretary'].includes(member.role),
    });
  })));

  router.post('/pro/:shop/orders/:id/status', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.shop);
    const orderId = uuid.parse(req.params.id);
    const input = orderStatusSchema.parse(req.body);
    const result = await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, shopSlug, { lock: true, write: true });
      const scope = resourceScope(member);
      const order = await one<{
        id: string;
        ticket_id: string;
        status: OrderStatus;
        snapshot_title: string;
        snapshot_kind: OfferKind;
      }>(
        tx,
        `SELECT o.id, o.ticket_id, o.status, o.snapshot_title, o.snapshot_kind
         FROM vitrine_orders o
         JOIN tickets t ON t.shop_id=o.shop_id AND t.id=o.ticket_id
         WHERE o.shop_id=$1 AND o.id=$2 AND ($3::uuid IS NULL OR t.resource_id=$3)`,
        [shop.id, orderId, scope],
      );
      if (!order) throw new HttpError(404, 'Commande introuvable.');
      if (order.status === input.status) return { id: order.id, status: order.status };
      if (!canTransitionOrder(order.status, input.status)) {
        throw new HttpError(409, 'Transition non autorisée pour cette commande.');
      }

      const reason = input.reason?.trim() ?? '';
      if (input.status === 'annulee' && order.status === 'demande' && reason.length < 3) {
        throw new HttpError(400, 'Indiquez un motif de refus (3 caractères minimum).');
      }

      const ticket = await one<Ticket>(tx, 'SELECT * FROM tickets WHERE shop_id=$1 AND id=$2', [shop.id, order.ticket_id]);
      if (!ticket) throw new HttpError(404, 'Ticket lié introuvable.');

      if (input.status === 'confirmee') {
        if (ticket.mode === 'nouba' && ticket.status === 'route') {
          await transition(tx, config, shop, ticket, 'present', user.id);
        } else if (ticket.mode === 'wajed' && ticket.status === 'deposited') {
          await transition(tx, config, shop, ticket, 'waiting', user.id);
        }
      } else if (input.status === 'en_cours') {
        if (!TERMINAL_STATUSES.includes(ticket.status) && ticket.status !== 'active') {
          await assertResourceFree(tx, shop.id, ticket);
          const step = ticket.mode === 'nouba' && ticket.status === 'reserved'
            ? await transition(tx, config, shop, ticket, 'present', user.id)
            : ticket;
          await transition(tx, config, shop, step, 'active', user.id);
        }
      } else if (input.status === 'prete') {
        if (ticket.mode === 'wajed' && ['deposited', 'waiting'].includes(ticket.status)) {
          await assertResourceFree(tx, shop.id, ticket);
          const activeTicket = await transition(tx, config, shop, ticket, 'active', user.id);
          await transition(tx, config, shop, activeTicket, 'ready', user.id);
        } else if (ticket.mode === 'wajed' && ['active', 'soon'].includes(ticket.status)) {
          await transition(tx, config, shop, ticket, 'ready', user.id);
        }
      } else if (input.status === 'terminee') {
        await completeTicketForOrder(tx, config, shop, ticket, user.id);
      } else if (input.status === 'annulee') {
        await cancelTicketForOrder(tx, config, shop, ticket, user.id, reason || 'Commande annulée');
      }

      const refusalReason = input.status === 'annulee' ? (reason || null) : null;
      await tx.query(
        `UPDATE vitrine_orders SET status=$3, refusal_reason=coalesce($4, refusal_reason), updated_at=now()
         WHERE shop_id=$1 AND id=$2`,
        [shop.id, order.id, input.status, refusalReason],
      );

      const auditAction = input.status === 'confirmee'
        ? `vitrine · commande confirmée · ${order.snapshot_title}`
        : input.status === 'annulee'
          ? (order.status === 'demande'
            ? `vitrine · commande refusée · ${reason}`
            : `vitrine · commande annulée · ${order.snapshot_title}`)
          : `vitrine · commande ${orderStatusLabel(input.status, order.snapshot_kind).toLowerCase()} · ${order.snapshot_title}`;

      await log(tx, shop.id, user.id, ticket.id, auditAction, {
        order_id: order.id,
        from: order.status,
        to: input.status,
        ...(refusalReason ? { reason: refusalReason } : {}),
      });
      await touch(tx, shop.id);
      return { id: order.id, status: input.status };
    });

    res.json(result);
  }));

  return router;
}
