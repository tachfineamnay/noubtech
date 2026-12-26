import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import { signStoreBody } from './integrations';

test('V2 boutiques : signature, rejeu, filtres et cloisonnement Shopify / WooCommerce', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const shop = await json(await h.request('/shops', commerceFixture('Boutique Web', 'coiffeur', ['S']), owner), 201);
  const other = await json(await h.request('/shops', commerceFixture('Voisine', 'coiffeur', ['S']), owner), 201);
  for (const item of [shop, other]) assert.equal((await h.request(`/pro/${item.slug}/settings`, { cod_enabled: true }, owner)).status, 204);
  const secret = 'cle-de-signature-shopify-0001';
  assert.equal((await h.request(`/pro/${shop.slug}/integrations`, { provider: 'shopify', secret }, owner)).status, 204);
  assert.equal((await h.request(`/pro/${shop.slug}/integrations`, { provider: 'woocommerce', secret }, owner)).status, 204);

  const send = (slug: string, provider: string, body: unknown, key = secret) => {
    const raw = JSON.stringify(body);
    return fetch(`${h.base}/api/webhooks/commerce/${slug}/${provider}`, { method: 'POST', body: raw, headers: { 'Content-Type': 'application/json',
      [provider === 'shopify' ? 'x-shopify-hmac-sha256' : 'x-wc-webhook-signature']: signStoreBody(key, raw) } });
  };
  const shopify = { id: 9001, currency: 'MAD', total_price: '320.00', financial_status: 'pending', line_items: [{ title: 'Sac', quantity: 2 }],
    shipping_address: { name: 'Nadia', phone: '0611223344', address1: '4 rue Atlas', city: 'Fès' } };
  assert.equal((await send(shop.slug, 'shopify', shopify, 'mauvaise-cle-de-signature')).status, 401);
  assert.equal((await send(other.slug, 'shopify', shopify)).status, 401);
  assert.deepEqual(await json(await send(shop.slug, 'shopify', shopify)), { ok: true, duplicate: false });
  assert.deepEqual(await json(await send(shop.slug, 'shopify', shopify)), { ok: true, duplicate: true });
  assert.equal((await json(await send(shop.slug, 'shopify', { ...shopify, id: 9002, financial_status: 'paid' }))).ignored, true);

  for (const [id, extra] of [[9003, { financial_status: 'authorized' }], [9004, { payment_gateway_names: ['Bank Deposit'] }], [9005, { cancelled_at: '2026-01-01T00:00:00Z' }]] as const)
    assert.equal((await json(await send(shop.slug, 'shopify', { ...shopify, id, ...extra }))).ignored, true);

  const woo = { id: 77, currency: 'MAD', total: '150', payment_method: 'cod', line_items: [{ name: 'Huile', quantity: 1 }],
    billing: { first_name: 'Omar', last_name: 'B', phone: '+212622334455', address_1: '9 bd Anfa', city: 'Casablanca' }, shipping: { address_1: '' } };
  assert.equal((await json(await send(shop.slug, 'woocommerce', woo))).duplicate, false);
  assert.equal((await json(await send(shop.slug, 'woocommerce', { ...woo, id: 78, currency: 'EUR' }))).ignored, true);

  const orders = (await json(await h.request(`/pro/${shop.slug}/cod`, undefined, owner))).orders;
  assert.deepEqual(orders.map((o: any) => [o.origin, o.amount_mad, o.city]).sort(), [['shopify', 320, 'Fès'], ['woocommerce', 150, 'Casablanca']]);
  assert.equal((await json(await h.request(`/pro/${other.slug}/cod`, undefined, owner))).orders.length, 0);
  const status = (await json(await h.request(`/pro/${shop.slug}/integrations`, undefined, owner))).integrations;
  assert.ok(status.every((item: any) => item.connected && !('secret_cipher' in item)));
});
