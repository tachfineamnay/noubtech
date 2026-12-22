import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { offerMode, orderLabel, orderSteps, priceLabel } from '../shared/offers';
import { commerceFixture, harness, json } from './harness';
import { dispatchIntentOnce, processOutboxOnce } from './notifications';

const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const plain = (value: string) => value.replace(/\s/g, ' ');

test('Prix, module et étapes d’une offre', () => {
  assert.equal(plain(priceLabel({ price_type: 'fixe', price_mad: 80 })), '80 MAD');
  assert.equal(plain(priceLabel({ price_type: 'a_partir_de', price_mad: 49.5 })), 'À partir de 49,5 MAD');
  assert.equal(priceLabel({ price_type: 'sur_devis', price_mad: null }), 'Sur devis');
  const both = { nouba_enabled: true, wajed_enabled: true, mode: 'nouba' as const };
  assert.deepEqual((['commander', 'reserver', 'deposer', 'devis'] as const).map(action => offerMode(both, action)), ['wajed', 'nouba', 'wajed', 'nouba']);
  const nouba = { ...both, wajed_enabled: false };
  assert.equal(offerMode(nouba, 'commander'), 'nouba');
  assert.equal(offerMode(nouba, 'deposer'), null);
  assert.deepEqual(orderSteps('wajed', 'commander'), ['Demande envoyée', 'Confirmée', 'En préparation', 'Prête', 'Récupérée']);
  assert.deepEqual(orderSteps('nouba', 'reserver'), ['Demande envoyée', 'Confirmée', 'En cours', 'Terminée']);
  assert.equal(orderLabel('requested', 'wajed', 'commander'), 'Demande envoyée');
  assert.equal(orderLabel('waiting', 'wajed', 'commander'), 'Confirmée');
  assert.equal(orderLabel('picked_up', 'wajed', 'commander'), 'Récupérée');
  assert.equal(orderLabel('done', 'nouba', 'reserver'), 'Terminée');
  assert.equal(orderLabel('cancelled', 'nouba', 'reserver'), 'Annulée');
});

test('Vitrine V1.1 : offres, commandes, permissions et avis', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login } = h;
  const owner = await login();
  // Les scénarios partagent une IP : le compteur est remis à zéro, sauf dans le test anti-spam.
  t.beforeEach(async () => { await db.query('DELETE FROM rate_windows'); });
  const make = async (name: string, template: string) => {
    const shop = await json(await request('/shops', commerceFixture(name, template), owner), 201);
    const snap = await json(await request('/public/' + shop.slug));
    return { id: shop.id, slug: shop.slug, pro: '/pro/' + shop.slug, pub: '/public/' + shop.slug, resourceId: snap.resources[0].id };
  };
  const salon = await make('Salon vitrine', 'coiffeur');
  const other = await make('Pressing vitrine', 'pressing');
  type Commerce = typeof salon;
  const coupe = { title: 'Coupe vitrine', kind: 'service', action: 'reserver', price_type: 'fixe', price_mad: 80, conditions: 'Annulation 2 h avant.', duration_minutes: 30 };
  const plat = { title: 'Plateau midi', kind: 'produit', action: 'commander', price_type: 'a_partir_de', price_mad: 45, conditions: 'Retrait sur place.' };
  const save = (shop: Commerce, offer: object, id?: string, cookie = owner) => request(shop.pro + '/offers', { action: 'save', id, offer }, cookie);
  const offers = async (shop: Commerce) => json(await request(shop.pro + '/offers', undefined, owner));
  const shown = async (shop: Commerce) => (await json(await request(shop.pub))).offers;
  let serial = 0;
  const order = async (shop: Commerce, offerId: string, extra: object = {}) => {
    const offer = (await offers(shop)).find(item => item.id === offerId);
    return request(shop.pub + '/orders', {
      offerId, offerVersion: offer.version, name: 'Sara', phone: '+2126800' + String(10000 + ++serial), ...extra,
    });
  };
  const view = async (shop: Commerce, id: string, cookie = owner) =>
    (await json(await request(shop.pro, undefined, cookie))).tickets.find((item: { id: string }) => item.id === id);
  const follow = async (shop: Commerce, token: string) => json(await request(`${shop.pub}/t/${token}`));
  const decide = async (shop: Commerce, id: string, body: object, cookie = owner) =>
    request(shop.pro + '/orders', { id, expectedVersion: (await view(shop, id)).version, ...body }, cookie);
  const act = (shop: Commerce, body: object) => request(shop.pro + '/actions', body, owner);
  const audit = async (shop: Commerce) => (await db.query<{ action: string; actor_id: string | null; meta: any }>(
    'SELECT action,actor_id,meta FROM actions WHERE shop_id=$1 ORDER BY created_at', [shop.id])).rows;
  const invite = async (shop: Commerce, phone: string, role: string, permissions: object = {}) => {
    const created = await json(await request(shop.pro + '/team/invite', { phone, role, permissions }, owner), 201);
    const cookie = await login(phone);
    await json(await request('/invitation/' + new URL(created.url).pathname.split('/').at(-1), {}, cookie));
    return cookie;
  };
  const coupeId = (await json(await save(salon, coupe))).id as string;
  const platId = (await json(await save(other, plat))).id as string;

  await t.test('patron et secrétaire gèrent, employé et lecture seule sont refusés', async () => {
    const secretary = await invite(salon, '+212633100001', 'secretary', { numbers: false });
    const id = (await json(await save(salon, { ...coupe, title: 'Par la secrétaire' }, undefined, secretary))).id;
    const receipt = await json(await order(salon, coupeId), 201);
    for (const [phone, role] of [['+212633100002', 'employee'], ['+212633100003', 'viewer']]) {
      const cookie = await invite(salon, phone, role, { numbers: true });
      assert.equal((await request(salon.pro + '/offers', undefined, cookie)).status, 403);
      assert.equal((await save(salon, coupe, undefined, cookie)).status, 403);
      assert.equal((await request(salon.pro + '/offers', { action: 'visibility', id, active: false }, cookie)).status, 403);
      assert.equal((await decide(salon, receipt.id, { action: 'confirm' }, cookie)).status, 403);
      assert.equal(await view(salon, receipt.id, cookie), undefined);
    }
    assert.equal((await request(salon.pro + '/offers')).status, 401);
    // Téléphone masqué selon le rôle.
    assert.match((await view(salon, receipt.id)).phone, /^\+212/);
    assert.equal((await view(salon, receipt.id, secretary)).phone, undefined);
    assert.equal((await decide(salon, receipt.id, { action: 'refuse', reason: 'Complet ce jour' }, secretary)).status, 204);
    await request(salon.pro + '/offers', { action: 'visibility', id, active: false }, owner);
  });

  await t.test('validation, duplication, ordre, photo et journal', async () => {
    assert.equal((await save(salon, { ...coupe, price_mad: null })).status, 400);
    assert.equal((await save(salon, { ...coupe, price_mad: -1 })).status, 400);
    assert.equal((await save(salon, { ...coupe, photo: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400);
    const quoted = (await json(await save(salon, { ...coupe, title: 'Mariage', action: 'devis', price_type: 'sur_devis', price_mad: 10, photo: pixel }))).id;
    const saved = (await offers(salon)).find(item => item.id === quoted);
    assert.equal(saved.price_mad, null);
    assert.equal(saved.has_photo, true);
    const image = await request(`${salon.pub}/offers/${quoted}/photo`);
    assert.equal(image.headers.get('content-type'), 'image/png');
    const copy = (await json(await request(salon.pro + '/offers', { action: 'duplicate', id: quoted }, owner))).id;
    const duplicated = (await offers(salon)).find(item => item.id === copy);
    assert.deepEqual([duplicated.title, duplicated.active, duplicated.has_photo], ['Mariage (copie)', false, true]);
    assert.equal((await request(`${salon.pub}/offers/${copy}/photo`)).status, 404);
    const ids = (await offers(salon)).map(item => item.id).reverse();
    await json(await request(salon.pro + '/offers', { action: 'reorder', ids }, owner));
    assert.deepEqual((await offers(salon)).map(item => item.id), ids);
    assert.equal((await request(salon.pro + '/offers', { action: 'reorder', ids: ids.slice(1) }, owner)).status, 409);
    await json(await save(salon, { ...coupe, title: 'Mariage', action: 'devis', price_type: 'fixe', price_mad: 900 }, quoted));
    assert.equal((await offers(salon)).find(item => item.id === quoted).has_photo, true);
    const entries = await audit(salon);
    const created = entries.find(entry => entry.action === 'offre créée · Mariage');
    assert.ok(created?.actor_id);
    const changed = entries.find(entry => entry.action === 'offre modifiée · Mariage');
    assert.deepEqual(changed?.meta.changes.price_mad, { from: null, to: 900 });
    assert.ok(entries.some(entry => entry.action.startsWith('offre masquée')));
  });

  await t.test('offre masquée invisible et impossible à commander', async () => {
    assert.ok((await shown(salon)).some(item => item.id === coupeId));
    await json(await request(salon.pro + '/offers', { action: 'visibility', id: coupeId, active: false }, owner));
    assert.ok(!(await shown(salon)).some(item => item.id === coupeId));
    assert.equal((await order(salon, coupeId)).status, 404);
    await json(await request(salon.pro + '/offers', { action: 'visibility', id: coupeId, active: true }, owner));
    // Module désactivé : l’offre disparaît de la page publique sans être modifiée.
    await db.query('UPDATE shops SET nouba_enabled=false,wajed_enabled=true WHERE id=$1', [salon.id]);
    assert.ok(!(await shown(salon)).some(item => item.id === coupeId));
    assert.equal((await order(salon, coupeId)).status, 409);
    await db.query('UPDATE shops SET nouba_enabled=true WHERE id=$1', [salon.id]);
  });

  await t.test('isolation entre commerces', async () => {
    const outsider = await login('+212633100009');
    assert.equal((await request(salon.pro + '/offers', undefined, outsider)).status, 404);
    assert.equal((await save(other, plat, coupeId)).status, 404);
    assert.equal((await request(other.pro + '/offers', { action: 'duplicate', id: coupeId }, owner)).status, 404);
    assert.equal((await request(other.pub + '/orders', { offerId: coupeId, offerVersion: 1, name: 'Sara', phone: '0680009999' })).status, 404);
    const receipt = await json(await order(salon, coupeId), 201);
    assert.equal((await request(other.pro + '/orders', { action: 'confirm', id: receipt.id, expectedVersion: 1 }, owner)).status, 404);
    assert.equal((await request(`${other.pub}/t/${receipt.token}`)).status, 404);
  });

  await t.test('Nouba : ticket lié, prix figé, confirmation puis avis automatique', async () => {
    assert.equal((await request(salon.pro + '/reviews/settings',
      { google: 'ChIJnoubtechTestingPlace', enabled: true, automatic: true, reminderMinutes: 120, reminderSms: false, startRating: null, startCount: null }, owner)).status, 204);
    const stale = (await offers(salon)).find(item => item.id === coupeId).version;
    const receipt = await json(await order(salon, coupeId, { note: 'Cheveux longs', consent: true }), 201);
    let ticket = await view(salon, receipt.id);
    assert.equal(ticket.mode, 'nouba');
    assert.equal(ticket.status, 'requested');
    assert.equal(ticket.order.note, 'Cheveux longs');
    // Une demande n’entre dans la file qu’après confirmation.
    assert.equal((await json(await request(salon.pub))).count, 0);
    assert.equal((await act(salon, { action: 'start', id: receipt.id })).status, 409);
    await json(await save(salon, { ...coupe, price_mad: 120, conditions: 'Nouvelles conditions' }, coupeId));
    assert.equal((await request(salon.pub + '/orders', { offerId: coupeId, offerVersion: stale, name: 'Nadia', phone: '0680009998' })).status, 409);
    const frozen = (await follow(salon, receipt.token)).ticket.order;
    assert.deepEqual([frozen.price_mad, frozen.conditions], [80, coupe.conditions]);
    await assert.rejects(db.query('UPDATE orders SET price_mad=1 WHERE ticket_id=$1', [receipt.id]), /figés/);

    assert.equal((await request(salon.pro + '/orders', { action: 'confirm', id: receipt.id, expectedVersion: 99 }, owner)).status, 409);
    assert.equal((await decide(salon, receipt.id, { action: 'confirm' })).status, 204);
    assert.equal((await decide(salon, receipt.id, { action: 'confirm' })).status, 409);
    ticket = await view(salon, receipt.id);
    assert.equal(ticket.status, 'route');
    assert.equal((await json(await request(salon.pub))).count, 1);
    assert.ok((await audit(salon)).some(entry => entry.action === 'commande confirmée' && entry.actor_id));

    // Aucun fournisseur configuré : le message est simulé ou bloqué, jamais annoncé comme envoyé.
    while (await processOutboxOnce(db, h.settings));
    for (let i = 0; i < 40 && await dispatchIntentOnce(db, h.settings); i++);
    const { message } = (await view(salon, receipt.id)).order;
    assert.ok(message);
    assert.ok(message.simulated || !['sent', 'delivered'].includes(message.state) || message.channel === 'web', JSON.stringify(message));
    assert.equal((await json(await request(salon.pub))).messagingReal, false);

    assert.equal((await request(`${salon.pub}/t/${receipt.token}`, { action: 'check-in' })).status, 204);
    assert.equal((await act(salon, { action: 'next', resourceId: ticket.resource_id, activeId: null, candidateId: receipt.id })).status, 204);
    assert.equal((await follow(salon, receipt.token)).review, null);
    assert.equal((await act(salon, { action: 'finish', id: receipt.id })).status, 204);
    const done = await follow(salon, receipt.token);
    assert.equal(done.ticket.status, 'done');
    assert.ok(done.review, 'la fin de commande déclenche Avis Daba');
    assert.match(JSON.stringify(done.review), /Coupe vitrine/);
  });

  await t.test('Nouba : créneau demandé, contre-proposition acceptée', async () => {
    const free = (await json(await request(salon.pub))).slots;
    const [first, second] = [free[4], free[8]];
    const receipt = await json(await order(salon, coupeId, { slot: first.starts_at, resourceId: first.resource_id }), 201);
    assert.equal((await request(`${salon.pub}/t/${receipt.token}`, { action: 'accept-slot', expectedVersion: 1 })).status, 409);
    assert.equal((await decide(salon, receipt.id, { action: 'propose', at: '2020-01-01T10:00:00Z' })).status, 400);
    assert.equal((await decide(salon, receipt.id, { action: 'propose', at: second.starts_at, resourceId: second.resource_id })).status, 204);
    // Le client doit répondre avant toute confirmation.
    assert.equal((await decide(salon, receipt.id, { action: 'confirm' })).status, 409);
    const seen = (await follow(salon, receipt.token)).ticket;
    assert.equal(Date.parse(seen.order.proposed_at), Date.parse(second.starts_at));
    assert.equal((await request(`${salon.pub}/t/${receipt.token}`, { action: 'accept-slot', expectedVersion: seen.version })).status, 204);
    const accepted = (await follow(salon, receipt.token)).ticket;
    assert.equal(accepted.status, 'reserved');
    assert.equal(Date.parse(accepted.reservation.starts_at), Date.parse(second.starts_at));
    assert.ok((await audit(salon)).some(entry => entry.action.startsWith('autre créneau proposé')));
  });

  await t.test('Wajed : refus motivé, annulation client, préparation, retrait et avis manuel', async () => {
    const refused = await json(await order(other, platId), 201);
    assert.equal((await decide(other, refused.id, { action: 'refuse', reason: ' ' })).status, 400);
    assert.equal((await decide(other, refused.id, { action: 'refuse', reason: 'Rupture de stock' })).status, 204);
    const closed = (await follow(other, refused.token)).ticket;
    assert.deepEqual([closed.status, closed.order.refusal_reason], ['cancelled', 'Rupture de stock']);
    assert.ok((await audit(other)).some(entry => entry.action === 'commande refusée · Rupture de stock' && entry.meta.reason === 'Rupture de stock'));

    const withdrawn = await json(await order(other, platId), 201);
    assert.equal((await request(`${other.pub}/t/${withdrawn.token}`, { action: 'cancel' })).status, 204);
    assert.equal((await follow(other, withdrawn.token)).ticket.status, 'cancelled');

    const receipt = await json(await order(other, platId), 201);
    assert.equal((await view(other, receipt.id)).mode, 'wajed');
    assert.equal((await decide(other, receipt.id, { action: 'confirm' })).status, 204);
    assert.equal((await follow(other, receipt.token)).ticket.status, 'waiting');
    assert.equal((await act(other, { action: 'active', id: receipt.id })).status, 204);
    // Préparation commencée : plus d’annulation possible.
    assert.equal((await request(`${other.pub}/t/${receipt.token}`, { action: 'cancel' })).status, 409);
    assert.equal((await decide(other, receipt.id, { action: 'refuse', reason: 'Trop tard' })).status, 409);
    assert.equal((await act(other, { action: 'ready', id: receipt.id })).status, 204);
    const { pickupCode } = (await follow(other, receipt.token)).ticket;
    assert.equal((await act(other, { action: 'picked_up', id: receipt.id, code: pickupCode })).status, 204);
    assert.equal((await follow(other, receipt.token)).review, null);
    assert.equal((await request(other.pro + '/reviews/settings',
      { google: 'ChIJnoubtechTestingPlace', enabled: true, automatic: false, reminderMinutes: 120, reminderSms: false, startRating: null, startCount: null }, owner)).status, 204);
    assert.equal((await request(other.pro + '/reviews', { ticketId: receipt.id, channel: 'link' }, owner)).status, 201);
  });

  await t.test('renvoi réseau idempotent, téléphone obligatoire et anti-spam', async () => {
    const requestId = randomUUID();
    const phone = '0680007777';
    const first = await json(await order(other, platId, { phone, requestId }), 201);
    const again = await json(await order(other, platId, { phone, requestId }), 201);
    assert.deepEqual(again, first);
    assert.equal((await db.query('SELECT 1 FROM orders WHERE ticket_id=$1', [first.id])).rows.length, 1);
    assert.equal((await order(other, platId, { phone })).status, 409);
    assert.equal((await order(other, platId, { phone: '' })).status, 400);
    assert.equal((await order(other, platId, { origin: 'counter' })).status, 400);
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) codes.push((await order(other, platId, { phone })).status);
    assert.equal(codes.at(-1), 429, 'cinq demandes par numéro et par jour');
    const byIp: number[] = [];
    for (let i = 0; i < 20; i++) byIp.push((await order(salon, coupeId, { name: '' + i, phone: '06810' + String(10000 + i) })).status);
    assert.equal(byIp.at(-1), 429, 'plafond par adresse IP');
  });
});
