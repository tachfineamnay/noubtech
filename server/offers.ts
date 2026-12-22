import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { reservation, slots } from './bookings';
import { access, log, shopBySlug, touch } from './commerce';
import type { Config } from './config';
import { one, type Connection, type Database } from './db';
import { HttpError, limit, phone, route } from './http';
import { managesOffers, slug, text, uuid, type Resource, type Shop, type Ticket } from './model';
import { setNotificationPreferences } from './notifications';
import { providerStatus } from './providers';
import { addTicket, appendTicketEvent, enqueueOutbox, findTicket, origins, ticketInput, ticketOrders, ticketPhoneHash, transition, withoutCustody } from './tickets';
import { offerActions, offerKinds, offerMode, priceTypes, type Offer, type OfferAction, type OfferKind, type PriceType } from '../shared/offers';

const MAX_OFFERS = 100;
const PROPOSAL_WINDOW_MS = 30 * 86400_000;
const keys = <T extends string>(record: Record<T, string>) => Object.keys(record) as [T, ...T[]];
const optionalText = (max: number) => z.string().trim().max(max).default('');

const offerFields = z.object({
  title: text(80),
  kind: z.enum(keys<OfferKind>(offerKinds)),
  category: optionalText(40),
  description: optionalText(600),
  conditions: optionalText(600),
  price_type: z.enum(keys<PriceType>(priceTypes)),
  price_mad: z.number().min(0).max(1_000_000).multipleOf(0.01).nullable().default(null),
  duration_minutes: z.number().int().min(1).max(480).nullable().default(null),
  lead_time: optionalText(80),
  action: z.enum(keys<OfferAction>(offerActions)),
  active: z.boolean().default(true),
  service_id: uuid.optional(),
  // Absent : photo conservée. null : photo retirée.
  photo: z.string().max(450000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/).nullable().optional(),
}).refine(value => value.price_type === 'sur_devis' || value.price_mad !== null, { path: ['price_mad'] })
  .transform(value => value.price_type === 'sur_devis' ? { ...value, price_mad: null } : value);

const offerCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), id: uuid.optional(), offer: offerFields }),
  z.object({ action: z.literal('visibility'), id: uuid, active: z.boolean() }),
  z.object({ action: z.literal('duplicate'), id: uuid }),
  z.object({ action: z.literal('reorder'), ids: z.array(uuid).min(1).max(MAX_OFFERS) }),
]);
const expectedVersion = z.number().int().min(1);
const orderCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm'), id: uuid, expectedVersion }),
  z.object({ action: z.literal('refuse'), id: uuid, expectedVersion, reason: z.string().trim().min(3).max(200) }),
  z.object({ action: z.literal('propose'), id: uuid, expectedVersion, at: z.iso.datetime({ offset: true }), resourceId: uuid.optional() }),
]);
const orderInput = z.object({
  offerId: uuid,
  offerVersion: z.number().int().min(1),
  name: text(60),
  phone: text(40),
  consent: z.boolean().default(false),
  note: optionalText(200),
  slot: z.iso.datetime({ offset: true }).optional(),
  resourceId: uuid.optional(),
  origin: z.enum(origins).exclude(['counter']).default('onsite_qr'),
  requestId: uuid.optional(),
});

const offerColumns = `id,service_id,title,kind,category,description,conditions,price_type,price_mad::float8 AS price_mad,duration_minutes,
  lead_time,action,active,version,photo IS NOT NULL AS has_photo`;

export async function listOffers(db: Connection, shop: Shop, publicOnly = false) {
  const { rows } = await db.query<Offer>(
    `SELECT ${offerColumns} FROM offers WHERE shop_id=$1 AND (active OR NOT $2) ORDER BY position,created_at,id`, [shop.id, publicOnly]);
  return publicOnly ? rows.filter(offer => offerMode(shop, offer.action)) : rows;
}
async function findOffer(tx: Connection, shop: Shop, id: string) {
  const offer = await one<Offer>(tx, `SELECT ${offerColumns} FROM offers WHERE shop_id=$1 AND id=$2`, [shop.id, id]);
  if (!offer) throw new HttpError(404, 'Offre introuvable.');
  return offer;
}
/** Vrai seulement si un message peut réellement partir : sinon l’interface annonce une simulation. */
export function messagingReal(config: Config, shop: Shop) {
  const status = providerStatus(config);
  return !shop.demo && (status.whatsapp === 'configured' || status.sms === 'configured');
}
export async function orderMessages(db: Connection, shopId: string, ticketIds: string[]) {
  const { rows } = ticketIds.length ? await db.query<{ ticket_id: string; state: string; channel: string; simulated: boolean }>(
    `SELECT DISTINCT ON (ticket_id) ticket_id,state,target_channel AS channel,simulated FROM notification_intents
     WHERE shop_id=$1 AND ticket_id=ANY($2::uuid[]) AND event_type LIKE 'order.%' ORDER BY ticket_id,created_at DESC`,
    [shopId, ticketIds]) : { rows: [] };
  return new Map(rows.map(({ ticket_id, ...message }) => [ticket_id, message]));
}

async function saveOffer(tx: Connection, shop: Shop, actor: string, id: string | undefined, input: z.output<typeof offerFields>) {
  const { photo, service_id, ...fields } = input;
  const previous = id ? await findOffer(tx, shop, id) : undefined;
  if (fields.active && !offerMode(shop, fields.action))
    throw new HttpError(409, `Activez le module ${fields.action === 'deposer' ? 'Wajed' : 'Nouba'} dans Réglages pour proposer « ${offerActions[fields.action]} ».`);
  // Sans choix explicite, la prestation du même nom, sinon la première, porte les compétences des postes.
  const service = await one<{ id: string }>(tx, `SELECT id FROM services WHERE shop_id=$1 AND ($2::uuid IS NULL OR id=$2)
    ORDER BY lower(name)=lower($3) DESC,name,id LIMIT 1`, [shop.id, service_id ?? previous?.service_id ?? null, fields.title]);
  if (!service) throw new HttpError(404, 'Prestation introuvable.');
  const values = { ...fields, service_id: service.id, ...(photo === undefined ? {} : { photo }) };
  const names = Object.keys(values);
  const args = Object.values(values);
  if (previous) {
    await tx.query(`UPDATE offers SET ${names.map((name, i) => `${name}=$${i + 3}`).join(',')},version=version+1,updated_at=now()
      WHERE shop_id=$1 AND id=$2`, [shop.id, id, ...args]);
    const changes = Object.fromEntries(Object.entries(values)
      .filter(([name, value]) => name !== 'photo' && previous[name as keyof Offer] !== value)
      .map(([name, value]) => [name, { from: previous[name as keyof Offer], to: value }]));
    await log(tx, shop.id, actor, null, `offre modifiée · ${fields.title}`, { offer_id: id, changes, photo_changed: photo !== undefined });
    return id;
  }
  await checkQuota(tx, shop);
  const created = randomUUID();
  await tx.query(`INSERT INTO offers (shop_id,id,position,${names.join(',')})
    VALUES ($1,$2,(SELECT coalesce(max(position),0)+1 FROM offers WHERE shop_id=$1),${names.map((_, i) => '$' + (i + 3)).join(',')})`,
    [shop.id, created, ...args]);
  await log(tx, shop.id, actor, null, `offre créée · ${fields.title}`, { offer_id: created, price_type: fields.price_type, price_mad: fields.price_mad });
  return created;
}
async function checkQuota(tx: Connection, shop: Shop) {
  const row = await one<{ count: number }>(tx, 'SELECT count(*)::int AS count FROM offers WHERE shop_id=$1', [shop.id]);
  if (row!.count >= MAX_OFFERS) throw new HttpError(409, `Le commerce contient déjà ${MAX_OFFERS} offres.`);
}

async function orderEvent(tx: Connection, shop: Shop, ticket: Ticket, actor: string | null, event: 'created' | 'confirmed' | 'refused' | 'proposed',
  action: string, message?: string, meta: Record<string, unknown> = {}) {
  const eventType = 'order.' + event;
  await appendTicketEvent(tx, {
    shopId: shop.id, ticketId: ticket.id, version: ticket.version, eventType,
    fromStatus: ticket.status, toStatus: ticket.status, fromPresence: ticket.presence, toPresence: ticket.presence, actorId: actor, meta,
  });
  if (message) await enqueueOutbox(tx, {
    shopId: shop.id, ticketId: ticket.id, eventType, idempotencyKey: `ticket:${ticket.id}:v${ticket.version}:${eventType}`, payload: { message },
  });
  await log(tx, shop.id, actor, ticket.id, action, { version: ticket.version, ...meta });
  await touch(tx, shop.id);
}

async function createOrder(tx: Connection, config: Config, shop: Shop, input: z.infer<typeof orderInput>) {
  const offer = await findOffer(tx, shop, input.offerId);
  if (!offer.active) throw new HttpError(404, 'Offre introuvable.');
  if (offer.version !== input.offerVersion)
    throw new HttpError(409, 'Cette offre vient d’être modifiée. Vérifiez le prix et les conditions, puis renvoyez votre demande.');
  const mode = offerMode(shop, offer.action);
  if (!mode) throw new HttpError(409, 'Cette offre n’est pas disponible pour le moment.');
  const receipt = await addTicket(tx, config, shop, ticketInput.parse({
    name: input.name, phone: input.phone, consent: input.consent, serviceId: offer.service_id, mode,
    slot: input.slot, resourceId: input.resourceId, origin: input.origin, requestId: input.requestId,
  }), null, null, { minutes: offer.duration_minutes });
  const created = await one(tx, `INSERT INTO orders
      (shop_id,ticket_id,offer_id,title,kind,action,price_type,price_mad,conditions,duration_minutes,lead_time,note)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING RETURNING ticket_id`,
    [shop.id, receipt.id, offer.id, offer.title, offer.kind, offer.action, offer.price_type, offer.price_mad, offer.conditions,
      offer.duration_minutes, offer.lead_time, input.note]);
  if (created) { // Un renvoi réseau du même requestId retrouve la commande déjà créée.
    if (input.consent) await setNotificationPreferences(tx, config, { shopId: shop.id, ticketId: receipt.id, whatsappEnabled: true, smsEnabled: true });
    await orderEvent(tx, shop, await findTicket(tx, shop, receipt.id), null, 'created', `commande reçue · ${offer.title}`, undefined, { offer_id: offer.id });
  }
  return receipt;
}

const when = new Intl.DateTimeFormat('fr-MA', { timeZone: 'Africa/Casablanca', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

async function confirmOrder(tx: Connection, config: Config, shop: Shop, ticket: Ticket, actor: string | null, version: number, action: string) {
  if (ticket.status !== 'requested') throw new HttpError(409, 'Cette commande a déjà reçu une réponse.');
  const slot = await reservation(tx, shop, ticket.id);
  if (slot && new Date(slot.starts_at).getTime() <= Date.now()) throw new HttpError(409, 'Ce créneau est passé. Proposez-en un autre.');
  const updated = await transition(tx, config, shop, ticket, ticket.mode === 'wajed' ? 'waiting' : slot ? 'reserved' : 'route', actor, { expectedVersion: version });
  await tx.query('UPDATE orders SET decided_at=now() WHERE shop_id=$1 AND ticket_id=$2', [shop.id, ticket.id]);
  await orderEvent(tx, shop, updated, actor, 'confirmed', action, slot
    ? `Votre demande est confirmée pour ${when.format(new Date(slot.starts_at))}.`
    : 'Votre demande est confirmée. Suivez-la sur votre lien.');
}
export async function acceptProposal(tx: Connection, config: Config, shop: Shop, ticket: Ticket, version: number) {
  const order = (await ticketOrders(tx, shop.id, [ticket.id])).get(ticket.id);
  if (ticket.status !== 'requested' || !order?.proposed_at) throw new HttpError(409, 'Aucun créneau à accepter.');
  if (new Date(order.proposed_at).getTime() <= Date.now()) throw new HttpError(409, 'Ce créneau est passé. Contactez le commerce.');
  await confirmOrder(tx, config, shop, ticket, null, version, 'créneau accepté par le client');
}
async function decideOrder(tx: Connection, config: Config, shop: Shop, actor: string, input: z.infer<typeof orderCommand>) {
  const ticket = await findTicket(tx, shop, input.id);
  const order = (await ticketOrders(tx, shop.id, [ticket.id])).get(ticket.id);
  if (!order) throw new HttpError(404, 'Commande introuvable.');
  if (input.action === 'confirm') {
    if (order.proposed_at && ticket.status === 'requested') throw new HttpError(409, 'Le client doit d’abord répondre au créneau proposé.');
    return confirmOrder(tx, config, shop, ticket, actor, input.expectedVersion, 'commande confirmée');
  }
  if (input.action === 'refuse') {
    // Couvre aussi l’annulation motivée d’une commande confirmée mais pas commencée.
    if (ticket.mode === 'wajed' && !withoutCustody(ticket)) throw new HttpError(409, 'Cette commande est déjà commencée.');
    const refused = ticket.status === 'requested';
    const updated = await transition(tx, config, shop, ticket, 'cancelled', actor, { expectedVersion: input.expectedVersion });
    await tx.query('UPDATE orders SET decided_at=now(),refusal_reason=$3 WHERE shop_id=$1 AND ticket_id=$2', [shop.id, ticket.id, input.reason]);
    return orderEvent(tx, shop, updated, actor, 'refused', `commande ${refused ? 'refusée' : 'annulée'} · ${input.reason}`,
      `Votre demande ${refused ? 'n’a pas pu être acceptée' : 'a été annulée'}. Motif : ${input.reason}`, { reason: input.reason });
  }
  if (ticket.status !== 'requested') throw new HttpError(409, 'Cette commande a déjà reçu une réponse.');
  if (ticket.version !== input.expectedVersion) throw new HttpError(409, 'Ce ticket a été modifié entre-temps. Actualisez avant de continuer.');
  const at = new Date(input.at);
  if (at.getTime() <= Date.now() || at.getTime() > Date.now() + PROPOSAL_WINDOW_MS)
    throw new HttpError(400, 'Proposez une date à venir, dans les 30 prochains jours.');
  let resourceId = ticket.resource_id;
  if (ticket.mode === 'nouba') {
    resourceId = input.resourceId ?? resourceId;
    const { rows } = await tx.query<Resource>('SELECT id,name,available,skills FROM resources WHERE shop_id=$1 AND id=$2', [shop.id, resourceId]);
    const slot = (await slots(tx, shop, rows, new Date(), ticket.service_id)).find(item => item.starts_at.getTime() === at.getTime());
    if (!slot) throw new HttpError(409, 'Ce créneau est complet ou indisponible.');
    // Le créneau proposé est retenu tant que le client n’a pas répondu.
    await tx.query(`INSERT INTO reservations (ticket_id,shop_id,resource_id,starts_at,ends_at) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (ticket_id) DO UPDATE SET resource_id=EXCLUDED.resource_id,starts_at=EXCLUDED.starts_at,ends_at=EXCLUDED.ends_at`,
      [ticket.id, shop.id, resourceId, slot.starts_at, slot.ends_at]);
  }
  await tx.query('UPDATE orders SET proposed_at=$3 WHERE shop_id=$1 AND ticket_id=$2', [shop.id, ticket.id, at]);
  const updated = await one<Ticket>(tx, 'UPDATE tickets SET resource_id=$3,version=version+1 WHERE shop_id=$1 AND id=$2 RETURNING *', [shop.id, ticket.id, resourceId]);
  await orderEvent(tx, shop, updated!, actor, 'proposed', `autre créneau proposé · ${when.format(at)}`,
    `Nouveau créneau proposé : ${when.format(at)}. Acceptez ou annulez sur votre lien de suivi.`, { proposed_at: at.toISOString() });
}

export function offerRoutes(db: Database, config: Config) {
  const router = Router();
  const manage = async (tx: Connection, req: Parameters<typeof access>[2], options = {}) => {
    const context = await access(tx, config, req, slug.parse(req.params.shop), options);
    if (!managesOffers(context.member)) throw new HttpError(403, 'Offres et commandes réservées au patron et à la secrétaire.');
    return context;
  };
  const photo = async (shop: Shop, id: string, publicOnly: boolean) => {
    const row = await one<{ photo: string | null }>(db, 'SELECT photo FROM offers WHERE shop_id=$1 AND id=$2 AND (active OR NOT $3)', [shop.id, id, publicOnly]);
    const match = /^data:(image\/\w+);base64,(.+)$/.exec(row?.photo ?? '');
    if (!match) throw new HttpError(404, 'Photo introuvable.');
    return { type: match[1], data: Buffer.from(match[2], 'base64') };
  };
  router.get('/public/:shop/offers/:id/photo', route(async (req, res) => {
    const image = await photo(await shopBySlug(db, slug.parse(req.params.shop)), uuid.parse(req.params.id), true);
    // L’URL porte ?v=<version de l’offre>.
    res.set('Cache-Control', 'public, max-age=86400').type(image.type).send(image.data);
  }));
  router.post('/public/:shop/orders', route(async (req, res) => {
    const name = slug.parse(req.params.shop);
    const input = orderInput.parse(req.body);
    const { id } = await shopBySlug(db, name);
    await limit(db, `order-ip:${req.ip}`, 20, 3600);
    await limit(db, `order-phone:${ticketPhoneHash(config, id, phone(input.phone))}`, 5, 86400);
    await limit(db, `order-shop:${id}`, 120, 3600);
    res.status(201).json(await db.transaction(async tx => createOrder(tx, config, await shopBySlug(tx, name, true), input)));
  }));
  router.get('/pro/:shop/offers', route(async (req, res) => {
    const { shop } = await manage(db, req);
    res.json((await listOffers(db, shop)).map(offer => ({ ...offer, available: Boolean(offerMode(shop, offer.action)) })));
  }));
  router.get('/pro/:shop/offers/:id/photo', route(async (req, res) => {
    const { shop } = await manage(db, req);
    const image = await photo(shop, uuid.parse(req.params.id), false);
    res.set('Cache-Control', 'private, max-age=86400').type(image.type).send(image.data);
  }));
  router.post('/pro/:shop/offers', route(async (req, res) => {
    const input = offerCommand.parse(req.body);
    const id = await db.transaction(async tx => {
      const { shop, user } = await manage(tx, req, { lock: true, write: true });
      let result: string | undefined;
      if (input.action === 'save') result = await saveOffer(tx, shop, user.id, input.id, input.offer);
      else if (input.action === 'reorder') {
        const current = (await listOffers(tx, shop)).map(offer => offer.id);
        if (new Set(input.ids).size !== current.length || input.ids.length !== current.length || !current.every(item => input.ids.includes(item)))
          throw new HttpError(409, 'La liste des offres a changé. Actualisez avant de réordonner.');
        await tx.query('UPDATE offers SET position=array_position($2::uuid[],id) WHERE shop_id=$1', [shop.id, input.ids]);
        await log(tx, shop.id, user.id, null, 'offres réordonnées');
      } else {
        const offer = await findOffer(tx, shop, input.id);
        if (input.action === 'visibility') {
          if (input.active && !offerMode(shop, offer.action)) throw new HttpError(409, 'Le module nécessaire à cette offre est désactivé dans Réglages.');
          await tx.query('UPDATE offers SET active=$3,updated_at=now() WHERE shop_id=$1 AND id=$2', [shop.id, offer.id, input.active]);
          await log(tx, shop.id, user.id, null, `offre ${input.active ? 'affichée' : 'masquée'} · ${offer.title}`, { offer_id: offer.id, active: input.active });
          result = offer.id;
        } else {
          await checkQuota(tx, shop);
          result = randomUUID();
          await tx.query(`INSERT INTO offers (id,shop_id,service_id,title,kind,category,description,conditions,price_type,price_mad,
              duration_minutes,lead_time,photo,action,active,position)
            SELECT $3,shop_id,service_id,left(title,72)||' (copie)',kind,category,description,conditions,price_type,price_mad,
              duration_minutes,lead_time,photo,action,false,(SELECT max(position)+1 FROM offers WHERE shop_id=$1)
            FROM offers WHERE shop_id=$1 AND id=$2`, [shop.id, offer.id, result]);
          await log(tx, shop.id, user.id, null, `offre créée · copie de ${offer.title}`, { offer_id: result, copied_from: offer.id });
        }
      }
      await touch(tx, shop.id);
      return result;
    });
    res.json({ id });
  }));
  router.post('/pro/:shop/orders', route(async (req, res) => {
    const input = orderCommand.parse(req.body);
    await db.transaction(async tx => {
      const { shop, user } = await manage(tx, req, { lock: true, write: true });
      await decideOrder(tx, config, shop, user.id, input);
    });
    res.status(204).end();
  }));
  return router;
}
