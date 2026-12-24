import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import { one } from './db';
import { dispatchOne } from './sms';
import { decrypt } from './model';
import { templateVersion, isTransitionAllowed } from '../shared/templates';

test('P01 ticket universel : états canoniques, présence, templates, concurrence, replay, récupération et Avis Daba', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login, settings } = h;

  const owner = await login(sampleOwner);
  const salon = await json(await request('/shops', commerceFixture('Salon P01', 'coiffeur', ['Chaise 1']), owner), 201);
  const sav = await json(await request('/shops', commerceFixture('Atelier SAV P01', 'reparation', ['Poste 1']), owner), 201);

  await request('/pro/' + sav.slug + '/settings', { self_drop: true }, owner).then(r => assert.equal(r.status, 204));
  await db.query('UPDATE shops SET reviews_enabled=true, reviews_automatic=true, google_review_url=$2 WHERE id=$1', [
    salon.id,
    'https://g.page/r/salon-p01/review',
  ]);
  await db.query('UPDATE shops SET reviews_enabled=true, reviews_automatic=true, google_review_url=$2 WHERE id=$1', [
    sav.id,
    'https://g.page/r/sav-p01/review',
  ]);

  const pubSalon = await json(await request('/public/' + salon.slug));
  const pubSav = await json(await request('/public/' + sav.slug));
  const chaise = pubSalon.resources[0];
  const serviceSalon = pubSalon.services[0];
  const poste = pubSav.resources[0];
  const serviceSav = pubSav.services[0];

  await t.test('transitions canoniques autorisées et interdites (Nouba et Wajed)', async () => {
    assert.equal(isTransitionAllowed('nouba', 'done', 'active'), false);
    assert.equal(isTransitionAllowed('nouba', 'cancelled', 'present'), false);
    assert.equal(isTransitionAllowed('nouba', 'absent', 'active'), false);
    assert.equal(isTransitionAllowed('nouba', 'active', 'late'), false);
    assert.equal(isTransitionAllowed('wajed', 'deposited', 'ready'), false);
    assert.equal(isTransitionAllowed('wajed', 'picked_up', 'ready'), false);
    assert.equal(isTransitionAllowed('wajed', 'ready', 'active'), false);
    assert.equal(isTransitionAllowed('nouba', 'route', 'present'), true);
    assert.equal(isTransitionAllowed('wajed', 'deposited', 'waiting'), true);

    const t1 = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Nadia', serviceId: serviceSalon.id, resourceId: chaise.id, origin: 'onsite_qr',
    }), 201);
    const pub1 = await json(await request('/public/' + salon.slug + '/t/' + t1.token));
    assert.equal(pub1.ticket.status, 'route');
    assert.equal(pub1.ticket.presence, 'remote');
    assert.equal(pub1.ticket.origin, 'onsite_qr');
    assert.equal(pub1.ticket.templateId, 'coiffeur');
    assert.equal(pub1.ticket.templateVersion, templateVersion('coiffeur'));
    assert.equal(pub1.ticket.version, 1);

    // Cancel -> check-in forbidden (409)
    assert.equal((await request('/public/' + salon.slug + '/t/' + t1.token, { action: 'cancel', expectedVersion: 1 })).status, 204);
    assert.equal((await request('/public/' + salon.slug + '/t/' + t1.token, { action: 'check-in' })).status, 409);
    // Staff cannot resurrect cancelled ticket as absent/present
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id: t1.id }, owner)).status, 409);
    // Presence update on terminal ticket rejected (409)
    assert.equal((await request('/public/' + salon.slug + '/t/' + t1.token, { action: 'presence', presence: 'on_site' })).status, 409);

    // Wajed invalid jump deposited -> ready rejected (409)
    const w1 = await json(await request('/public/' + sav.slug + '/tickets', {
      name: 'Karim', serviceId: serviceSav.id, resourceId: poste.id, detail: { device: 'iPhone 13', issue: 'Écran cassé' },
    }), 201);
    assert.equal((await request('/pro/' + sav.slug + '/actions', { action: 'ready', id: w1.id }, owner)).status, 409);
    assert.equal((await request('/pro/' + sav.slug + '/actions', { action: 'waiting', id: w1.id }, owner)).status, 204);
    assert.equal((await request('/pro/' + sav.slug + '/actions', { action: 'active', id: w1.id }, owner)).status, 204);
    assert.equal((await request('/pro/' + sav.slug + '/actions', { action: 'ready', id: w1.id }, owner)).status, 204);
    // ready -> active forbidden
    assert.equal((await request('/pro/' + sav.slug + '/actions', { action: 'active', id: w1.id }, owner)).status, 409);
  });

  await t.test('présence indépendante sans altération du statut et journalisation', async () => {
    const receipt = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Omar', serviceId: serviceSalon.id, resourceId: chaise.id,
    }), 201);
    const before = await json(await request('/public/' + salon.slug + '/t/' + receipt.token));
    assert.equal(before.ticket.status, 'route');
    assert.equal(before.ticket.presence, 'remote');

    // Client signals delayed presence without changing lifecycle status
    assert.equal((await request('/public/' + salon.slug + '/t/' + receipt.token, {
      action: 'presence', presence: 'delayed', expectedVersion: before.ticket.version,
    })).status, 204);
    const mid = await json(await request('/public/' + salon.slug + '/t/' + receipt.token));
    assert.equal(mid.ticket.status, 'route');
    assert.equal(mid.ticket.presence, 'delayed');
    assert.equal(mid.ticket.version, before.ticket.version + 1);

    // Staff signals on_site presence independently
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'presence', id: receipt.id, presence: 'on_site', expectedVersion: mid.ticket.version,
    }, owner)).status, 204);
    const after = await json(await request('/public/' + salon.slug + '/t/' + receipt.token));
    assert.equal(after.ticket.status, 'route');
    assert.equal(after.ticket.presence, 'on_site');
    assert.equal(after.ticket.version, mid.ticket.version + 1);

    const { rows: events } = await db.query<{ event_type: string; from_presence: string | null; to_presence: string | null }>(
      `SELECT event_type, from_presence, to_presence FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2 ORDER BY id`,
      [salon.id, receipt.id],
    );
    assert.ok(events.some(e => e.event_type === 'ticket.presence_changed' && e.from_presence === 'remote' && e.to_presence === 'delayed'));
    assert.ok(events.some(e => e.event_type === 'ticket.presence_changed' && e.from_presence === 'delayed' && e.to_presence === 'on_site'));

    const { rows: outbox } = await db.query<{ event_type: string }>(
      `SELECT event_type FROM ticket_outbox WHERE shop_id=$1 AND ticket_id=$2 ORDER BY created_at`,
      [salon.id, receipt.id],
    );
    assert.ok(outbox.some(o => o.event_type === 'ticket.presence_changed'));

    // Cleanup for next subtests
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id: receipt.id }, owner)).status, 204);
  });

  await t.test('snapshot versionné du template insensible aux changements ultérieurs', async () => {
    const receipt = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Imane', serviceId: serviceSalon.id, resourceId: chaise.id,
    }), 201);
    const created = await json(await request('/public/' + salon.slug + '/t/' + receipt.token));
    assert.equal(created.ticket.templateId, 'coiffeur');
    assert.equal(created.ticket.templateVersion, templateVersion('coiffeur'));

    // Simulate shop changing template after ticket creation
    await db.query(`UPDATE shops SET template='lavage' WHERE id=$1`, [salon.id]);
    const reloaded = await json(await request('/public/' + salon.slug + '/t/' + receipt.token));
    assert.equal(reloaded.ticket.templateId, 'coiffeur');
    assert.equal(reloaded.ticket.templateVersion, templateVersion('coiffeur'));

    await db.query(`UPDATE shops SET template='coiffeur' WHERE id=$1`, [salon.id]);
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id: receipt.id }, owner)).status, 204);
  });

  await t.test('contrôle de version optimiste (expectedVersion) et concurrence', async () => {
    const receipt = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Samir', serviceId: serviceSalon.id, resourceId: chaise.id,
    }), 201);

    // Stale expectedVersion rejected (409)
    assert.equal((await request('/public/' + salon.slug + '/t/' + receipt.token, {
      action: 'delay', expectedVersion: 99,
    })).status, 409);
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'presence', id: receipt.id, presence: 'delayed', expectedVersion: 99,
    }, owner)).status, 409);
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'priority', id: receipt.id, reason: 'Urgence client', expectedVersion: 99,
    }, owner)).status, 409);

    // Two concurrent link renewals with same expectedVersion => [200, 409]
    const [r1, r2] = await Promise.all([
      request('/pro/' + salon.slug + '/actions', { action: 'renew', id: receipt.id, expectedVersion: 1 }, owner),
      request('/pro/' + salon.slug + '/actions', { action: 'renew', id: receipt.id, expectedVersion: 1 }, owner),
    ]);
    assert.deepEqual([r1.status, r2.status].sort((a, b) => a - b), [200, 409]);

    const winner = r1.status === 200 ? await json(r1) : await json(r2);
    // Priority with valid version succeeds and appends event/outbox
    const afterRenew = await json(await request('/public/' + salon.slug + '/t/' + winner.token));
    assert.equal(afterRenew.ticket.version, 2);
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'priority', id: receipt.id, reason: 'Client prioritaire', expectedVersion: 2,
    }, owner)).status, 204);
    const prioEvent = await one<{ event_type: string }>(
      db,
      `SELECT event_type FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2 AND version=3`,
      [salon.id, receipt.id],
    );
    assert.equal(prioEvent?.event_type, 'ticket.prioritized');

    // Concurrent cancel vs delay on same expectedVersion => [204, 409]
    const [c1, c2] = await Promise.all([
      request('/public/' + salon.slug + '/t/' + winner.token, { action: 'cancel', expectedVersion: 3 }),
      request('/public/' + salon.slug + '/t/' + winner.token, { action: 'delay', expectedVersion: 3 }),
    ]);
    assert.deepEqual([c1.status, c2.status].sort((a, b) => a - b), [204, 409]);
  });

  await t.test('idempotence requestId, déduplication téléphone actif et contrainte DB 23505', async () => {
    const requestId = randomUUID();
    const phone = '+212680222333';
    const first = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Yassine', phone, serviceId: serviceSalon.id, resourceId: chaise.id, requestId, origin: 'onsite_qr',
    }), 201);
    const replay = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Yassine', phone, serviceId: serviceSalon.id, resourceId: chaise.id, requestId, origin: 'onsite_qr',
    }), 201);
    assert.equal(replay.id, first.id);
    assert.equal(replay.token, first.token);

    // Same phone, different requestId while active => 409
    assert.equal((await request('/public/' + salon.slug + '/tickets', {
      name: 'Yassine Bis', phone, serviceId: serviceSalon.id, resourceId: chaise.id, requestId: randomUUID(),
    })).status, 409);

    // Direct DB insert violates partial unique index (23505)
    const row = await one<{ phone_hash: string }>(db, 'SELECT phone_hash FROM tickets WHERE id=$1', [first.id]);
    assert.ok(row?.phone_hash);
    await assert.rejects(
      db.query(
        `INSERT INTO tickets (id,shop_id,resource_id,service_id,mode,name,phone_hash,status,public_digest)
         VALUES ($1,$2,$3,$4,'nouba','Doublon',$5,'present',$6)`,
        [randomUUID(), salon.id, chaise.id, serviceSalon.id, row!.phone_hash, 'dup-' + randomUUID()],
      ),
      (err: unknown) => typeof err === 'object' && err !== null && 'code' in err && err.code === '23505',
    );

    // Count events for created ticket — no duplicates from replay
    const eventCount = await one<{ count: number }>(
      db,
      `SELECT count(*)::int AS count FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2`,
      [salon.id, first.id],
    );
    assert.equal(eventCount?.count, 1);

    // After closing ticket, a new ticket with the same phone is allowed
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id: first.id }, owner)).status, 204);
    const second = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Yassine Retour', phone, serviceId: serviceSalon.id, resourceId: chaise.id,
    }), 201);
    assert.notEqual(second.id, first.id);
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id: second.id }, owner)).status, 204);
  });

  await t.test('identification progressive (sur place vs à distance)', async () => {
    // On-site QR & counter without phone => 201
    const qrNoPhone = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'WalkIn QR', serviceId: serviceSalon.id, resourceId: chaise.id, origin: 'onsite_qr',
    }), 201);
    const counterNoPhone = await json(await request('/pro/' + salon.slug + '/tickets', {
      name: 'WalkIn Comptoir', serviceId: serviceSalon.id, resourceId: chaise.id, origin: 'counter',
    }, owner), 201);

    // Remote origins without phone => 400
    for (const origin of ['remote', 'whatsapp', 'instagram'] as const) {
      const res = await request('/public/' + salon.slug + '/tickets', {
        name: 'Client Distant', serviceId: serviceSalon.id, resourceId: chaise.id, origin,
      });
      assert.equal(res.status, 400, `attendu 400 pour origin=${origin} sans téléphone`);
    }

    // Remote origin with phone => 201
    const waTicket = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Client WA', phone: '+212680333444', serviceId: serviceSalon.id, resourceId: chaise.id, origin: 'whatsapp',
    }), 201);
    const waView = await json(await request('/public/' + salon.slug + '/t/' + waTicket.token));
    assert.equal(waView.ticket.origin, 'whatsapp');
    assert.equal(waView.ticket.presence, 'remote');

    for (const id of [qrNoPhone.id, counterNoPhone.id, waTicket.id]) {
      assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id }, owner)).status, 204);
    }
  });

  await t.test('liens opaques révocables, expiration 410 et récupération sécurisée anti-énumération + SMS répété', async () => {
    const phone = '+212680444555';
    const requestId = randomUUID();
    const created = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Fatima', phone, consent: true, serviceId: serviceSalon.id, resourceId: chaise.id, requestId, origin: 'remote',
    }), 201);

    // Expiry returns 410
    await db.query(`UPDATE tickets SET access_expires_at=now()-interval '1 minute' WHERE id=$1`, [created.id]);
    assert.equal((await request('/public/' + salon.slug + '/t/' + created.token)).status, 410);
    await db.query(`UPDATE tickets SET access_expires_at=now()+interval '7 days' WHERE id=$1`, [created.id]);
    assert.equal((await request('/public/' + salon.slug + '/t/' + created.token)).status, 200);

    // Revoke invalidates token (404) and clears ticket_requests replay
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'revoke', id: created.id }, owner)).status, 204);
    assert.equal((await request('/public/' + salon.slug + '/t/' + created.token)).status, 404);
    const replayRow = await one(db, `SELECT ticket_id FROM ticket_requests WHERE shop_id=$1 AND request_id=$2`, [salon.id, requestId]);
    assert.equal(replayRow, undefined);

    // Anti-enumeration: identical 202 response for unknown vs existing phone
    const unknownRes = await request('/public/' + salon.slug + '/tickets/recover', { phone: '+212699999999' });
    const knownRes = await request('/public/' + salon.slug + '/tickets/recover', { phone });
    assert.equal(unknownRes.status, 202);
    assert.equal(knownRes.status, 202);
    assert.deepEqual(await unknownRes.json(), await knownRes.json());

    // Trigger a second recovery before dispatch: old pending recovery SMS must be disabled, new one must decrypt cleanly!
    const knownRes2 = await request('/public/' + salon.slug + '/tickets/recover', { phone });
    assert.equal(knownRes2.status, 202);

    const { rows: recoveryNotifs } = await db.query<{ id: string; event: string; state: string; body_cipher: string }>(
      `SELECT id, event, state, body_cipher FROM notifications WHERE shop_id=$1 AND ticket_id=$2 AND event LIKE 'link_recovery%' ORDER BY created_at`,
      [salon.id, created.id],
    );
    assert.equal(recoveryNotifs.length, 2);
    assert.equal(recoveryNotifs[0].state, 'disabled');
    assert.equal(recoveryNotifs[1].state, 'pending');

    // Dispatch latest recovery SMS and extract new link; confirm AAD decryption and sms_balance deduction work
    const sentMessages: { to: string; message: string; idempotencyKey: string }[] = [];
    const send = async (msg: { to: string; message: string; idempotencyKey: string }) => {
      sentMessages.push(msg);
      return { accepted: true, id: 'sms-' + randomUUID() };
    };
    const balanceBefore = (await one<{ sms_balance: number }>(db, 'SELECT sms_balance FROM shops WHERE id=$1', [salon.id]))!.sms_balance;
    // Drain any approaching/pending notifications and find our link_recovery message
    for (let i = 0; i < 10; i++) {
      if (!(await dispatchOne(db, settings, send))) break;
    }
    const recoveryMsg = sentMessages.find(m => m.message.includes('Nouveau lien de suivi'));
    assert.ok(recoveryMsg, 'le SMS de récupération doit être envoyé');
    assert.equal(recoveryMsg.to, phone);
    const match = recoveryMsg.message.match(/\/t\/([A-Za-z0-9_-]+)/);
    assert.ok(match, 'le SMS doit contenir un lien /t/<token>');
    const recoveredToken = match[1];
    assert.notEqual(recoveredToken, created.token);
    assert.equal((await request('/public/' + salon.slug + '/t/' + recoveredToken)).status, 200);

    // Repeat recovery AFTER first SMS was sent (exercises sms_movements reference uniqueness + fresh AAD)
    assert.equal((await request('/public/' + salon.slug + '/tickets/recover', { phone })).status, 202);
    assert.equal(await dispatchOne(db, settings, send), true);
    const latestRecoveryMsg = sentMessages.filter(m => m.message.includes('Nouveau lien de suivi')).at(-1)!;
    const latestToken = latestRecoveryMsg.message.match(/\/t\/([A-Za-z0-9_-]+)/)![1];
    assert.notEqual(latestToken, recoveredToken);
    assert.equal((await request('/public/' + salon.slug + '/t/' + recoveredToken)).status, 404);
    assert.equal((await request('/public/' + salon.slug + '/t/' + latestToken)).status, 200);
    const balanceAfter = (await one<{ sms_balance: number }>(db, 'SELECT sms_balance FROM shops WHERE id=$1', [salon.id]))!.sms_balance;
    assert.ok(balanceAfter < balanceBefore);

    // Confidentiality: public response never exposes phone_cipher, phone_hash, actor_id, or raw phone
    const pubPayload = await json(await request('/public/' + salon.slug + '/t/' + latestToken));
    const serialized = JSON.stringify(pubPayload);
    assert(!serialized.includes(phone));
    assert(!serialized.includes('phone_cipher'));
    assert(!serialized.includes('phone_hash'));
    assert(!serialized.includes('actor_id'));
    assert.equal(decrypt(settings, (await one<{ body_cipher: string }>(db, `SELECT body_cipher FROM notifications WHERE id=$1`, [recoveryNotifs[1].id]))!.body_cipher, `sms:${recoveryNotifs[1].id}`).includes(salon.name), true);

    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'absent', id: created.id }, owner)).status, 204);
  });

  await t.test('continuité ticket unique Nouba -> Avis Daba, immuabilité ticket_events et RLS', async () => {
    const phone = '+212680555666';
    const created = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Hicham', phone, consent: true, serviceId: serviceSalon.id, resourceId: chaise.id, origin: 'counter',
    }), 201);
    assert.equal((await request('/public/' + salon.slug + '/t/' + created.token, { action: 'check-in' })).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'next', resourceId: chaise.id, activeId: null, candidateId: created.id, confirm: false,
    }, owner)).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'finish', id: created.id }, owner)).status, 204);

    // Same ticket carries automatic Avis Daba review & event/outbox with zero PII
    const pubDone = await json(await request('/public/' + salon.slug + '/t/' + created.token));
    assert.equal(pubDone.ticket.id, created.id);
    assert.equal(pubDone.ticket.status, 'done');
    assert.ok(pubDone.review, 'la demande Avis Daba doit être rattachée au même ticket');
    assert.ok(new Date(pubDone.ticket.accessExpiresAt).getTime() > Date.now() + 6 * 86400_000);

    const reviewEvent = await one<{ event_type: string; meta: Record<string, unknown> }>(
      db,
      `SELECT event_type, meta FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2 AND event_type='review.requested'`,
      [salon.id, created.id],
    );
    assert.ok(reviewEvent);
    assert(!JSON.stringify(reviewEvent.meta).includes(phone));
    assert(!JSON.stringify(reviewEvent.meta).includes('Hicham'));

    const reviewOutbox = await one<{ event_type: string; payload: Record<string, unknown> }>(
      db,
      `SELECT event_type, payload FROM ticket_outbox WHERE shop_id=$1 AND ticket_id=$2 AND event_type='review.requested'`,
      [salon.id, created.id],
    );
    assert.ok(reviewOutbox);
    assert(!JSON.stringify(reviewOutbox.payload).includes(phone));

    // Append-only trigger rejects UPDATE on ticket_events (ERRCODE 55000)
    await assert.rejects(
      db.query(`UPDATE ticket_events SET event_type='tampered' WHERE shop_id=$1 AND ticket_id=$2`, [salon.id, created.id]),
      (err: unknown) => typeof err === 'object' && err !== null && 'code' in err && err.code === '55000',
    );

    // RLS enabled on ticket_events and ticket_outbox (16 tenant tables total)
    const { rows: rlsRows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT c.relname, c.relrowsecurity
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname=current_schema() AND c.relname IN ('ticket_events','ticket_outbox')
       ORDER BY c.relname`,
    );
    assert.deepEqual(rlsRows, [
      { relname: 'ticket_events', relrowsecurity: true },
      { relname: 'ticket_outbox', relrowsecurity: true },
    ]);
  });
});
