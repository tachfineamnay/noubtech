import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('V2 Vitrine : autre créneau, signalement, masquage, historique des prix et statistiques', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const shop = await json(await h.request('/shops', { ...commerceFixture('Salon V2', 'coiffeur', ['Chaise 1']),
    services: [{ name: 'Coupe', minutes: 25 }] }, owner), 201);
  const pro = '/pro/' + shop.slug;
  const offer = await json(await h.request(pro + '/offers', { title: 'Coupe premium', kind: 'service',
    price_type: 'fixe', price_mad: 80, action: 'reserver' }, owner), 201);
  const open = () => h.db.query('DELETE FROM rate_windows');

  assert.equal((await h.request(`/public/${shop.slug}/offers/${offer.id}/view`, {})).status, 204);
  assert.equal((await h.request(`/public/${shop.slug}/offers/${offer.id}/view`, {})).status, 204);

  const slots = (await json(await h.request('/public/' + shop.slug))).slots;
  const order = await json(await h.request(`/public/${shop.slug}/orders`, { offerId: offer.id, price_type: 'fixe', price_mad: 80,
    name: 'Sara', phone: '+212611223344', timing_choice: 'men_be3d', slot: slots[0].starts_at }), 201);

  const free = (await json(await h.request(`${pro}/orders/${order.orderId}/slots`, undefined, owner))).slots;
  const next = free.find((s: any) => s.starts_at !== slots[0].starts_at);
  assert.equal((await h.request(`${pro}/orders/${order.orderId}/propose`, { slot: next.starts_at }, owner)).status, 200);
  let view = await json(await h.request(`/public/${shop.slug}/t/${order.token}`));
  assert.equal(view.order.proposed_slot, next.starts_at);
  assert.equal(view.ticket.reservation.starts_at, slots[0].starts_at);
  await json(await h.request(`/public/${shop.slug}/t/${order.token}/proposal`, { accept: true }));
  view = await json(await h.request(`/public/${shop.slug}/t/${order.token}`));
  assert.equal(view.ticket.reservation.starts_at, next.starts_at);
  assert.equal(view.order.status, 'confirmee');
  assert.equal(view.order.proposed_slot, null);
  assert.equal((await h.request(`/public/${shop.slug}/t/${order.token}/proposal`, { accept: true })).status, 409);

  await json(await h.request(`${pro}/offers/${offer.id}`, { price_mad: 90 }, owner));
  const history = (await json(await h.request(`${pro}/offers/${offer.id}/history`, undefined, owner))).changes;
  assert.deepEqual([history[0].from.price_mad, history[0].to.price_mad], [80, 90]);

  const listed = (await json(await h.request(pro + '/offers', undefined, owner))).offers[0];
  assert.deepEqual(listed.stats, { views: 1, orders: 1, confirmed: 1, reviewClicks: 0 });

  await open();
  assert.equal((await h.request(`/public/${shop.slug}/offers/${offer.id}/report`, { reason: 'Prix trompeur' })).status, 201);
  assert.equal((await h.request('/admin/reports', undefined, await h.login('+212699887766'))).status, 403);
  const report = (await json(await h.request('/admin/reports', undefined, owner))).reports[0];
  await json(await h.request('/admin/reports/' + report.id, { action: 'hide', reason: 'Prix non conforme' }, owner));
  assert.equal((await json(await h.request(`/public/${shop.slug}/offers`))).offers.length, 0);
  assert.equal((await h.request(`/public/${shop.slug}/orders`, { offerId: offer.id, price_type: 'fixe', price_mad: 90,
    name: 'Ali', phone: '+212611223355', timing_choice: 'men_be3d' })).status, 404);
  await json(await h.request(`${pro}/offers/${offer.id}`, { active: true }, owner));
  assert.equal((await json(await h.request(`/public/${shop.slug}/offers`))).offers.length, 0);
});
