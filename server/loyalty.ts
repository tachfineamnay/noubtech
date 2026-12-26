import { Router } from 'express';
import { z } from 'zod';
import { access, log, shopBySlug, touch } from './commerce';
import type { Config } from './config';
import { one, type Connection, type Database } from './db';
import { HttpError, route } from './http';
import { decrypt, rights, slug, tokenInput, uuid, type Member, type Shop } from './model';
import { findPublic } from './tickets';
import { maskPhoneNumber } from '../shared/vitrine';

// Un passage : un ticket terminé ou une commande remise. Jamais un ticket annulé ou absent.
const VISIT = `t.status IN ('done','picked_up')
  AND NOT EXISTS (SELECT 1 FROM cod_orders c WHERE c.shop_id=t.shop_id AND c.ticket_id=t.id AND c.status='retour')`;
const INACTIVE_DAYS = 30;

function assertSeller(member: Member) {
  if (!['owner', 'manager', 'secretary'].includes(member.role)) throw new HttpError(403, 'La fidélité est réservée au responsable et à la secrétaire.');
}
async function card(db: Connection, shop: Shop, phoneHash: string | null) {
  if (!phoneHash) return { card: null };
  const row = await one<{ visits: number; marketing_consent: boolean; rewards_used: number }>(db,
    `SELECT (SELECT count(*)::int FROM tickets t WHERE shop_id=$1 AND phone_hash=$2 AND ${VISIT}) AS visits,
       coalesce(m.marketing_consent,false) AS marketing_consent, coalesce(m.rewards_used,0) AS rewards_used
     FROM (SELECT 1) AS one LEFT JOIN loyalty_members m ON m.shop_id=$1 AND m.phone_hash=$2`, [shop.id, phoneHash]);
  const every = shop.loyalty_every;
  return { card: {
    visits: row!.visits, consent: row!.marketing_consent, every, reward: shop.loyalty_reward,
    available: every ? Math.max(0, Math.floor(row!.visits / every) - row!.rewards_used) : 0,
  } };
}

export function loyaltyRoutes(db: Database, config: Config) {
  const router = Router();

  router.get('/public/:shop/t/:token/loyalty', route((req, res) => db.transaction(async tx => {
    const shop = await shopBySlug(tx, slug.parse(req.params.shop));
    const ticket = await findPublic(tx, config, shop, tokenInput.parse(req.params.token));
    res.json(await card(tx, shop, ticket.phone_hash ?? null));
  })));

  router.post('/public/:shop/t/:token/loyalty', route(async (req, res) => {
    const input = z.object({ consent: z.boolean() }).parse(req.body);
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, slug.parse(req.params.shop), true);
      const ticket = await findPublic(tx, config, shop, tokenInput.parse(req.params.token));
      if (!ticket.phone_hash) throw new HttpError(409, 'Aucun numéro sur ce ticket.');
      await tx.query(`INSERT INTO loyalty_members (shop_id,phone_hash,marketing_consent,consent_at) VALUES ($1,$2,$3,now())
        ON CONFLICT (shop_id,phone_hash) DO UPDATE SET marketing_consent=EXCLUDED.marketing_consent, consent_at=now()`,
        [shop.id, ticket.phone_hash, input.consent]);
      await touch(tx, shop.id);
    });
    res.status(204).end();
  }));

  router.get('/pro/:shop/loyalty', route((req, res) => db.transaction(async tx => {
    const { shop, member } = await access(tx, config, req, slug.parse(req.params.shop));
    assertSeller(member);
    const { rows } = await tx.query<{ ticket_id: string; name: string; phone_cipher: string; visits: number; last_at: Date; consent: boolean; used: number }>(
      `SELECT v.*, coalesce(m.marketing_consent,false) AS consent, coalesce(m.rewards_used,0) AS used FROM (
         SELECT phone_hash, count(*)::int AS visits, max(created_at) AS last_at,
           (array_agg(id ORDER BY created_at DESC))[1] AS ticket_id, (array_agg(name ORDER BY created_at DESC))[1] AS name,
           (array_agg(phone_cipher ORDER BY created_at DESC))[1] AS phone_cipher
         FROM tickets t WHERE shop_id=$1 AND phone_hash IS NOT NULL AND phone_cipher IS NOT NULL AND ${VISIT}
         GROUP BY phone_hash ORDER BY max(created_at) DESC LIMIT 500
       ) v LEFT JOIN loyalty_members m ON m.shop_id=$1 AND m.phone_hash=v.phone_hash ORDER BY v.last_at DESC`, [shop.id]);
    const limit = Date.now() - INACTIVE_DAYS * 86_400_000;
    res.json({ every: shop.loyalty_every, reward: shop.loyalty_reward, inactiveDays: INACTIVE_DAYS, clients: rows.map(row => {
      const number = decrypt(config, row.phone_cipher, `phone:${row.ticket_id}`);
      const inactive = row.last_at.getTime() < limit;
      const message = `${shop.name} : cela fait un moment ! Au plaisir de vous revoir. ${new URL('/' + shop.slug, config.APP_URL).href} Répondez STOP pour ne plus recevoir ces messages.`;
      return {
        ticketId: row.ticket_id, name: row.name, phone: rights(member).numbers ? number : undefined, phone_masked: maskPhoneNumber(number),
        visits: row.visits, lastAt: row.last_at, inactive, consent: row.consent,
        available: shop.loyalty_every ? Math.max(0, Math.floor(row.visits / shop.loyalty_every) - row.used) : 0,
        // La relance n'existe que pour un client inactif qui l'a acceptée.
        followUp: inactive && row.consent && rights(member).numbers ? 'https://wa.me/' + number.slice(1) + '?text=' + encodeURIComponent(message) : null,
      };
    }) });
  })));

  // Le client a répondu STOP : le commerçant retire l'accord.
  router.post('/pro/:shop/loyalty/unsubscribe', route(async (req, res) => {
    const input = z.object({ ticketId: uuid }).parse(req.body);
    await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, slug.parse(req.params.shop), { lock: true, write: true });
      assertSeller(member);
      await tx.query(`UPDATE loyalty_members m SET marketing_consent=false, consent_at=now() FROM tickets t
        WHERE t.shop_id=$1 AND t.id=$2 AND m.shop_id=t.shop_id AND m.phone_hash=t.phone_hash`, [shop.id, input.ticketId]);
      await log(tx, shop.id, user.id, input.ticketId, 'fidélité · accord retiré');
      await touch(tx, shop.id);
    });
    res.status(204).end();
  }));

  router.post('/pro/:shop/loyalty/redeem', route(async (req, res) => {
    const input = z.object({ ticketId: uuid }).parse(req.body);
    await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, slug.parse(req.params.shop), { lock: true, write: true });
      assertSeller(member);
      const ticket = await one<{ phone_hash: string | null }>(tx, 'SELECT phone_hash FROM tickets WHERE shop_id=$1 AND id=$2', [shop.id, input.ticketId]);
      const current = (await card(tx, shop, ticket?.phone_hash ?? null)).card;
      if (!current?.available) throw new HttpError(409, 'Aucune récompense à remettre.');
      await tx.query(`INSERT INTO loyalty_members (shop_id,phone_hash,rewards_used) VALUES ($1,$2,1)
        ON CONFLICT (shop_id,phone_hash) DO UPDATE SET rewards_used=loyalty_members.rewards_used+1`, [shop.id, ticket!.phone_hash]);
      await log(tx, shop.id, user.id, input.ticketId, 'fidélité · récompense remise');
      await touch(tx, shop.id);
    });
    res.status(204).end();
  }));
  return router;
}
