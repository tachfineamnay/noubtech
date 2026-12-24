import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { bypassRls, one, setTenant, withTenant } from './db';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import { startJobs } from './jobs';

const denied = (error: { code?: string }) => error.code === '42501';

test('RLS effective sous noubtech_app et dernière place disputée par 50 créations', async t => {
  const h = await harness();
  t.after(h.close);
  const { appDb, request, login } = h;
  const owner = await login(sampleOwner);
  const other = await login('+212622000801');
  const a = await json(await request('/shops', commerceFixture('RLS A', 'coiffeur', ['Poste A']), owner), 201);
  const b = await json(await request('/shops', commerceFixture('RLS B', 'coiffeur', ['Poste B']), other), 201);

  await t.test('rôle sans privilège : ni superuser, ni BYPASSRLS, ni propriétaire, ni DDL', async () => {
    assert.deepEqual(await one(appDb, `SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname=current_user`),
      { rolname: 'noubtech_app', rolsuper: false, rolbypassrls: false });
    assert.equal((await one<{ count: number }>(appDb, `SELECT count(*)::int AS count FROM pg_tables
      WHERE schemaname=current_schema() AND tableowner=current_user`))!.count, 0);
    await assert.rejects(appDb.query('ALTER TABLE tickets DISABLE ROW LEVEL SECURITY'), denied);
    await assert.rejects(appDb.query('CREATE TABLE intrusion (id int)'), denied);
  });

  await t.test('sans contexte : 0 ligne sur chaque table tenant, écriture refusée', async () => {
    const { rows } = await appDb.query<{ name: string }>(`SELECT c.table_name AS name FROM information_schema.columns c
      WHERE c.table_schema=current_schema() AND c.column_name='shop_id'`);
    assert.ok(rows.length >= 21, `tables tenant vues : ${rows.length}`);
    for (const { name } of rows)
      assert.equal((await one<{ count: number }>(appDb, `SELECT count(*)::int AS count FROM ${name}`))!.count, 0, name);
    await assert.rejects(appDb.query('INSERT INTO resources (id,shop_id,name) VALUES ($1,$2,$3)', [randomUUID(), a.id, 'X']), denied);
  });

  await t.test('le commerce A ne lit ni n’écrit B, même sans filtre shop_id', async () => {
    await withTenant(appDb, a.id, async tx => {
      assert.deepEqual((await tx.query('SELECT name FROM resources')).rows, [{ name: 'Poste A' }]);
      assert.equal((await tx.query('SELECT 1 FROM resources WHERE shop_id=$1', [b.id])).rows.length, 0);
      assert.equal((await tx.query(`UPDATE resources SET name='Pirate' WHERE shop_id=$1 RETURNING id`, [b.id])).rows.length, 0);
      assert.equal((await tx.query('DELETE FROM members WHERE shop_id=$1 RETURNING user_id', [b.id])).rows.length, 0);
    });
    await assert.rejects(withTenant(appDb, a.id, tx =>
      tx.query('INSERT INTO resources (id,shop_id,name) VALUES ($1,$2,$3)', [randomUUID(), b.id, 'Pirate'])), denied);
    await assert.rejects(withTenant(appDb, a.id, tx => tx.query('UPDATE resources SET shop_id=$1', [b.id])), denied);
    await withTenant(appDb, b.id, async tx =>
      assert.deepEqual((await tx.query('SELECT name FROM resources')).rows, [{ name: 'Poste B' }]));
  });

  await t.test('contexte et bypass limités à leur transaction ; setTenant referme le bypass', async () => {
    const count = async (db: Parameters<typeof one>[0]) =>
      (await one<{ count: number }>(db, 'SELECT count(*)::int AS count FROM resources'))!.count;
    await bypassRls(appDb).transaction(async tx => {
      assert.equal(await count(tx), 2);
      await setTenant(tx, a.id);
      assert.equal(await count(tx), 1);
    });
    assert.deepEqual(await Promise.all(Array.from({ length: 20 }, () => count(appDb))), Array(20).fill(0));
  });

  await t.test('worker : traite les files de tous les commerces sous noubtech_app', async () => {
    for (const [shop, cookie] of [[a, owner], [b, other]] as const) {
      const data = await json(await request('/public/' + shop.slug));
      await json(await request(`/pro/${shop.slug}/tickets`, { name: 'File', resourceId: data.resources[0].id, serviceId: data.services[0].id }, cookie), 201);
    }
    let cycles = 0, failures = 0;
    const stop = startJobs(appDb, h.settings, () => { cycles++; });
    const down = () => { failures++; return Promise.reject(new Error('base indisponible')); };
    const stopDown = startJobs({ query: down, transaction: down }, h.settings, () => assert.fail('cycle en échec signalé sain'));
    try {
      const delivered = () => h.db.query(`SELECT DISTINCT shop_id FROM notification_intents WHERE state='delivered'`);
      for (let i = 0; i < 40 && (await delivered()).rows.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 250));
      assert.equal((await delivered()).rows.length, 2);
      for (let i = 0; i < 40 && !(cycles && failures); i++) await new Promise(resolve => setTimeout(resolve, 250));
      assert.ok(cycles && failures);
    } finally { stop(); stopDown(); }
  });

  await t.test('50 créations concurrentes sur la dernière place : une seule réservation', async () => {
    const data = await json(await request('/public/' + a.slug));
    const slot = data.slots.at(-1);
    assert.equal(slot.available, 1);
    const responses = await Promise.all(Array.from({ length: 50 }, (_, index) => request(`/pro/${a.slug}/tickets`, {
      name: `Client ${index}`, resourceId: slot.resource_id, serviceId: data.services[0].id, slot: slot.starts_at,
    }, owner)));
    assert.deepEqual(responses.map(item => item.status).sort(), [201, ...Array(49).fill(409)]);
    assert.equal((await one<{ count: number }>(h.db, 'SELECT count(*)::int AS count FROM reservations WHERE shop_id=$1', [a.id]))!.count, 1);
  });
});
