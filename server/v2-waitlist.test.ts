import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('V2 Nouba digitale : inscription, position, notification dans l’ordre sans doublon, sortie de liste', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const shop = await json(await h.request('/shops', commerceFixture('Atelier Stock', 'coiffeur', ['P']), owner), 201);
  const pro = '/pro/' + shop.slug, pub = '/public/' + shop.slug;
  const offer = await json(await h.request(pro + '/offers', { title: 'Sac cuir', kind: 'produit', price_type: 'fixe', price_mad: 300, action: 'commander' }, owner), 201);
  assert.equal((await h.request(`${pub}/offers/${offer.id}/waitlist`, { name: 'A', phone: '+212611000001' })).status, 404);
  await json(await h.request(`${pro}/offers/${offer.id}`, { waitlist: 'restock' }, owner));
  assert.equal((await h.request(pub + '/orders', { offerId: offer.id, price_type: 'fixe', price_mad: 300, name: 'X', phone: '+212611000009' })).status, 409);

  const join = async (name: string, phone: string, consent: boolean) => json(await h.request(`${pub}/offers/${offer.id}/waitlist`, { name, phone, consent }), 201);
  const amal = await join('Amal', '+212611000001', true);
  const badr = await join('Badr', '+212611000002', false);
  const chama = await join('Chama', '+212611000003', true);
  assert.equal((await h.request(`${pub}/offers/${offer.id}/waitlist`, { name: 'Amal', phone: '+212611000001' })).status, 409);
  assert.equal(chama.position, 3);
  assert.equal((await h.request(`${pub}/waitlist/${badr.token}/leave`, {})).status, 204);
  assert.equal((await json(await h.request(`${pub}/waitlist/${chama.token}`))).position, 2);

  const first = await json(await h.request(`${pro}/offers/${offer.id}/waitlist/notify`, { count: 1 }, owner));
  assert.deepEqual([first.notified, first.sms], [1, 1]);
  assert.equal((await json(await h.request(`${pub}/waitlist/${amal.token}`))).state, 'notified');
  assert.equal((await json(await h.request(`${pub}/waitlist/${chama.token}`))).position, 1);
  await json(await h.request(`${pro}/offers/${offer.id}/waitlist/notify`, { count: 5 }, owner));
  const sent = await h.db.query<{ count: number }>(`SELECT count(*)::int AS count FROM notifications WHERE event='waitlist'`);
  assert.equal(sent.rows[0].count, 2);

  // Sans droit sur les numéros, une personne sans accord SMS reste dans la liste.
  const dina = await join('Dina', '+212611000004', false);
  await h.db.query(`UPDATE members SET role='secretary', permissions='{"numbers":false}'`);
  assert.equal((await json(await h.request(`${pro}/offers/${offer.id}/waitlist/notify`, { count: 5 }, owner))).notified, 0);
  assert.equal((await json(await h.request(`${pub}/waitlist/${dina.token}`))).state, 'waiting');
});
