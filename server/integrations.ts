import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { codOrderInput, createCodOrder } from './cod';
import { access, log, shopBySlug } from './commerce';
import type { Config } from './config';
import { one, type Database } from './db';
import { HttpError, limit, route } from './http';
import { decrypt, encrypt, slug } from './model';

const providers = z.enum(['shopify', 'woocommerce']);
const signatureHeader = { shopify: 'x-shopify-hmac-sha256', woocommerce: 'x-wc-webhook-signature' } as const;

export function signStoreBody(secret: string, body: string | Buffer) {
  return createHmac('sha256', secret).update(body).digest('base64');
}
function valid(secret: string, body: Buffer, provided: string | undefined) {
  const expected = Buffer.from(signStoreBody(secret, body));
  const received = Buffer.from(provided ?? '');
  return expected.length === received.length && timingSafeEqual(expected, received);
}

const value = z.union([z.string(), z.number()]).nullish().transform(item => String(item ?? '').trim());
const address = z.object({ name: value, first_name: value, last_name: value, phone: value, address1: value, address2: value, address_1: value, address_2: value, city: value }).partial().nullish();
const storeOrder = z.object({
  id: z.union([z.string().min(1), z.number()]),
  currency: value, total_price: value, total: value, financial_status: value, status: value, cancelled_at: value,
  payment_gateway_names: z.array(z.string()).max(10).nullish(), payment_method: value, note: value, customer_note: value, phone: value,
  shipping_address: address, billing: address, shipping: address, customer: address,
  line_items: z.array(z.object({ title: value, name: value, quantity: z.number().int().optional() })).max(100).default([]),
});

/** Traduit une commande boutique ; `skip` explique pourquoi elle n'est pas importée. */
export function mapStoreOrder(provider: z.infer<typeof providers>, payload: unknown) {
  const order = storeOrder.parse(payload);
  // shortcut: le nom du moyen de paiement Shopify est un texte libre ; un libellé inhabituel est ignoré et signalé au commerçant.
  const onDelivery = provider === 'woocommerce' ? order.payment_method === 'cod' : order.financial_status === 'pending' &&
    (!order.payment_gateway_names?.length || order.payment_gateway_names.some(name => /cod|cash|livraison|delivery|استلام/i.test(name)));
  if (!onDelivery) return { skip: 'Commande déjà payée ou hors paiement à la livraison.' };
  if (order.cancelled_at || ['cancelled', 'failed', 'refunded', 'trash'].includes(order.status)) return { skip: 'Commande annulée.' };
  if (order.currency !== 'MAD') return { skip: `Devise ${order.currency || 'inconnue'} : seules les commandes en MAD sont importées.` };
  const delivery = provider === 'shopify' ? order.shipping_address : order.shipping?.address_1 ? order.shipping : order.billing;
  const who = provider === 'shopify' ? delivery : order.billing;
  const input = codOrderInput.safeParse({
    name: (who?.name || [who?.first_name, who?.last_name].filter(Boolean).join(' ')).slice(0, 60),
    phone: who?.phone || delivery?.phone || order.phone || order.customer?.phone,
    product: order.line_items.map(item => `${item.quantity ?? 1} × ${item.title || item.name}`).join(', ').slice(0, 160),
    amount_mad: Math.round(Number(order.total_price || order.total)),
    city: delivery?.city?.slice(0, 80),
    address: [delivery?.address1 || delivery?.address_1, delivery?.address2 || delivery?.address_2].filter(Boolean).join(', ').slice(0, 240),
    note: (order.note || order.customer_note || '').slice(0, 240),
  });
  if (!input.success) return { skip: 'Commande incomplète : nom, téléphone, produit, ville et adresse sont obligatoires.' };
  return { input: input.data, externalRef: `${provider}:${order.id}` };
}

export function integrationRoutes(db: Database, config: Config) {
  const router = Router();

  router.post('/webhooks/commerce/:shop/:provider', route(async (req: Request & { rawBody?: Buffer }, res) => {
    const provider = providers.parse(req.params.provider);
    const shopSlug = slug.parse(req.params.shop);
    // WooCommerce vérifie l'adresse avec un appel non JSON : rien à importer.
    if (!req.rawBody) { res.json({ ok: true, ignored: true }); return; }
    await limit(db, `store-webhook:${shopSlug}:${req.ip}`, 600, 3600);
    const result = await db.transaction(async tx => {
      const shop = await shopBySlug(tx, shopSlug, true);
      const link = await one<{ secret_cipher: string }>(tx, 'SELECT secret_cipher FROM shop_integrations WHERE shop_id=$1 AND provider=$2', [shop.id, provider]);
      if (!link || !valid(decrypt(config, link.secret_cipher, `integration:${shop.id}:${provider}`), req.rawBody!, req.get(signatureHeader[provider])))
        throw new HttpError(401, 'Signature webhook invalide.');
      const order = mapStoreOrder(provider, req.body);
      const skip = order.skip ?? (shop.cod_enabled && !shop.closed ? undefined : 'Module commandes à la livraison inactif.');
      await tx.query('UPDATE shop_integrations SET last_event_at=now(), last_error=$3 WHERE shop_id=$1 AND provider=$2', [shop.id, provider, skip ?? null]);
      if (skip || !order.input) return { ok: true, ignored: true };
      const created = await createCodOrder(tx, config, shop, order.input, { origin: provider, externalRef: order.externalRef, actor: null });
      return { ok: true, duplicate: created.duplicate };
    });
    res.json(result);
  }));

  router.get('/pro/:shop/integrations', route((req, res) => db.transaction(async tx => {
    const { shop, member } = await access(tx, config, req, slug.parse(req.params.shop));
    if (!['owner', 'manager'].includes(member.role)) throw new HttpError(403, 'Réglages réservés au responsable.');
    const { rows } = await tx.query<{ provider: string; last_event_at: Date | null; last_error: string | null }>(
      'SELECT provider,last_event_at,last_error FROM shop_integrations WHERE shop_id=$1', [shop.id]);
    res.json({ integrations: providers.options.map(provider => ({
      provider, url: new URL(`/api/webhooks/commerce/${shop.slug}/${provider}`, config.APP_URL).href,
      connected: rows.some(row => row.provider === provider), ...rows.find(row => row.provider === provider),
    })) });
  })));

  router.post('/pro/:shop/integrations', route(async (req, res) => {
    const input = z.object({ provider: providers, secret: z.string().trim().min(16).max(200).nullable() }).parse(req.body);
    await db.transaction(async tx => {
      const { shop, member, user } = await access(tx, config, req, slug.parse(req.params.shop), { lock: true, write: true });
      if (!['owner', 'manager'].includes(member.role)) throw new HttpError(403, 'Réglages réservés au responsable.');
      if (input.secret === null) await tx.query('DELETE FROM shop_integrations WHERE shop_id=$1 AND provider=$2', [shop.id, input.provider]);
      else await tx.query(`INSERT INTO shop_integrations (shop_id,provider,secret_cipher) VALUES ($1,$2,$3)
        ON CONFLICT (shop_id,provider) DO UPDATE SET secret_cipher=EXCLUDED.secret_cipher, last_error=NULL`,
        [shop.id, input.provider, encrypt(config, input.secret, `integration:${shop.id}:${input.provider}`)]);
      await log(tx, shop.id, user.id, null, `boutique ${input.provider} ${input.secret === null ? 'déconnectée' : 'connectée'}`);
    });
    res.status(204).end();
  }));
  return router;
}
