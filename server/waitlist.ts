import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { digest, token } from './auth';
import { access, log, shopBySlug, touch } from './commerce';
import type { Config } from './config';
import { one, type Connection, type Database } from './db';
import { HttpError, limit, phone, route } from './http';
import { decrypt, encrypt, rights, slug, text, tokenInput, uuid, type Member } from './model';
import { ticketPhoneHash } from './tickets';
import { maskPhoneNumber } from '../shared/vitrine';

const joinInput = z.object({ name: text(60), phone: text(40).transform(phone), consent: z.boolean().default(false) });

function assertSeller(member: Member) {
  if (!['owner', 'manager', 'secretary'].includes(member.role)) throw new HttpError(403, 'La liste d’attente est réservée au responsable et à la secrétaire.');
}
async function place(db: Connection, shopId: string, value: string, config: Config) {
  const row = await one<{ id: string; title: string; position: number; state: 'waiting' | 'notified' | 'left' }>(db,
    `SELECT e.id, o.title,
       CASE WHEN e.left_at IS NOT NULL THEN 'left' WHEN e.notified_at IS NOT NULL THEN 'notified' ELSE 'waiting' END AS state,
       (SELECT count(*)::int FROM waitlist_entries w WHERE w.shop_id=e.shop_id AND w.offer_id=e.offer_id
          AND w.notified_at IS NULL AND w.left_at IS NULL AND w.position<=e.position) AS position
     FROM waitlist_entries e JOIN offers o ON o.shop_id=e.shop_id AND o.id=e.offer_id
     WHERE e.shop_id=$1 AND e.token_digest=$2`, [shopId, digest(config, 'waitlist', value)]);
  if (!row) throw new HttpError(404, 'Inscription introuvable.');
  return row;
}

export function waitlistRoutes(db: Database, config: Config) {
  const router = Router();

  router.post('/public/:shop/offers/:id/waitlist', route(async (req, res) => {
    const input = joinInput.parse(req.body);
    const offerId = uuid.parse(req.params.id);
    await limit(db, `waitlist:${req.ip}`, 10, 3600);
    const result = await db.transaction(async tx => {
      const shop = await shopBySlug(tx, slug.parse(req.params.shop), true);
      if (shop.closed || !await one(tx, `SELECT id FROM offers WHERE shop_id=$1 AND id=$2 AND active AND hidden_at IS NULL AND waitlist<>''`, [shop.id, offerId]))
        throw new HttpError(404, 'Liste d’attente fermée.');
      const value = token();
      const inserted = await one(tx,
        `INSERT INTO waitlist_entries (id,shop_id,offer_id,name,phone_cipher,phone_hash,consent,token_digest)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (shop_id,offer_id,phone_hash) WHERE notified_at IS NULL AND left_at IS NULL DO NOTHING RETURNING id`,
        [randomUUID(), shop.id, offerId, input.name, encrypt(config, input.phone, `waitlist:${shop.id}`),
          ticketPhoneHash(config, shop.id, input.phone), input.consent, digest(config, 'waitlist', value)]);
      // Ne jamais rendre le lien d'un autre à qui connaît seulement son numéro.
      if (!inserted) throw new HttpError(409, 'Ce numéro est déjà inscrit sur la liste.');
      await touch(tx, shop.id);
      return { token: value, ...await place(tx, shop.id, value, config) };
    });
    res.status(201).json(result);
  }));

  router.get('/public/:shop/waitlist/:token', route((req, res) => db.transaction(async tx => {
    const shop = await shopBySlug(tx, slug.parse(req.params.shop));
    res.json(await place(tx, shop.id, tokenInput.parse(req.params.token), config));
  })));

  router.post('/public/:shop/waitlist/:token/leave', route(async (req, res) => {
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, slug.parse(req.params.shop), true);
      const entry = await place(tx, shop.id, tokenInput.parse(req.params.token), config);
      await tx.query('UPDATE waitlist_entries SET left_at=coalesce(left_at,now()) WHERE shop_id=$1 AND id=$2', [shop.id, entry.id]);
      await touch(tx, shop.id);
    });
    res.status(204).end();
  }));

  router.get('/pro/:shop/offers/:id/waitlist', route((req, res) => db.transaction(async tx => {
    const { shop, member } = await access(tx, config, req, slug.parse(req.params.shop));
    assertSeller(member);
    const { rows } = await tx.query<{ id: string; name: string; phone_cipher: string; consent: boolean; created_at: Date }>(
      `SELECT id,name,phone_cipher,consent,created_at FROM waitlist_entries
       WHERE shop_id=$1 AND offer_id=$2 AND notified_at IS NULL AND left_at IS NULL ORDER BY position LIMIT 500`, [shop.id, uuid.parse(req.params.id)]);
    res.json({ entries: rows.map(({ phone_cipher, ...row }) => {
      const number = decrypt(config, phone_cipher, `waitlist:${shop.id}`);
      return { ...row, phone: rights(member).numbers ? number : undefined, phone_masked: maskPhoneNumber(number) };
    }) });
  })));

  router.post('/pro/:shop/offers/:id/waitlist/notify', route(async (req, res) => {
    const input = z.object({ count: z.number().int().min(1).max(50) }).parse(req.body);
    const result = await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, slug.parse(req.params.shop), { lock: true, write: true });
      assertSeller(member);
      const offer = await one<{ title: string }>(tx, 'SELECT title FROM offers WHERE shop_id=$1 AND id=$2', [shop.id, uuid.parse(req.params.id)]);
      if (!offer) throw new HttpError(404, 'Offre introuvable.');
      // La sortie de liste et la mise en file d'envoi sont atomiques : pas de double message.
      const { rows } = await tx.query<{ name: string; phone_cipher: string; consent: boolean }>(
        `UPDATE waitlist_entries SET notified_at=now() WHERE id IN (
           SELECT id FROM waitlist_entries WHERE shop_id=$1 AND offer_id=$2 AND notified_at IS NULL AND left_at IS NULL AND (consent OR $4) ORDER BY position LIMIT $3
         ) RETURNING name,phone_cipher,consent`, [shop.id, req.params.id, input.count, rights(member).numbers]);
      const message = `${shop.name} · C’est votre tour : « ${offer.title} » est disponible. ${new URL('/' + shop.slug, config.APP_URL).href}`;
      const manual: { name: string; whatsapp?: string }[] = [];
      for (const row of rows) {
        const number = decrypt(config, row.phone_cipher, `waitlist:${shop.id}`);
        if (row.consent) {
          const id = randomUUID();
          await tx.query(`INSERT INTO notifications (id,shop_id,event,body_cipher,recipient_cipher) VALUES ($1,$2,'waitlist',$3,$4)`,
            [id, shop.id, encrypt(config, message, `sms:${id}`), encrypt(config, number, `sms-phone:${id}`)]);
        } else manual.push({ name: row.name, whatsapp: rights(member).numbers ? 'https://wa.me/' + number.slice(1) + '?text=' + encodeURIComponent(message) : undefined });
      }
      await log(tx, shop.id, user.id, null, 'liste d’attente · prévenus', { offer_id: req.params.id, count: rows.length });
      await touch(tx, shop.id);
      return { notified: rows.length, sms: rows.length - manual.length, manual };
    });
    res.json(result);
  }));
  return router;
}
