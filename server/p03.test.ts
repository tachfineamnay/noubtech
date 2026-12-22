import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import { one } from './db';
import { maintenance } from './jobs';

test('P03 Wajed : T10–T11 (dépôt direct/après Nouba, garde, code unique, limitation, dérogation et concurrence)', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login, settings } = h;

  const owner = await login(sampleOwner);
  const atelier = await json(await request('/shops', commerceFixture('Atelier P03', 'reparation', ['Poste 1']), owner), 201);
  const salon = await json(await request('/shops', {
    ...commerceFixture('Salon Hybride P03', 'coiffeur', ['Chaise 1']),
    settings: { opens: '00:00', closes: '23:59', days: [0, 1, 2, 3, 4, 5, 6], pickup_minutes: 60, reminder_minutes: 30, wajed_enabled: true },
  }, owner), 201);
  await request('/pro/' + atelier.slug + '/settings', { self_drop: true, pickup_minutes: 60, reminder_minutes: 30 }, owner).then(r => assert.equal(r.status, 204));

  const pubAtelier = await json(await request('/public/' + atelier.slug));
  const poste = pubAtelier.resources[0];
  const srvAtelier = pubAtelier.services[0];

  const pubSalon = await json(await request('/public/' + salon.slug));
  const chaise = pubSalon.resources[0];
  const srvSalon = pubSalon.services[0];

  await t.test('T10 : dépôt direct Wajed, champs métier, cycle complet, garde de dépôt et code à usage unique', async () => {
    // Champs métier requis
    assert.equal((await request('/public/' + atelier.slug + '/tickets', {
      name: 'Sans détail', serviceId: srvAtelier.id, resourceId: poste.id, detail: {},
    })).status, 400);

    const created = await json(await request('/public/' + atelier.slug + '/tickets', {
      name: 'Mehdi', serviceId: srvAtelier.id, resourceId: poste.id,
      detail: { device: 'MacBook Pro', issue: 'Batterie' },
    }), 201);

    // Code masqué tant que deposited
    const deposited = await json(await request('/public/' + atelier.slug + '/t/' + created.token));
    assert.equal(deposited.ticket.status, 'deposited');
    assert.equal(deposited.ticket.pickupCode, undefined);

    // Garde de dépôt : impossible d'annuler (client), de marquer absent (pro), ni d'expirer le lien
    assert.equal((await request('/public/' + atelier.slug + '/t/' + created.token, { action: 'cancel' })).status, 409);
    assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'absent', id: created.id }, owner)).status, 409);
    await db.query(`UPDATE tickets SET access_expires_at=now()-interval '2 days' WHERE id=$1`, [created.id]);
    assert.equal((await request('/public/' + atelier.slug + '/t/' + created.token)).status, 200);

    // Saut interdit deposited -> ready
    assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'ready', id: created.id }, owner)).status, 409);

    // Cycle canonique : deposited -> active -> soon (optionnel) -> ready -> picked_up
    assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'active', id: created.id }, owner)).status, 204);
    assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'soon', id: created.id }, owner)).status, 204);
    assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'ready', id: created.id }, owner)).status, 204);

    const readyEvent = await one(db, `SELECT id FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2 AND event_type='ticket.ready'`, [atelier.id, created.id]);
    assert.ok(readyEvent);
    const readyOutbox = await one(db, `SELECT id FROM ticket_outbox WHERE shop_id=$1 AND ticket_id=$2 AND event_type='ticket.ready'`, [atelier.id, created.id]);
    assert.ok(readyOutbox);

    const readyView = await json(await request('/public/' + atelier.slug + '/t/' + created.token));
    assert.match(readyView.ticket.pickupCode, /^\d{6}$/);

    // Retrait concurrent avec même expectedVersion => [204, 409]
    const [p1, p2] = await Promise.all([
      request('/pro/' + atelier.slug + '/actions', { action: 'picked_up', id: created.id, code: readyView.ticket.pickupCode, expectedVersion: readyView.ticket.version }, owner),
      request('/pro/' + atelier.slug + '/actions', { action: 'picked_up', id: created.id, code: readyView.ticket.pickupCode, expectedVersion: readyView.ticket.version }, owner),
    ]);
    assert.deepEqual([p1.status, p2.status].sort((a, b) => a - b), [204, 409]);

    // Usage unique : code effacé de la DB et horodaté pickup_used_at, événement ticket.completed écrit une seule fois
    const row = await one<{ pickup_digest: string | null; pickup_cipher: string | null; pickup_used_at: Date | null }>(
      db, 'SELECT pickup_digest, pickup_cipher, pickup_used_at FROM tickets WHERE id=$1', [created.id],
    );
    assert.equal(row?.pickup_digest, null);
    assert.equal(row?.pickup_cipher, null);
    assert.ok(row?.pickup_used_at);
    const completed = await db.query(`SELECT id FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2 AND event_type='ticket.completed'`, [atelier.id, created.id]);
    assert.equal(completed.rows.length, 1);
  });

  await t.test('T11 : dépôt après Nouba sur le même ticket unique et rappels de stagnation idempotents', async () => {
    const countBefore = (await one<{ count: number }>(db, 'SELECT count(*)::int AS count FROM tickets WHERE shop_id=$1', [salon.id]))!.count;
    const nouba = await json(await request('/pro/' + salon.slug + '/tickets', {
      name: 'Sanaa', serviceId: srvSalon.id, resourceId: chaise.id,
    }, owner), 201);

    // Conversion Nouba -> Wajed sur le MÊME ticket
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'deposit', id: nouba.id, detail: { note: 'Soin laissé en pose' },
    }, owner)).status, 204);

    const countAfter = (await one<{ count: number }>(db, 'SELECT count(*)::int AS count FROM tickets WHERE shop_id=$1', [salon.id]))!.count;
    assert.equal(countAfter, countBefore + 1, 'aucun second ticket ne doit être créé');

    // Le même lien public bascule en Wajed
    const view = await json(await request('/public/' + salon.slug + '/t/' + nouba.token));
    assert.equal(view.ticket.id, nouba.id);
    assert.equal(view.ticket.mode, 'wajed');
    assert.equal(view.ticket.status, 'deposited');

    // Impossible de marquer absent ou d'annuler un ticket converti en dépôt
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id: nouba.id }, owner)).status, 409);
    assert.equal((await request('/public/' + salon.slug + '/t/' + nouba.token, { action: 'cancel' })).status, 409);

    // Rappel de stagnation custody idempotent
    await db.query(`UPDATE tickets SET created_at=now()-interval '2 hours' WHERE id=$1`, [nouba.id]);
    await maintenance(db, settings);
    await maintenance(db, settings);
    const custodyReminders = await db.query(
      `SELECT id FROM ticket_outbox WHERE shop_id=$1 AND ticket_id=$2 AND idempotency_key=$3`,
      [salon.id, nouba.id, `ticket:${nouba.id}:stagnation:custody`],
    );
    assert.equal(custodyReminders.rows.length, 1);

    // Progression vers ready puis stagnation -> unclaimed (garde préservée, lien toujours 200)
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'active', id: nouba.id }, owner)).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'ready', id: nouba.id }, owner)).status, 204);
    await db.query(`UPDATE tickets SET ready_at=now()-interval '2 hours', access_expires_at=now()-interval '1 day' WHERE id=$1`, [nouba.id]);
    await maintenance(db, settings);
    await maintenance(db, settings);
    const afterMaint = await json(await request('/public/' + salon.slug + '/t/' + nouba.token));
    assert.equal(afterMaint.ticket.status, 'unclaimed');
    const readyReminders = await db.query(
      `SELECT id FROM ticket_outbox WHERE shop_id=$1 AND ticket_id=$2 AND idempotency_key=$3`,
      [salon.id, nouba.id, `ticket:${nouba.id}:stagnation:ready`],
    );
    assert.equal(readyReminders.rows.length, 1);
  });

  await t.test('sécurité du retrait : limitation persistante 5 essais (429) et dérogation pro motivée/auditée', async () => {
    // Invite an employee restricted to Poste 1 to verify override RBAC
    const empPhone = '+212655001122';
    const inv = await json(await request('/pro/' + atelier.slug + '/team/invite', {
      phone: empPhone, role: 'employee', permissions: {}, resource_id: poste.id,
    }, owner), 201);
    const empCookie = await login(empPhone);
    const invKey = new URL(inv.url).pathname.split('/').at(-1)!;
    await json(await request('/invitation/' + invKey, {}, empCookie));

    const dep = await json(await request('/public/' + atelier.slug + '/tickets', {
      name: 'Rachid', serviceId: srvAtelier.id, resourceId: poste.id,
      detail: { device: 'PC Dell', issue: 'Écran' },
    }), 201);
    assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'active', id: dep.id }, owner)).status, 204);
    assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'ready', id: dep.id }, owner)).status, 204);

    const depView = await json(await request('/public/' + atelier.slug + '/t/' + dep.token));
    const goodCode: string = depView.ticket.pickupCode;
    const wrongCode = goodCode === '000000' ? '000001' : '000000';

    // 4 essais faux => 400, 5ème essai faux => 429 (verrouillé 15 min)
    for (let i = 0; i < 4; i++) {
      assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'picked_up', id: dep.id, code: wrongCode }, owner)).status, 400);
    }
    assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'picked_up', id: dep.id, code: wrongCode }, owner)).status, 429);

    // Même le bon code est refusé tant que verrouillé (429)
    assert.equal((await request('/pro/' + atelier.slug + '/actions', { action: 'picked_up', id: dep.id, code: goodCode }, owner)).status, 429);

    // Dérogation refusée à l'employé (403)
    assert.equal((await request('/pro/' + atelier.slug + '/actions', {
      action: 'picked_up', id: dep.id, override: true, reason: 'Client connu code perdu',
    }, empCookie)).status, 403);

    // Dérogation refusée sans motif explicite (400)
    assert.equal((await request('/pro/' + atelier.slug + '/actions', {
      action: 'picked_up', id: dep.id, override: true, reason: 'non',
    }, owner)).status, 400);

    // Dérogation propriétaire motivée => 204 même si verrouillé, et auditée sans code brut
    const reason = 'Pièce d’identité vérifiée au comptoir';
    assert.equal((await request('/pro/' + atelier.slug + '/actions', {
      action: 'picked_up', id: dep.id, override: true, reason,
    }, owner)).status, 204);

    const ovEvent = await one<{ meta: Record<string, unknown> }>(
      db, `SELECT meta FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2 AND event_type='ticket.pickup_override'`,
      [atelier.id, dep.id],
    );
    assert.equal(ovEvent?.meta.reason, reason);
    assert(!JSON.stringify(ovEvent?.meta).includes(goodCode));

    const ovAudit = await one<{ action: string; meta: Record<string, unknown> }>(
      db, `SELECT action, meta FROM actions WHERE shop_id=$1 AND ticket_id=$2 AND action LIKE 'retrait dérogation%'`,
      [atelier.id, dep.id],
    );
    assert.ok(ovAudit);
    assert(!ovAudit.action.includes(goodCode));
    assert.equal(ovAudit.meta.override, true);
  });
});
