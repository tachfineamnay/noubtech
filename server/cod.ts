import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { digest, token } from './auth';
import { access, catalog, log, shopBySlug, touch } from './commerce';
import type { Config } from './config';
import { one, type Connection, type Database } from './db';
import { HttpError, limit, phone, route } from './http';
import { decrypt, encrypt, rights, slug, text, tokenInput, uuid, type Member, type Shop, type Ticket } from './model';
import { automaticReview, reviewEnabled } from './reviews';
import { appendTicketEvent, enqueueOutbox, findPublic, ticketPhoneHash } from './tickets';
import { COD_STATUSES, COD_TRANSITIONS, type CodPublic, type CodStatus } from '../shared/cod';
import { templateVersion, type TicketOrigin } from '../shared/templates';
import { maskPhoneNumber } from '../shared/vitrine';

export const codOrderInput = z.object({
  name: text(60),
  phone: text(40).transform(phone),
  product: text(160),
  amount_mad: z.number().int().min(0).max(1_000_000),
  city: text(80),
  address: text(240),
  note: z.string().trim().max(240).default(''),
  consent: z.boolean().default(false),
});
const ACCESS_DAYS = 30;

/** Crée la commande et son ticket. L'appelant verrouille le commerce ; `externalRef` rend l'appel rejouable. */
export async function createCodOrder(tx: Connection, config: Config, shop: Shop, input: z.infer<typeof codOrderInput>,
  source: { origin: TicketOrigin; externalRef?: string; actor: string | null }) {
  if (!shop.cod_enabled || shop.closed) throw new HttpError(409, 'Le module commandes à la livraison n’est pas actif.');
  if (source.externalRef) {
    const previous = await one<{ id: string }>(tx, 'SELECT id FROM cod_orders WHERE shop_id=$1 AND external_ref=$2', [shop.id, source.externalRef]);
    if (previous) return { id: previous.id, duplicate: true };
  }
  const { resources, services } = await catalog(tx, shop.id);
  const ticketId = randomUUID(), id = randomUUID(), value = token(), now = new Date();
  // Le ticket exige une ressource et une prestation : les files et statistiques ignorent le mode « cod ».
  await tx.query(
    `INSERT INTO tickets (id,shop_id,resource_id,service_id,mode,name,phone_cipher,phone_hash,consent,detail,status,presence,origin,
       template_id,template_version,public_digest,access_expires_at,history)
     VALUES ($1,$2,$3,$4,'cod',$5,$6,$7,$8,$9,'waiting','remote',$10,$11,$12,$13,now()+$14::int*interval '1 day',$15)`,
    [ticketId, shop.id, resources[0].id, services[0].id, input.name, encrypt(config, input.phone, `phone:${ticketId}`),
      ticketPhoneHash(config, shop.id, input.phone), input.consent, { offre: input.product.slice(0, 120) }, source.origin,
      shop.template, templateVersion(shop.template), digest(config, 'ticket', value), ACCESS_DAYS, { waiting: now.toISOString() }],
  );
  await tx.query(
    `INSERT INTO cod_orders (id,shop_id,ticket_id,product,amount_mad,city,address_cipher,note,external_ref,link_cipher,history)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, shop.id, ticketId, input.product, input.amount_mad, input.city, encrypt(config, input.address, `cod-address:${id}`), input.note,
      source.externalRef ?? null, encrypt(config, value, `cod-link:${id}`), { recue: now.toISOString() }],
  );
  await appendTicketEvent(tx, { shopId: shop.id, ticketId, version: 1, eventType: 'ticket.created', toStatus: 'waiting', actorId: source.actor, meta: { mode: 'cod', origin: source.origin } });
  await enqueueOutbox(tx, { shopId: shop.id, ticketId, eventType: 'cod.recue', idempotencyKey: `cod:${id}:recue` });
  await log(tx, shop.id, source.actor, ticketId, 'commande COD créée', { order_id: id, origin: source.origin });
  await touch(tx, shop.id);
  return { id, duplicate: false };
}

type Row = {
  id: string; ticket_id: string; product: string; amount_mad: number; city: string; address_cipher: string; note: string; status: CodStatus;
  delivery_slot: string; unavailable_note: string; client_confirmed_at: Date | null; rating: number | null; rating_comment: string | null;
  link_cipher: string; history: Partial<Record<CodStatus, string>>; created_at: Date;
};
function publicFields(config: Config, shop: Shop, row: Row): CodPublic {
  return {
    product: row.product, amount_mad: row.amount_mad, city: row.city, address: decrypt(config, row.address_cipher, `cod-address:${row.id}`),
    status: row.status, delivery_slot: row.delivery_slot, unavailable_note: row.unavailable_note,
    client_confirmed_at: row.client_confirmed_at?.toISOString() ?? null, history: row.history, rating: row.rating,
    // Sans fiche Google (vendeur sans boutique), l'avis vérifié est rattaché à la commande livrée.
    canRate: row.status === 'livree' && row.rating === null && !reviewEnabled(shop),
  };
}
export async function codForTicket(db: Connection, config: Config, shop: Shop, ticketId: string) {
  const row = await one<Row>(db, 'SELECT * FROM cod_orders WHERE shop_id=$1 AND ticket_id=$2', [shop.id, ticketId]);
  return row ? publicFields(config, shop, row) : null;
}

function assertSeller(member: Member) {
  if (!['owner', 'manager', 'secretary'].includes(member.role)) throw new HttpError(403, 'Les commandes sont réservées au responsable et à la secrétaire.');
}
const clientInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm') }),
  z.object({ action: z.literal('update'), address: text(240), city: text(80), phone: text(40).transform(phone) }),
  z.object({ action: z.literal('slot'), slot: text(80) }),
  z.object({ action: z.literal('unavailable'), note: text(160) }),
  z.object({ action: z.literal('rate'), rating: z.number().int().min(1).max(5), comment: z.string().trim().max(400).default('') }),
]);
const editable: CodStatus[] = ['recue', 'confirmee', 'preparation'];
const reachable: CodStatus[] = [...editable, 'expediee', 'livraison'];

export function codRoutes(db: Database, config: Config) {
  const router = Router();

  router.get('/pro/:shop/cod', route((req, res) => db.transaction(async tx => {
    const { shop, member } = await access(tx, config, req, slug.parse(req.params.shop));
    assertSeller(member);
    const numbers = rights(member).numbers;
    const { rows } = await tx.query<Row & { name: string; origin: string; phone_cipher: string | null }>(
      `SELECT o.*, t.name, t.origin, t.phone_cipher FROM cod_orders o JOIN tickets t ON t.shop_id=o.shop_id AND t.id=o.ticket_id
       WHERE o.shop_id=$1 ORDER BY (o.status IN ('livree','refusee','retour')), o.created_at DESC LIMIT 300`, [shop.id]);
    res.json({ orders: rows.map(row => {
      const number = row.phone_cipher ? decrypt(config, row.phone_cipher, `phone:${row.ticket_id}`) : null;
      return { ...publicFields(config, shop, row), id: row.id, ticket_id: row.ticket_id, name: row.name, note: row.note, origin: row.origin,
        rating_comment: row.rating_comment, created_at: row.created_at, phone: numbers && number ? number : undefined, phone_masked: number ? maskPhoneNumber(number) : null };
    }) });
  })));

  router.post('/pro/:shop/cod', route(async (req, res) => {
    const input = codOrderInput.extend({ requestId: uuid.optional() }).parse(req.body);
    const result = await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, slug.parse(req.params.shop), { lock: true, write: true });
      assertSeller(member);
      return createCodOrder(tx, config, shop, input, { origin: 'manual', externalRef: input.requestId && `manual:${input.requestId}`, actor: user.id });
    });
    res.status(201).json(result);
  }));

  // Le lien est remis au vendeur pour son message WhatsApp ; il est renouvelé s'il a été remplacé entre-temps.
  router.post('/pro/:shop/cod/:id/link', route(async (req, res) => {
    const url = await db.transaction(async tx => {
      const { shop, member } = await access(tx, config, req, slug.parse(req.params.shop), { lock: true, write: true });
      assertSeller(member);
      const id = uuid.parse(req.params.id);
      const row = await one<{ ticket_id: string; link_cipher: string; public_digest: string | null }>(tx,
        `SELECT o.ticket_id,o.link_cipher,t.public_digest FROM cod_orders o JOIN tickets t ON t.shop_id=o.shop_id AND t.id=o.ticket_id WHERE o.shop_id=$1 AND o.id=$2`, [shop.id, id]);
      if (!row) throw new HttpError(404, 'Commande introuvable.');
      let value = decrypt(config, row.link_cipher, `cod-link:${id}`);
      if (digest(config, 'ticket', value) !== row.public_digest) {
        value = token();
        await tx.query('UPDATE tickets SET public_digest=$3 WHERE shop_id=$1 AND id=$2', [shop.id, row.ticket_id, digest(config, 'ticket', value)]);
        await tx.query('UPDATE cod_orders SET link_cipher=$3 WHERE shop_id=$1 AND id=$2', [shop.id, id, encrypt(config, value, `cod-link:${id}`)]);
      }
      return new URL(`/${shop.slug}/t/${value}`, config.APP_URL).href;
    });
    res.json({ url });
  }));

  router.post('/pro/:shop/cod/:id/status', route(async (req, res) => {
    const input = z.object({ status: z.enum(COD_STATUSES) }).parse(req.body);
    await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, slug.parse(req.params.shop), { lock: true, write: true });
      assertSeller(member);
      const order = await one<Row>(tx, 'SELECT * FROM cod_orders WHERE shop_id=$1 AND id=$2', [shop.id, uuid.parse(req.params.id)]);
      if (!order) throw new HttpError(404, 'Commande introuvable.');
      if (order.status === input.status) return;
      if (!COD_TRANSITIONS[order.status].includes(input.status)) throw new HttpError(409, 'Transition non autorisée pour cette commande.');
      const now = new Date().toISOString();
      await tx.query('UPDATE cod_orders SET status=$3, history=history || $4::jsonb, updated_at=now() WHERE shop_id=$1 AND id=$2',
        [shop.id, order.id, input.status, { [input.status]: now }]);
      const next = input.status === 'livree' ? 'picked_up' : input.status === 'refusee' || input.status === 'retour' ? 'cancelled' : 'waiting';
      // Un retour après livraison ne réécrit pas le ticket déjà clos.
      const ticket = await one<Ticket>(tx,
        `UPDATE tickets SET status=CASE WHEN status='waiting' THEN $3 ELSE status END, version=version+1,
           history=history || $4::jsonb, finished_at=CASE WHEN $3='picked_up' THEN now() ELSE finished_at END,
           access_expires_at=now()+$5::int*interval '1 day'
         WHERE shop_id=$1 AND id=$2 RETURNING *`,
        [shop.id, order.ticket_id, next, next === 'waiting' ? {} : { [next]: now }, ACCESS_DAYS]);
      await appendTicketEvent(tx, { shopId: shop.id, ticketId: ticket!.id, version: ticket!.version, eventType: 'cod.status', toStatus: ticket!.status, actorId: user.id, meta: { cod: input.status } });
      await enqueueOutbox(tx, { shopId: shop.id, ticketId: ticket!.id, eventType: `cod.${input.status}`, idempotencyKey: `cod:${order.id}:${input.status}` });
      if (input.status === 'livree') await automaticReview(tx, config, shop, ticket!, user.id);
      await log(tx, shop.id, user.id, ticket!.id, `commande COD · ${input.status}`, { order_id: order.id, from: order.status });
      await touch(tx, shop.id);
    });
    res.json({ ok: true });
  }));

  router.post('/public/:shop/t/:token/cod', route(async (req, res) => {
    const value = tokenInput.parse(req.params.token);
    const input = clientInput.parse(req.body);
    await limit(db, `cod:${digest(config, 'ticket-rate', value)}`, 30, 3600);
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, slug.parse(req.params.shop), true);
      const ticket = await findPublic(tx, config, shop, value);
      const order = await one<Row>(tx, 'SELECT * FROM cod_orders WHERE shop_id=$1 AND ticket_id=$2', [shop.id, ticket.id]);
      if (!order) throw new HttpError(404, 'Commande introuvable.');
      const allowed = input.action === 'rate' ? publicFields(config, shop, order).canRate
        : (input.action === 'confirm' || input.action === 'update' ? editable : reachable).includes(order.status);
      if (!allowed) throw new HttpError(409, 'Cette action n’est plus possible sur votre commande.');
      const update = (sql: string, params: unknown[]) => tx.query(`UPDATE cod_orders SET ${sql}, updated_at=now() WHERE shop_id=$1 AND id=$2`, [shop.id, order.id, ...params]);
      if (input.action === 'confirm') await update('client_confirmed_at=now()', []);
      else if (input.action === 'update') {
        await update('address_cipher=$3, city=$4, client_confirmed_at=now()', [encrypt(config, input.address, `cod-address:${order.id}`), input.city]);
        // Un numéro saisi depuis le lien n'est pas vérifié : il sert à la livraison, jamais à la fidélité, à la récupération ni aux SMS.
        if (ticketPhoneHash(config, shop.id, input.phone) !== ticket.phone_hash)
          await tx.query('UPDATE tickets SET phone_cipher=$3, phone_hash=NULL, consent=false WHERE shop_id=$1 AND id=$2',
            [shop.id, ticket.id, encrypt(config, input.phone, `phone:${ticket.id}`)]);
      } else if (input.action === 'slot') await update(`delivery_slot=$3, unavailable_note=''`, [input.slot]);
      else if (input.action === 'unavailable') await update('unavailable_note=$3', [input.note]);
      else await update('rating=$3, rating_comment=$4', [input.rating, input.comment]);
      await log(tx, shop.id, null, ticket.id, `commande COD · client · ${input.action}`, { order_id: order.id });
      await touch(tx, shop.id);
    });
    res.json({ ok: true });
  }));
  return router;
}
