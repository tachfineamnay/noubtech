import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import { one } from './db';

test('P02 Nouba : T01–T09 (Daba, Men be3d, pause, FIFO hybride, retards/absences, compétences, ETA, 50 concurrents)', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login } = h;

  const owner = await login(sampleOwner);
  const salon = await json(await request('/shops', {
    ...commerceFixture('Salon Nouba P02', 'coiffeur', ['Chaise 1', 'Chaise 2']),
    services: [
      { name: 'Coupe', minutes: 25 },
      { name: 'Soin VIP', minutes: 40 },
    ],
    settings: {
      opens: '00:00',
      closes: '23:59',
      days: [0, 1, 2, 3, 4, 5, 6],
      slot_minutes: 60,
      capacity: 3,
      delay_positions: 2,
      max_delays: 1,
      absent_requeue_positions: 2,
      max_absences: 2,
      protect_slots: true,
    },
  }, owner), 201);

  const pub = await json(await request('/public/' + salon.slug));
  const chaise1 = pub.resources.find((r: { name: string }) => r.name === 'Chaise 1');
  const chaise2 = pub.resources.find((r: { name: string }) => r.name === 'Chaise 2');
  const coupe = pub.services.find((s: { name: string }) => s.name === 'Coupe');
  const soin = pub.services.find((s: { name: string }) => s.name === 'Soin VIP');

  const clearQueue = async () => {
    await db.query('DELETE FROM reservations WHERE shop_id=$1', [salon.id]);
    await db.query('DELETE FROM ticket_events WHERE shop_id=$1', [salon.id]);
    await db.query('DELETE FROM ticket_outbox WHERE shop_id=$1', [salon.id]);
    await db.query('DELETE FROM tickets WHERE shop_id=$1', [salon.id]);
    await request('/pro/' + salon.slug + '/state', { paused: false, closed: false }, owner);
  };

  await t.test('T01 : Daba, pause serveur et réservation Men be3d toujours disponible', async () => {
    await clearQueue();
    const daba = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Client Daba', serviceId: coupe.id, resourceId: chaise1.id,
    }), 201);
    assert.ok(daba.id);

    // Pause : Daba refusé (409), Men be3d toujours possible !
    assert.equal((await request('/pro/' + salon.slug + '/state', { paused: true, closed: false }, owner)).status, 204);
    assert.equal((await request('/public/' + salon.slug + '/tickets', {
      name: 'Daba Pendant Pause', serviceId: coupe.id, resourceId: chaise1.id,
    })).status, 409);

    const pausedPub = await json(await request('/public/' + salon.slug));
    assert.ok(pausedPub.slots.length > 0, 'les créneaux Men be3d doivent rester disponibles pendant une pause');
    assert.equal(pausedPub.timing.start, null);
    assert.equal(pausedPub.timing.reason, 'paused');

    const booking = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Réservation Pause', serviceId: coupe.id, resourceId: chaise1.id, slot: pausedPub.slots[0].starts_at,
    }), 201);
    assert.equal((await json(await request('/public/' + salon.slug + '/t/' + booking.token))).ticket.status, 'reserved');

    // Fermeture définitive (closed=true) : Daba et Men be3d bloqués (409)
    assert.equal((await request('/pro/' + salon.slug + '/state', { paused: false, closed: true }, owner)).status, 204);
    assert.equal((await request('/public/' + salon.slug + '/tickets', {
      name: 'Fermé', serviceId: coupe.id, resourceId: chaise1.id, slot: pausedPub.slots[0].starts_at,
    })).status, 409);
  });

  await t.test('T02 : réservation légère, capacité réelle et libération après annulation', async () => {
    await clearQueue();
    const snap = await json(await request('/public/' + salon.slug + `?resourceId=${chaise1.id}&serviceId=${coupe.id}`));
    const slotTime = snap.slots[0].starts_at;
    assert.equal(snap.slots[0].available, 3);

    const b1 = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'R1', serviceId: coupe.id, resourceId: chaise1.id, slot: slotTime,
    }), 201);
    const afterOne = await json(await request('/public/' + salon.slug + `?resourceId=${chaise1.id}&serviceId=${coupe.id}`));
    assert.equal(afterOne.slots.find((s: { starts_at: string }) => s.starts_at === slotTime).available, 2);

    assert.equal((await request('/public/' + salon.slug + '/t/' + b1.token, { action: 'cancel' })).status, 204);
    const afterCancel = await json(await request('/public/' + salon.slug + `?resourceId=${chaise1.id}&serviceId=${coupe.id}`));
    assert.equal(afterCancel.slots.find((s: { starts_at: string }) => s.starts_at === slotTime).available, 3);
  });

  await t.test('T03 : file hybride FIFO à priorité équivalente et priorité forcée', async () => {
    await clearQueue();
    const t1 = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'A', serviceId: coupe.id, resourceId: chaise1.id,
    }), 201);
    const t2 = await json(await request('/pro/' + salon.slug + '/tickets', {
      name: 'B (comptoir)', serviceId: coupe.id, resourceId: chaise1.id,
    }, owner), 201);
    const t3 = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'C', serviceId: coupe.id, resourceId: chaise1.id,
    }), 201);
    await request('/public/' + salon.slug + '/t/' + t1.token, { action: 'check-in' });
    await request('/public/' + salon.slug + '/t/' + t3.token, { action: 'check-in' });

    // Forcer priorité sur C -> passe devant A et B
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'priority', id: t3.id, reason: 'Client régulier pressé' }, owner)).status, 204);
    const board = await json(await request('/pro/' + salon.slug, undefined, owner));
    const ordered = board.tickets
      .filter((x: { resource_id: string }) => x.resource_id === chaise1.id)
      .map((x: { id: string }) => x.id);
    assert.deepEqual(ordered, [t3.id, t1.id, t2.id]);
  });

  await t.test('T04 : créneaux protégés à l’arrivée dans la fenêtre (et rejet hors fenêtre)', async () => {
    await clearQueue();
    const walkin = await json(await request('/pro/' + salon.slug + '/tickets', {
      name: 'Walk-in', serviceId: coupe.id, resourceId: chaise1.id,
    }, owner), 201);
    const snap = await json(await request('/public/' + salon.slug + `?resourceId=${chaise1.id}`));
    const res = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Réservé', serviceId: coupe.id, resourceId: chaise1.id, slot: snap.slots.at(-1).starts_at,
    }), 201);

    // Hors fenêtre de check-in -> 409
    assert.equal((await request('/public/' + salon.slug + '/t/' + res.token, { action: 'check-in' })).status, 409);

    // Dans la fenêtre -> check-in protégé (priority=true, passe devant le walk-in)
    await db.query(`UPDATE reservations SET starts_at=now()+interval '2 minutes', ends_at=now()+interval '62 minutes' WHERE ticket_id=$1`, [res.id]);
    assert.equal((await request('/public/' + salon.slug + '/t/' + res.token, { action: 'check-in' })).status, 204);

    const board = await json(await request('/pro/' + salon.slug, undefined, owner));
    const queue = board.tickets.filter((x: { resource_id: string }) => x.resource_id === chaise1.id);
    assert.equal(queue[0].id, res.id);
    assert.equal(queue[0].priority, true);
    assert.equal(queue[1].id, walkin.id);
  });

  await t.test('T05 : retard configurable avec repositionnement de 2 positions et limite max_delays', async () => {
    await clearQueue();
    const a = await json(await request('/pro/' + salon.slug + '/tickets', { name: 'A', serviceId: coupe.id, resourceId: chaise1.id }, owner), 201);
    const b = await json(await request('/pro/' + salon.slug + '/tickets', { name: 'B', serviceId: coupe.id, resourceId: chaise1.id }, owner), 201);
    const c = await json(await request('/pro/' + salon.slug + '/tickets', { name: 'C', serviceId: coupe.id, resourceId: chaise1.id }, owner), 201);

    // A signale retard -> recule derrière B et C
    assert.equal((await request('/public/' + salon.slug + '/t/' + a.token, { action: 'delay' })).status, 204);
    const board = await json(await request('/pro/' + salon.slug, undefined, owner));
    const order = board.tickets.filter((x: { resource_id: string }) => x.resource_id === chaise1.id).map((x: { id: string }) => x.id);
    assert.deepEqual(order, [b.id, c.id, a.id]);

    // Après check-in (retour present), un second retard dépasse max_delays=1 -> 409
    assert.equal((await request('/public/' + salon.slug + '/t/' + a.token, { action: 'check-in' })).status, 204);
    assert.equal((await request('/public/' + salon.slug + '/t/' + a.token, { action: 'delay' })).status, 409);
  });

  await t.test('T06 : absence configurable (1ère réinsérée, 2ème clôturée absent)', async () => {
    await clearQueue();
    const a = await json(await request('/pro/' + salon.slug + '/tickets', { name: 'A', serviceId: coupe.id, resourceId: chaise1.id }, owner), 201);
    const b = await json(await request('/pro/' + salon.slug + '/tickets', { name: 'B', serviceId: coupe.id, resourceId: chaise1.id }, owner), 201);
    const c = await json(await request('/pro/' + salon.slug + '/tickets', { name: 'C', serviceId: coupe.id, resourceId: chaise1.id }, owner), 201);

    // 1ère absence -> replacé en `late` derrière B et C
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id: a.id }, owner)).status, 204);
    const view1 = await json(await request('/public/' + salon.slug + '/t/' + a.token));
    assert.equal(view1.ticket.status, 'late');
    const board = await json(await request('/pro/' + salon.slug, undefined, owner));
    assert.deepEqual(
      board.tickets.filter((x: { resource_id: string }) => x.resource_id === chaise1.id).map((x: { id: string }) => x.id),
      [b.id, c.id, a.id],
    );

    // 2ème absence -> clôture définitive `absent`
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id: a.id }, owner)).status, 204);
    const view2 = await json(await request('/public/' + salon.slug + '/t/' + a.token));
    assert.equal(view2.ticket.status, 'absent');
  });

  await t.test('T07 : affectation selon service, compétence, disponibilité et préférence client', async () => {
    await clearQueue();
    // Chaise 2 réservée au Soin VIP, Chaise 1 disponible pour Coupe uniquement
    assert.equal((await request('/pro/' + salon.slug + '/catalog', {
      kind: 'resource', id: chaise1.id, name: 'Chaise 1', available: true, skills: [coupe.id],
    }, owner)).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/catalog', {
      kind: 'resource', id: chaise2.id, name: 'Chaise 2', available: true, skills: [soin.id],
    }, owner)).status, 204);

    // Préférence incompatible -> 409
    assert.equal((await request('/public/' + salon.slug + '/tickets', {
      name: 'Incompatible', serviceId: soin.id, resourceId: chaise1.id,
    })).status, 409);

    // Auto-affectation Soin VIP -> obligatoirement Chaise 2
    const autoSoin = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Auto VIP', serviceId: soin.id,
    }), 201);
    const autoView = await json(await request('/public/' + salon.slug + '/t/' + autoSoin.token));
    assert.equal(autoView.ticket.resource, 'Chaise 2');

    // Mise en pause de Chaise 2 -> plus de créneaux Soin VIP et rejet 409
    assert.equal((await request('/pro/' + salon.slug + '/catalog', {
      kind: 'resource', id: chaise2.id, name: 'Chaise 2', available: false, skills: [soin.id],
    }, owner)).status, 204);
    const snapSoin = await json(await request('/public/' + salon.slug + `?serviceId=${soin.id}`));
    assert.equal(snapSoin.slots.length, 0);
    assert.equal(snapSoin.timing.reliable, false);
    assert.equal(snapSoin.timing.reason, 'unavailable');
    assert.equal((await request('/public/' + salon.slug + '/tickets', {
      name: 'Bloqué VIP', serviceId: soin.id,
    })).status, 409);

    // Rétablissement complet des deux ressources pour T08/T09
    assert.equal((await request('/pro/' + salon.slug + '/catalog', {
      kind: 'resource', id: chaise1.id, name: 'Chaise 1', available: true, skills: null,
    }, owner)).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/catalog', {
      kind: 'resource', id: chaise2.id, name: 'Chaise 2', available: true, skills: null,
    }, owner)).status, 204);
  });

  await t.test('T08 : ETA honnête (présents/en route et inconnue si file bloquée)', async () => {
    await clearQueue();
    const p1 = await json(await request('/pro/' + salon.slug + '/tickets', { name: 'Présent', serviceId: coupe.id, resourceId: chaise1.id }, owner), 201);
    const r1 = await json(await request('/public/' + salon.slug + '/tickets', { name: 'En route', serviceId: coupe.id, resourceId: chaise1.id }), 201);
    const follower = await json(await request('/public/' + salon.slug + '/tickets', { name: 'Suiveur', serviceId: coupe.id, resourceId: chaise1.id }), 201);
    assert.ok(p1.id && r1.id);

    const view = await json(await request('/public/' + salon.slug + '/t/' + follower.token));
    assert.equal(view.ticket.timing.ahead, 2);
    assert.equal(view.ticket.timing.presentAhead, 1);
    assert.equal(view.ticket.timing.remoteAhead, 1);
    assert.equal(view.ticket.timing.reliable, true);
    assert.ok(Array.isArray(view.ticket.timing.start));

    // Simule un ticket actif bloqué depuis 3h -> ETA déclarée inconnue (stale)
    await request('/pro/' + salon.slug + '/actions', { action: 'next', resourceId: chaise1.id, activeId: null, candidateId: p1.id, confirm: false }, owner);
    await db.query(`UPDATE tickets SET started_at=now()-interval '3 hours' WHERE id=$1`, [p1.id]);
    const staleView = await json(await request('/public/' + salon.slug + '/t/' + follower.token));
    assert.equal(staleView.ticket.timing.reliable, false);
    assert.equal(staleView.ticket.timing.reason, 'stale');
    assert.equal(staleView.ticket.timing.start, null);
  });

  await t.test('T09 : 50 commandes concurrentes anti-surbooking, anti-double-affectation et index DB', async () => {
    await clearQueue();
    const snap = await json(await request('/public/' + salon.slug + `?resourceId=${chaise1.id}&serviceId=${coupe.id}`));
    const slotTime = snap.slots[0].starts_at;

    // 50 réservations concurrentes sur un créneau capacity=3 => exactement 3 succès (201) et 47 refus (409)
    // (exécutées via l'endpoint pro authentifié pour que les 50 atteignent la transaction PostgreSQL sans être coupées par le rate-limit IP public de 35/h)
    const bookingResults = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        request('/pro/' + salon.slug + '/tickets', {
          name: `Client ${i + 1}`,
          phone: `+212670${String(100000 + i).slice(-6)}`,
          serviceId: coupe.id,
          resourceId: chaise1.id,
          slot: slotTime,
          origin: 'remote',
          requestId: randomUUID(),
        }, owner),
      ),
    );
    const createdCount = bookingResults.filter(r => r.status === 201).length;
    const conflictCount = bookingResults.filter(r => r.status === 409).length;
    assert.equal(createdCount, 3, `attendu exactement 3 réservations acceptées, reçu ${createdCount}`);
    assert.equal(conflictCount, 47, `attendu exactement 47 conflits 409, reçu ${conflictCount}`);

    const dbCount = await one<{ count: number }>(
      db,
      `SELECT count(*)::int AS count FROM reservations WHERE shop_id=$1 AND resource_id=$2 AND starts_at=$3`,
      [salon.id, chaise1.id, slotTime],
    );
    assert.equal(dbCount?.count, 3);

    // 50 appels `next` concurrents sur une même ressource => exactement 1 succès (204) et 49 conflits (409)
    const c1 = await json(await request('/pro/' + salon.slug + '/tickets', { name: 'Candidat', serviceId: coupe.id, resourceId: chaise2.id }, owner), 201);
    const nextResults = await Promise.all(
      Array.from({ length: 50 }, () =>
        request('/pro/' + salon.slug + '/actions', {
          action: 'next', resourceId: chaise2.id, activeId: null, candidateId: c1.id, confirm: false,
        }, owner),
      ),
    );
    assert.equal(nextResults.filter(r => r.status === 204).length, 1);
    assert.equal(nextResults.filter(r => r.status === 409).length, 49);

    // Index unique DB interdit toute double affectation active même hors couche applicative
    await assert.rejects(
      db.query(
        `INSERT INTO tickets (id,shop_id,resource_id,service_id,mode,name,status,public_digest)
         VALUES ($1,$2,$3,$4,'nouba','Double Actif','active',$5)`,
        [randomUUID(), salon.id, chaise2.id, coupe.id, 'dup-active-' + randomUUID()],
      ),
      (err: unknown) => typeof err === 'object' && err !== null && 'code' in err && err.code === '23505',
    );
  });
});
