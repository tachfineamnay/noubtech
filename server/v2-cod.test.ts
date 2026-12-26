import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('V2 COD : saisie, suivi client, livraison, avis vérifié, isolation et files non polluées', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const other = await h.login('+212699887766');
  const shop = await json(await h.request('/shops', commerceFixture('Boutique Sara', 'coiffeur', ['Stock']), owner), 201);
  await json(await h.request('/shops', commerceFixture('Autre', 'coiffeur', ['P']), other), 201);
  const pro = '/pro/' + shop.slug, pub = '/public/' + shop.slug;
  const order = { name: 'Sara', phone: '+212611223344', product: 'Caftan bleu', amount_mad: 450, city: 'Rabat', address: '12 rue des Orangers', requestId: '6b1f6f0e-8a1e-4c55-9d3e-6a0c2d7a1b01' };

  assert.equal((await h.request(pro + '/cod', order, owner)).status, 409);
  assert.equal((await h.request(pro + '/settings', { cod_enabled: true }, owner)).status, 204);
  const created = await json(await h.request(pro + '/cod', order, owner), 201);
  assert.equal((await json(await h.request(pro + '/cod', order, owner), 201)).id, created.id);
  assert.equal((await h.request(pro + '/cod', undefined, other)).status, 404);

  // Aucune trace dans la file, l'attente ni les statistiques.
  const board = await json(await h.request(pro, undefined, owner));
  assert.equal(board.tickets.length, 0);
  assert.equal((await json(await h.request(pub))).count, 0);
  assert.equal((await json(await h.request(pro + '/stats', undefined, owner))).days.length, 0);
  assert.equal((await h.request(pro + '/actions', { action: 'revoke', id: (await json(await h.request(pro + '/cod', undefined, owner))).orders[0].ticket_id }, owner)).status, 404);

  const token = new URL((await json(await h.request(`${pro}/cod/${created.id}/link`, {}, owner))).url).pathname.split('/').pop();
  const follow = () => h.request(`${pub}/t/${token}`).then(response => json(response));
  assert.equal((await follow()).cod.address, order.address);
  assert.equal((await h.request(`${pub}/t/${token}`, { action: 'cancel' })).status, 409);
  await json(await h.request(`${pub}/t/${token}/cod`, { action: 'update', address: '3 avenue Hassan II', city: 'Salé', phone: '+212622334455' }));
  // Un numéro saisi depuis le lien n'est pas vérifié : ni fidélité, ni SMS, ni récupération.
  assert.equal((await json(await h.request(`${pub}/t/${token}/loyalty`))).card, null);
  assert.deepEqual((await h.db.query(`SELECT phone_hash,consent FROM tickets WHERE mode='cod'`)).rows, [{ phone_hash: null, consent: false }]);
  await json(await h.request(`${pub}/t/${token}/cod`, { action: 'slot', slot: 'Demain après 17h' }));
  const listed = (await json(await h.request(pro + '/cod', undefined, owner))).orders[0];
  assert.deepEqual([listed.city, listed.delivery_slot, listed.phone, listed.origin], ['Salé', 'Demain après 17h', '+212622334455', 'manual']);

  assert.equal((await h.request(`${pro}/cod/${created.id}/status`, { status: 'livree' }, owner)).status, 409);
  for (const status of ['confirmee', 'preparation', 'expediee', 'livraison', 'livree'])
    await json(await h.request(`${pro}/cod/${created.id}/status`, { status }, owner));
  assert.equal((await h.request(`${pub}/t/${token}/cod`, { action: 'update', address: 'x', city: 'y', phone: '+212622334455' })).status, 409);
  assert.equal((await follow()).cod.canRate, true);
  await json(await h.request(`${pub}/t/${token}/cod`, { action: 'rate', rating: 5, comment: 'Parfait' }));
  assert.equal((await h.request(`${pub}/t/${token}/cod`, { action: 'rate', rating: 1 })).status, 409);
  const events = await h.db.query<{ event_type: string }>(`SELECT event_type FROM ticket_outbox WHERE event_type LIKE 'cod.%' ORDER BY created_at`);
  assert.deepEqual(events.rows.map(row => row.event_type), ['cod.recue', 'cod.confirmee', 'cod.preparation', 'cod.expediee', 'cod.livraison', 'cod.livree']);
});
