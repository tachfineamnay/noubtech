import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from './auth';
import { log, shopBySlug, touch } from './commerce';
import type { Config } from './config';
import { one, type Database } from './db';
import { HttpError, route } from './http';
import { adjustCredits, getLedgerSummary, topupCredits } from './ledger';
import { slug, text, uuid } from './model';
import { settleIntent } from './notifications';
import { providerStatus } from './providers';
import { settle } from './sms';

export function adminRoutes(db: Database, config: Config) {
  const router = Router();
  router.use('/admin', (req, res, next) => {
    void currentUser(db, config, req)
      .then(user => {
        if (!config.ADMIN_PHONES.split(',').map(value => value.trim()).includes(user.phone)) {
          throw new HttpError(403, 'Espace réservé à l’administration.');
        }
        res.locals.admin = user;
        next();
      })
      .catch(next);
  });

  router.get('/admin', route(async (_req, res) => {
    const shops = (
      await db.query('SELECT slug, name, city, sms_balance, sms_reserved, demo FROM shops ORDER BY name, id')
    ).rows;
    const packs = (await db.query('SELECT id, credits, price_dh FROM sms_packs ORDER BY credits')).rows;
    const failures = (
      await db.query(`SELECT n.id, s.slug, n.event, n.state, n.attempt_at
        FROM notifications n JOIN shops s ON s.id = n.shop_id
        WHERE n.state IN ('failed', 'unknown', 'no_balance', 'disabled')
        ORDER BY n.attempt_at DESC LIMIT 100`)
    ).rows;
    const intentFailures = (
      await db.query(`SELECT i.id, s.slug, i.event_type, i.target_channel, i.state, i.reserved_credits,
          i.simulated, i.last_error, i.updated_at
        FROM notification_intents i JOIN shops s ON s.id = i.shop_id
        WHERE i.state IN ('failed', 'unknown', 'no_balance', 'blocked', 'expired')
        ORDER BY i.updated_at DESC LIMIT 100`)
    ).rows;
    const ledger = await getLedgerSummary(db);
    const providers = providerStatus(config);
    res.json({
      shops,
      packs,
      failures,
      intentFailures,
      ledger,
      providers,
      provider: providers.sms === 'configured' ? 'configuré' : 'BLOCKED',
    });
  }));

  router.post('/admin/packs', route(async (req, res) => {
    const input = z.object({
      id: z.string().regex(/^[a-z0-9-]{1,24}$/),
      credits: z.number().int().min(1).max(100000),
      priceDh: z.number().int().min(0).max(1000000),
    }).parse(req.body);
    await db.query(
      `INSERT INTO sms_packs VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET credits = EXCLUDED.credits, price_dh = EXCLUDED.price_dh`,
      [input.id, input.credits, input.priceDh],
    );
    res.status(204).end();
  }));

  router.post('/admin/activate', route(async (req, res) => {
    const input = z.object({ shop: slug, pack: text(24), reference: text(100) }).parse(req.body);
    const outcome = await db.transaction(async tx => {
      const shop = await shopBySlug(tx, input.shop, true);
      const pack = await one<{ credits: number }>(tx, 'SELECT credits FROM sms_packs WHERE id = $1', [input.pack]);
      if (!pack) throw new HttpError(404, 'Pack introuvable.');
      const result = await topupCredits(tx, {
        shopId: shop.id,
        credits: pack.credits,
        packId: input.pack,
        reference: input.reference,
        actorId: res.locals.admin.id,
        meta: { source: 'manual_pack_activation' },
      });
      if (!result.duplicate) {
        await log(tx, shop.id, res.locals.admin.id, null, 'activation du pack ' + input.pack);
        await touch(tx, shop.id);
      }
      return { balance: result.balance, reserved: result.reserved, available: result.available, added: result.added };
    });
    res.json(outcome);
  }));

  router.post('/admin/ledger/adjust', route(async (req, res) => {
    const input = z.object({
      shop: slug,
      delta: z.number().int().refine(value => value !== 0 && Math.abs(value) <= 100000, 'Ajustement invalide.'),
      reason: text(180),
      reference: text(100),
    }).parse(req.body);
    const outcome = await db.transaction(async tx => {
      const shop = await shopBySlug(tx, input.shop, true);
      const result = await adjustCredits(tx, {
        shopId: shop.id,
        delta: input.delta,
        reason: input.reason,
        reference: input.reference,
        actorId: res.locals.admin.id,
      });
      if (result.applied) {
        await log(tx, shop.id, res.locals.admin.id, null, `ajustement ledger ${input.delta > 0 ? '+' : ''}${input.delta}`, {
          reason: input.reason,
          reference: input.reference,
        });
        await touch(tx, shop.id);
      }
      return result;
    });
    res.json(outcome);
  }));

  router.post('/admin/reconcile', route(async (req, res) => {
    const input = z.object({
      shop: slug,
      id: uuid,
      state: z.enum(['sent', 'failed']),
      providerId: text(200).optional(),
    }).parse(req.body);
    if (input.state === 'sent' && !input.providerId) throw new HttpError(400, 'Référence fournisseur requise.');
    const shop = await shopBySlug(db, input.shop);
    if (!await settle(db, shop.id, input.id, input.state, input.providerId, res.locals.admin.id)) {
      throw new HttpError(409, 'Envoi déjà rapproché ou introuvable.');
    }
    res.status(204).end();
  }));

  router.post('/admin/reconcile-intent', route(async (req, res) => {
    const input = z.object({
      shop: slug,
      id: uuid,
      state: z.enum(['sent', 'delivered', 'failed']),
      providerId: text(200).optional(),
    }).parse(req.body);
    if (input.state !== 'failed' && !input.providerId) throw new HttpError(400, 'Référence fournisseur requise.');
    const shop = await shopBySlug(db, input.shop);
    const ok = await settleIntent(db, config, {
      shopId: shop.id,
      intentId: input.id,
      outcome: input.state,
      providerId: input.providerId,
      actorId: res.locals.admin.id,
    });
    if (!ok) throw new HttpError(409, 'Notification déjà rapprochée ou introuvable.');
    res.status(204).end();
  }));

  return router;
}
