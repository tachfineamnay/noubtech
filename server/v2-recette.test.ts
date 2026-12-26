import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('T05 : deux dépôts sur le même numéro, rejoués vingt fois, sans doublon', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const shop = await json(await h.request('/shops', commerceFixture('Pressing T05', 'coiffeur', ['Poste']), owner), 201);
  assert.equal((await h.request(`/pro/${shop.slug}/settings`, { wajed_enabled: true }, owner)).status, 204);
  const serviceId = (await json(await h.request('/public/' + shop.slug))).services[0].id;
  const deposit = async (requestId: string) => (await json(await h.request(`/pro/${shop.slug}/tickets`,
    { name: 'Salma', phone: '0611000111', serviceId, mode: 'wajed', requestId, newJourney: true }, owner), 201)).id;

  const requests = [crypto.randomUUID(), crypto.randomUUID()];
  const first = [await deposit(requests[0]), await deposit(requests[1])];
  assert.notEqual(first[0], first[1]);
  const retries = await Promise.all(Array.from({ length: 20 }, (_, i) => deposit(requests[i % 2])));
  retries.forEach((id, i) => assert.equal(id, first[i % 2]));
  assert.equal((await h.db.query<{ count: number }>('SELECT count(*)::int AS count FROM tickets')).rows[0].count, 2);
});

test('T06 : les sept combinaisons Nouba, Wajed et Avis', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  for (let bits = 1; bits < 8; bits++) {
    const [nouba, wajed, avis] = [Boolean(bits & 1), Boolean(bits & 2), Boolean(bits & 4)];
    const label = `nouba=${nouba} wajed=${wajed} avis=${avis}`;
    const shop = await json(await h.request('/shops', commerceFixture('Combo ' + bits, 'coiffeur', ['P']), owner), 201);
    await h.db.query(`UPDATE shops SET google_review_url='https://g.page/r/combo/review' WHERE slug=$1`, [shop.slug]);
    assert.equal((await h.request(`/pro/${shop.slug}/settings`, { nouba_enabled: nouba, wajed_enabled: wajed, reviews_enabled: avis }, owner)).status, 204, label);
    const serviceId = (await json(await h.request('/public/' + shop.slug))).services[0].id;
    const create = async (mode: string) => (await h.request(`/pro/${shop.slug}/tickets`, { name: 'Ali', serviceId, mode }, owner)).status;
    assert.equal(await create('nouba'), nouba ? 201 : 409, label);
    assert.equal(await create('wajed'), wajed ? 201 : 409, label);
    assert.equal((await h.request(`/public/${shop.slug}/reviews`, {})).status, avis ? 201 : 404, label);
  }
});

test('T03 / R03 : le délai d’ouverture du check-in se règle par commerce', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const shop = await json(await h.request('/shops', commerceFixture('Salon R03', 'coiffeur', ['P']), owner), 201);
  const snap = await json(await h.request('/public/' + shop.slug));
  const booked = await json(await h.request(`/public/${shop.slug}/tickets`,
    { name: 'Réda', phone: '0611000222', serviceId: snap.services[0].id, resourceId: snap.resources[0].id, slot: snap.slots.at(-1).starts_at }), 201);
  await h.db.query(`UPDATE reservations SET starts_at=now()+interval '30 minutes', ends_at=now()+interval '90 minutes' WHERE ticket_id=$1`, [booked.id]);
  const checkIn = async () => (await h.request(`/public/${shop.slug}/t/${booked.token}`, { action: 'check-in' })).status;
  assert.equal(await checkIn(), 409);
  assert.equal((await h.request(`/pro/${shop.slug}/settings`, { checkin_minutes: 45 }, owner)).status, 204);
  assert.equal(await checkIn(), 204);
});
