import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('V2 fidélité et mise en avant : accord requis, récompense unique, référence non rejouable', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const shop = await json(await h.request('/shops', commerceFixture('Barbier Fidèle', 'coiffeur', ['P']), owner), 201);
  const other = await json(await h.request('/shops', commerceFixture('Autre Barbier', 'coiffeur', ['P']), owner), 201);
  const pro = '/pro/' + shop.slug;
  assert.equal((await h.request(pro + '/settings', { cod_enabled: true, loyalty_every: 2, loyalty_reward: 'Une coupe offerte' }, owner)).status, 204);

  const order = () => h.request(pro + '/cod', { name: 'Hicham', phone: '0611555666', product: 'Huile', amount_mad: 90, city: 'Rabat', address: '1 rue Oued', note: '', consent: false, requestId: crypto.randomUUID() }, owner);
  let link = '';
  for (let visit = 0; visit < 2; visit++) {
    const created = await json(await order(), 201);
    link = (await json(await h.request(`${pro}/cod/${created.id}/link`, {}, owner))).url;
    for (const status of ['confirmee', 'preparation', 'expediee', 'livraison', 'livree'])
      assert.ok((await h.request(`${pro}/cod/${created.id}/status`, { status }, owner)).ok);
  }
  const follow = `/public/${shop.slug}/t/${link.split('/').pop()}/loyalty`;
  let card = (await json(await h.request(follow))).card;
  assert.deepEqual([card.visits, card.available, card.consent], [2, 1, false]);

  await h.db.query(`UPDATE tickets SET created_at=now()-interval '40 days' WHERE shop_id=(SELECT id FROM shops WHERE slug=$1)`, [shop.slug]);
  let [client] = (await json(await h.request(pro + '/loyalty', undefined, owner))).clients;
  assert.equal(client.followUp, null);
  assert.equal((await h.request(follow, { consent: true })).status, 204);
  [client] = (await json(await h.request(pro + '/loyalty', undefined, owner))).clients;
  assert.match(client.followUp, /^https:\/\/wa\.me\/212611555666/);
  assert.equal((await h.request(pro + '/loyalty/redeem', { ticketId: client.ticketId }, owner)).status, 204);
  assert.equal((await h.request(pro + '/loyalty/redeem', { ticketId: client.ticketId }, owner)).status, 409);

  // STOP : le commerçant retire l'accord ; un retour de commande retire le passage.
  assert.equal((await h.request(pro + '/loyalty/unsubscribe', { ticketId: client.ticketId }, owner)).status, 204);
  assert.equal((await json(await h.request(pro + '/loyalty', undefined, owner))).clients[0].followUp, null);
  const [delivered] = (await json(await h.request(pro + '/cod', undefined, owner))).orders;
  assert.ok((await h.request(`${pro}/cod/${delivered.id}/status`, { status: 'retour' }, owner)).ok);
  assert.equal((await json(await h.request(follow))).card.visits, 1);

  const pack = { shop: shop.slug, days: 30, priceDh: 200, reference: 'VIR-2026-001' };
  const first = await json(await h.request('/admin/sponsorships', pack, owner), 201);
  assert.equal((await json(await h.request('/admin/sponsorships', pack, owner))).endsAt, first.endsAt);
  assert.equal((await h.request('/admin/sponsorships', { ...pack, shop: other.slug }, owner)).status, 409);
  const report = await json(await h.request('/admin/growth', undefined, owner));
  assert.equal(report.sponsorships.length, 1);
  assert.equal(report.cohorts.reduce((sum: number, row: any) => sum + row.installed, 0), 2);
});
