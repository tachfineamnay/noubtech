import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('V2 Qrib : zone verrouillée, classement, sponsorisé, demandes sans résultat et source de commande', async t => {
  const h = await harness();
  t.after(h.close);
  const owner = await h.login(sampleOwner);
  const make = async (name: string, lat: number, settings: object = {}) => {
    const shop = await json(await h.request('/shops', commerceFixture(name, 'coiffeur', ['P']), owner), 201);
    assert.equal((await h.request(`/pro/${shop.slug}/settings`, { district: 'Maârif', lat, lng: -7.63, qrib_visible: true, google_rating: 4.5, google_rating_count: 12, ...settings }, owner)).status, 204);
    const offer = await json(await h.request(`/pro/${shop.slug}/offers`, { title: 'Coupe homme', kind: 'service', category: 'Coiffure', price_type: 'fixe', price_mad: 60, action: 'commander' }, owner), 201);
    return { ...shop, offer };
  };
  const near = await make('Salon Proche', 33.58);
  const far = await make('Salon Loin', 33.70);
  const hidden = await make('Salon Privé', 33.58, { qrib_visible: false });
  const search = (extra = '') => h.request(`/qrib/search?city=Casablanca&district=Maârif&q=coupe&lat=33.58&lng=-7.63${extra}`);

  assert.equal((await search()).status, 404);
  const zones = (await json(await h.request('/admin/qrib', undefined, owner))).zones;
  assert.equal(zones[0].shops, 2);
  assert.equal((await h.request('/admin/qrib/zones', { city: 'Casablanca', district: 'Maârif', open: true }, owner)).status, 409);
  assert.equal((await h.request('/admin/qrib/zones', { city: 'Casablanca', district: 'Maârif', open: true, force: true }, owner)).status, 200);

  let found = await json(await search());
  assert.deepEqual(found.results.map((r: any) => r.slug), [near.slug, far.slug]);
  assert.ok(!found.results.some((r: any) => r.slug === hidden.slug));
  assert.ok(!JSON.stringify(found).includes('+212'));
  assert.equal((await json(await search('&maxKm=5'))).results.length, 1);
  assert.equal((await json(await search('&maxPrice=50'))).results.length, 0);
  await h.db.query(`UPDATE shops SET sponsored_until=now()+interval '1 day' WHERE slug=$1`, [far.slug]);
  found = await json(await search());
  assert.deepEqual([found.results[0].slug, found.results[0].sponsored], [far.slug, true]);
  await h.db.query('UPDATE shops SET paused=true WHERE slug=$1', [far.slug]);
  found = await json(await search());
  assert.deepEqual([found.results[0].slug, found.results[1].open, found.results[1].sponsored], [near.slug, false, false]);

  assert.equal((await h.request('/qrib/requests', { city: 'Casablanca', district: 'Maârif', q: 'plombier', phone: '0611000000' })).status, 201);
  assert.equal((await json(await h.request('/admin/qrib', undefined, owner))).requests[0].phone, '+212611000000');

  const order = await json(await h.request(`/public/${near.slug}/orders`, { offerId: near.offer.id, price_type: 'fixe', price_mad: 60,
    name: 'Yassine', phone: '+212611777888', timing_choice: 'daba', source: 'qrib' }), 201);
  assert.equal((await h.db.query<{ origin: string }>('SELECT origin FROM tickets WHERE id=$1', [order.id])).rows[0].origin, 'qrib');
});
