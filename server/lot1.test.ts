import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('N05 / C09 : parcours distincts par numéro, idempotence, limite, publicité coupée', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login } = h;
  const owner = await login(sampleOwner);
  const shop = await json(await request('/shops', commerceFixture('Pressing Lot1', 'pressing'), owner), 201);
  const path = '/public/' + shop.slug;
  const snap = await json(await request(path));
  const phone = '+212661112233';
  const body = { name: 'Sara', phone, consent: true, mode: 'wajed', serviceId: snap.services[0].id, detail: { pieces: '2' } };
  const create = (extra: object) => request(path + '/tickets', { ...body, requestId: randomUUID(), ...extra });

  const requestId = randomUUID();
  const first = await json(await create({ requestId }), 201);
  for (let i = 0; i < 20; i++) assert.deepEqual(await json(await create({ requestId }), 201), first);

  const refused = await json(await create({}), 409);
  assert.equal(refused.code, 'ACTIVE_TICKET');
  assert.ok(!JSON.stringify(refused).includes(first.id));

  const second = await json(await create({ newJourney: true }), 201);
  assert.notEqual(second.token, first.token);
  for (let i = 0; i < 3; i++) await json(await create({ newJourney: true }), 201);
  assert.equal((await json(await create({ newJourney: true }), 409)).code, 'PHONE_LIMIT');
  const count = (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM tickets WHERE shop_id=$1', [shop.id])).rows[0].n;
  assert.equal(count, 5);

  // La récupération prépare un lien pour chaque parcours en cours.
  h.settings.SMS_HTTP_URL = 'https://sms.invalid';
  assert.equal((await request(path + '/tickets/recover', { phone })).status, 202);
  assert.equal((await request(path + '/t/' + first.token)).status, 404);
  assert.equal((await request(path + '/t/' + second.token)).status, 404);

  // C09 : ADS_ENABLED vaut 0 par défaut, les configurations sont conservées.
  await db.query('INSERT INTO advertisements VALUES ($1,true,$2,$3)', [shop.id, 'Promo', 'Texte']);
  assert.equal((await json(await request(path))).ad, null);
  const state = await json(await request('/pro/' + shop.slug + '/advertisement', undefined, owner));
  assert.equal(state.blocked, true);
  assert.equal(state.ad.title, 'Promo');
  assert.equal((await request('/pro/' + shop.slug + '/advertisement', { enabled: true, title: 'x', body: 'y' }, owner)).status, 403);
});
