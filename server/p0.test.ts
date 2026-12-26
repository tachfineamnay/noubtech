import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import { one } from './db';

test('P0 : liens, modules, prix consenti, retrait Wajed, statuts', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login, settings } = h;
  const owner = await login(sampleOwner);
  const fixture = commerceFixture('Atelier P0', 'coiffeur', ['Chaise 1']);
  const shop = await json(await request('/shops', {
    ...fixture, settings: { ...fixture.settings, nouba_enabled: true, wajed_enabled: true },
  }, owner), 201);
  const pub = '/public/' + shop.slug;
  const pro = '/pro/' + shop.slug;
  const serviceId = (await json(await request(pub))).services[0].id;

  const offer = (action: string) => request(pro + '/offers', {
    title: 'Offre ' + action, kind: 'service', action, price_type: 'fixe', price_mad: 100,
  }, owner).then(response => json(response, 201));
  const booking = await offer('reserver');
  const drop = await offer('deposer');
  let seq = 0;
  const order = (offerId: string, extra: object = {}) => request(pub + '/orders', {
    offerId, name: 'Client', phone: '+2126220000' + String(10 + seq++), timing_choice: 'daba',
    price_type: 'fixe', price_mad: 100, ...extra,
  });
  const setStatus = (id: string, status: string, reason?: string) => request(pro + '/orders/' + id + '/status', { status, reason }, owner);
  const follow = async (token: string) => json(await request(pub + '/t/' + token));

  await t.test('récupération : l’ancien lien reste valide si aucun SMS ne peut partir', async () => {
    const make = (phone: string, consent: boolean) => request(pub + '/tickets', { name: 'Sara', phone, consent, serviceId, mode: 'nouba' }, owner)
      .then(response => json(response, 201));
    const recover = async (phone: string) => assert.equal((await request(pub + '/tickets/recover', { phone })).status, 202);
    const alive = async (token: string) => (await request(pub + '/t/' + token)).status;
    const silent = await make('+212661000001', false);
    const agreed = await make('+212661000002', true);
    settings.SMS_HTTP_URL = 'https://sms.invalid';
    await recover('+212661000001');
    assert.equal(await alive(silent.token), 200, 'sans consentement');
    delete settings.SMS_HTTP_URL;
    await recover('+212661000002');
    assert.equal(await alive(agreed.token), 200, 'sans fournisseur SMS');
    settings.SMS_HTTP_URL = 'https://sms.invalid';
    await db.query('UPDATE shops SET sms_balance=0 WHERE id=$1', [shop.id]);
    await recover('+212661000002');
    assert.equal(await alive(agreed.token), 200, 'sans crédit');
    await db.query('UPDATE shops SET sms_balance=5 WHERE id=$1', [shop.id]);
    await recover('+212661000002');
    assert.equal(await alive(agreed.token), 404, 'lien remplacé quand le SMS part');
  });

  await t.test('modules : désactivation refusée tant qu’un ticket est actif', async () => {
    const admin = (nouba_enabled: boolean) => request('/admin/shops/' + shop.slug + '/modules',
      { nouba_enabled, wajed_enabled: true, reviews_enabled: false, reason: 'test P0' }, owner);
    assert.equal((await admin(false)).status, 409);
    assert.equal((await request(pro + '/settings', { nouba_enabled: false }, owner)).status, 409);
    assert.equal((await request(pro + '/settings', { wajed_enabled: false }, owner)).status, 204, 'aucun dépôt actif');
    assert.equal((await request(pro + '/settings', { wajed_enabled: true }, owner)).status, 204);
    await db.query(`UPDATE tickets SET status='cancelled' WHERE shop_id=$1`, [shop.id]);
    assert.equal((await admin(false)).status, 204);
    assert.equal((await admin(true)).status, 204);
  });

  await t.test('prix consenti : la commande est refusée si le prix a changé ou manque', async () => {
    const stale = await order(booking.id, { price_mad: 80 });
    assert.equal((await json(stale, 409)).code, 'PRICE_CHANGED');
    assert.equal((await order(booking.id, { price_type: undefined })).status, 400);
    assert.equal((await one<{ n: number }>(db, 'SELECT count(*)::int AS n FROM vitrine_orders WHERE shop_id=$1', [shop.id]))!.n, 0);
  });

  await t.test('retrait Wajed : ni clôture sans code, ni annulation d’un dépôt en garde', async () => {
    const made = await json(await order(drop.id), 201);
    assert.equal((await setStatus(made.orderId, 'confirmee')).status, 200);
    assert.equal((await setStatus(made.orderId, 'en_cours')).status, 200);
    assert.equal((await setStatus(made.orderId, 'annulee', 'plus envie')).status, 409);
    assert.equal((await setStatus(made.orderId, 'terminee')).status, 409);
    assert.equal((await setStatus(made.orderId, 'prete')).status, 200);
    assert.equal((await setStatus(made.orderId, 'terminee')).status, 409);
    const ready = await follow(made.token);
    assert.equal(ready.ticket.status, 'ready');
    assert.equal((await request(pro + '/actions', { action: 'picked_up', id: made.id, code: ready.ticket.pickupCode }, owner)).status, 204);
    assert.equal((await follow(made.token)).order.status, 'terminee');

    const refused = await json(await order(drop.id), 201);
    assert.equal((await setStatus(refused.orderId, 'annulee', 'atelier complet')).status, 200, 'refus avant dépôt');
  });

  await t.test('statuts : la commande n’avance pas sans son ticket', async () => {
    const first = await json(await order(drop.id), 201);
    const second = await json(await order(drop.id), 201);
    assert.equal((await setStatus(first.orderId, 'confirmee')).status, 200);
    assert.equal((await setStatus(first.orderId, 'en_cours')).status, 200);
    assert.equal((await setStatus(second.orderId, 'confirmee')).status, 200);
    for (const status of ['en_cours', 'prete']) assert.equal((await setStatus(second.orderId, status)).status, 409, status);
    const view = await follow(second.token);
    assert.equal(view.order.status, 'confirmee');
    assert.equal(view.ticket.status, 'waiting');
  });
});
