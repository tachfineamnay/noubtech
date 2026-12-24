import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import { one } from './db';

test('A01 complétude produit : pub premium, identification progressive, prestations distinctes, appel/démarrage, priorité motivée, retards, affectation et modules indépendants', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login } = h;
  h.settings.ADS_ENABLED = '1'; // C09 : la pub est coupée par défaut

  const owner = await login(sampleOwner);
  const adminPhone = '+212600000099';
  // Grant admin privileges dynamically in config.ADMIN_PHONES? Use harness admin if available; fallback to checking env.
  const salon = await json(await request('/shops', {
    ...commerceFixture('Salon A01', 'coiffeur', ['Chaise 1', 'Chaise 2']),
    services: [
      { name: 'Coupe', minutes: 25 },
      { name: 'Barbe', minutes: 15 },
      { name: 'Soin', minutes: 30 },
    ],
    settings: {
      opens: '00:00',
      closes: '23:59',
      days: [0, 1, 2, 3, 4, 5, 6],
      max_delays: 2,
      delay_positions: 2,
      nouba_enabled: true,
      wajed_enabled: false,
      reviews_enabled: false,
    },
  }, owner), 201);

  const pub = await json(await request('/public/' + salon.slug));
  const chaise1 = pub.resources.find((r: { name: string }) => r.name === 'Chaise 1');
  const chaise2 = pub.resources.find((r: { name: string }) => r.name === 'Chaise 2');
  const coupe = pub.services.find((s: { name: string }) => s.name === 'Coupe');
  const barbe = pub.services.find((s: { name: string }) => s.name === 'Barbe');
  const soin = pub.services.find((s: { name: string }) => s.name === 'Soin');

  const clearQueue = async () => {
    await db.query('DELETE FROM reservations WHERE shop_id=$1', [salon.id]);
    await db.query('DELETE FROM ticket_services WHERE shop_id=$1', [salon.id]);
    await db.query('DELETE FROM ticket_events WHERE shop_id=$1', [salon.id]);
    await db.query('DELETE FROM ticket_outbox WHERE shop_id=$1', [salon.id]);
    await db.query('DELETE FROM tickets WHERE shop_id=$1', [salon.id]);
  };

  await t.test('publicité interdite sur offre premium et indépendante des packs', async () => {
    // Free plan: ad enabled and visible on public shop
    assert.equal((await request('/pro/' + salon.slug + '/advertisement', {
      enabled: true, title: 'Promo quartier', body: 'Offre locale de test',
    }, owner)).status, 204);
    const freePub = await json(await request('/public/' + salon.slug));
    assert.equal(freePub.shop.plan, 'free');
    assert.equal(freePub.ad?.title, 'Promo quartier');

    // Simulate admin activating a pack via DB (or verify admin endpoint with sampleOwner if in ADMIN_PHONES)
    const adminCookie = await login(h.settings.ADMIN_PHONES.split(',')[0].trim() || adminPhone);
    const planRes = await request('/admin/plan', { shop: salon.slug, plan: 'premium' }, adminCookie);
    assert.equal(planRes.status, 204);

    // Public snapshot hides ad and reports premium plan
    const premPub = await json(await request('/public/' + salon.slug));
    assert.equal(premPub.shop.plan, 'premium');
    assert.equal(premPub.ad, null);

    // Pro GET ad returns blocked=true, enabled=false; POST enabled=true returns 403
    const adState = await json(await request('/pro/' + salon.slug + '/advertisement', undefined, owner));
    assert.equal(adState.blocked, true);
    assert.equal(adState.enabled, false);
    assert.equal((await request('/pro/' + salon.slug + '/advertisement', {
      enabled: true, title: 'Interdit', body: 'Ne doit pas passer',
    }, owner)).status, 403);

    // Downgrade back to free works, and pack activation leaves the plan and ads untouched (M07)
    assert.equal((await request('/admin/plan', { shop: salon.slug, plan: 'free' }, adminCookie)).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/advertisement', {
      enabled: true, title: 'Retour gratuit', body: 'Visible en gratuit',
    }, owner)).status, 204);
    const packs = (await db.query<{ id: string }>('SELECT id FROM sms_packs LIMIT 1')).rows;
    assert.ok(packs[0], 'un pack SMS doit exister');
    assert.equal((await request('/admin/activate', {
      shop: salon.slug, pack: packs[0].id, reference: 'PAY-A01-001',
    }, adminCookie)).status, 200);
    const afterPackPub = await json(await request('/public/' + salon.slug));
    assert.equal(afterPackPub.shop.plan, 'free');
    assert.equal(afterPackPub.ad?.title, 'Retour gratuit');
  });

  await t.test('prestations distinctes cumulées (ticket_services, ETA et compétences)', async () => {
    await clearQueue();
    // Chaise 1: Coupe + Barbe uniquement; Chaise 2: toutes prestations
    assert.equal((await request('/pro/' + salon.slug + '/catalog', {
      kind: 'resource', id: chaise1.id, name: 'Chaise 1', available: true, skills: [coupe.id, barbe.id],
    }, owner)).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/catalog', {
      kind: 'resource', id: chaise2.id, name: 'Chaise 2', available: true, skills: null,
    }, owner)).status, 204);

    // Chaise 1 ne peut pas servir Coupe + Soin => 409
    assert.equal((await request('/public/' + salon.slug + '/tickets', {
      name: 'Incomp', serviceIds: [coupe.id, soin.id], resourceId: chaise1.id, origin: 'onsite_qr',
    })).status, 409);

    // Chaise 1 accepte Coupe + Barbe (25 + 15 = 40 min)
    const multi = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Multi', serviceIds: [coupe.id, barbe.id], resourceId: chaise1.id, origin: 'onsite_qr',
    }), 201);
    const view = await json(await request('/public/' + salon.slug + '/t/' + multi.token));
    assert.equal(view.ticket.services.length, 2);
    assert.equal(view.ticket.totalMinutes, 40);

    // Un second ticket derrière lui doit voir une ETA >= 40 min
    const behind = await json(await request('/public/' + salon.slug + '/tickets', {
      name: 'Suiveur', serviceId: coupe.id, resourceId: chaise1.id, origin: 'onsite_qr',
    }), 201);
    const behindView = await json(await request('/public/' + salon.slug + '/t/' + behind.token));
    assert.deepEqual(behindView.ticket.timing.start, [32, 50]);
    assert.deepEqual(behindView.ticket.timing.ready, [52, 82]);

    // Réinitialiser les compétences pour les sous-tests suivants
    assert.equal((await request('/pro/' + salon.slug + '/catalog', {
      kind: 'resource', id: chaise1.id, name: 'Chaise 1', available: true, skills: null,
    }, owner)).status, 204);
  });

  await t.test('appel séparé du démarrage (called -> active -> done) et journalisation', async () => {
    await clearQueue();
    const t1 = await json(await request('/pro/' + salon.slug + '/tickets', {
      name: 'Nabil', serviceId: coupe.id, resourceId: chaise1.id, origin: 'counter',
    }, owner), 201);

    // Appeler (sans démarrer)
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'call', id: t1.id }, owner)).status, 204);
    const calledRow = await one<{ status: string; called_at: Date | null; started_at: Date | null }>(
      db, 'SELECT status, called_at, started_at FROM tickets WHERE id=$1', [t1.id],
    );
    assert.equal(calledRow?.status, 'called');
    assert.ok(calledRow?.called_at);
    assert.equal(calledRow?.started_at, null);

    // Le client en called peut confirmer sa présence sur place sans changer de statut
    assert.equal((await request('/public/' + salon.slug + '/t/' + t1.token, { action: 'check-in' })).status, 204);
    const pubCalled = await json(await request('/public/' + salon.slug + '/t/' + t1.token));
    assert.equal(pubCalled.ticket.status, 'called');
    assert.equal(pubCalled.ticket.presence, 'on_site');

    // Démarrer ensuite
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'start', id: t1.id }, owner)).status, 204);
    const activeRow = await one<{ status: string; started_at: Date | null }>(
      db, 'SELECT status, started_at FROM tickets WHERE id=$1', [t1.id],
    );
    assert.equal(activeRow?.status, 'active');
    assert.ok(activeRow?.started_at);

    // Terminer
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'finish', id: t1.id }, owner)).status, 204);
    const events = (await db.query<{ event_type: string }>(
      `SELECT event_type FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2 ORDER BY id`,
      [salon.id, t1.id],
    )).rows.map(r => r.event_type);
    assert.ok(events.includes('ticket.called'));
    assert.ok(events.includes('ticket.started'));
    assert.ok(events.includes('ticket.completed'));
  });

  await t.test('priorité motivée obligatoire (owner + secrétaire autorisée, refus secrétaire révoquée)', async () => {
    await clearQueue();
    const secPhone = '+212655112233';
    const secDeniedPhone = '+212655112244';
    const inv1 = await json(await request('/pro/' + salon.slug + '/team/invite', {
      phone: secPhone, role: 'secretary', permissions: {},
    }, owner), 201);
    const secCookie = await login(secPhone);
    await json(await request('/invitation/' + new URL(inv1.url).pathname.split('/').at(-1)!, {}, secCookie));

    const inv2 = await json(await request('/pro/' + salon.slug + '/team/invite', {
      phone: secDeniedPhone, role: 'secretary', permissions: { priority: false },
    }, owner), 201);
    const secDeniedCookie = await login(secDeniedPhone);
    await json(await request('/invitation/' + new URL(inv2.url).pathname.split('/').at(-1)!, {}, secDeniedCookie));

    const t1 = await json(await request('/pro/' + salon.slug + '/tickets', {
      name: 'Urgent', serviceId: coupe.id, resourceId: chaise1.id,
    }, owner), 201);

    // Sans motif ou trop court => 400
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'priority', id: t1.id }, owner)).status, 400);
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'priority', id: t1.id, reason: 'ok' }, owner)).status, 400);

    // Secrétaire avec priority=false explicite => 403
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'priority', id: t1.id, reason: 'Client senior',
    }, secDeniedCookie)).status, 403);

    // Secrétaire par défaut peut prioriser avec motif explicite => 204
    const secBoard = await json(await request('/pro/' + salon.slug, undefined, secCookie));
    assert.equal(secBoard.member.canPriority, true);
    const deniedBoard = await json(await request('/pro/' + salon.slug, undefined, secDeniedCookie));
    assert.equal(deniedBoard.member.canPriority, false);

    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'priority', id: t1.id, reason: 'Femme enceinte',
    }, secCookie)).status, 204);

    const row = await one<{ priority: boolean; priority_reason: string | null }>(
      db, 'SELECT priority, priority_reason FROM tickets WHERE id=$1', [t1.id],
    );
    assert.equal(row?.priority, true);
    assert.equal(row?.priority_reason, 'Femme enceinte');

    const audit = await one<{ action: string }>(
      db, `SELECT action FROM actions WHERE shop_id=$1 AND ticket_id=$2 AND action LIKE 'priorité%'`,
      [salon.id, t1.id],
    );
    assert.equal(audit?.action, 'priorité · Femme enceinte');
  });

  await t.test('retards pro sur called/present et affectation multi-ressources', async () => {
    await clearQueue();
    const t1 = await json(await request('/pro/' + salon.slug + '/tickets', {
      name: 'Client 1', serviceId: coupe.id, resourceId: chaise1.id,
    }, owner), 201);
    const t2 = await json(await request('/pro/' + salon.slug + '/tickets', {
      name: 'Client 2', serviceId: coupe.id, resourceId: chaise1.id,
    }, owner), 201);

    // Appel de t1 puis retard côté pro
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'call', id: t1.id }, owner)).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'delay', id: t1.id, reason: 'Client sorti 5 min',
    }, owner)).status, 204);
    const pub1 = await json(await request('/public/' + salon.slug + '/t/' + t1.token));
    assert.equal(pub1.ticket.status, 'late');
    assert.equal(pub1.ticket.delayCount, 1);

    // Affectation de t2 vers Chaise 2
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'reassign', id: t2.id, resourceId: chaise2.id, reason: 'Équilibrage',
    }, owner)).status, 204);
    const row2 = await one<{ resource_id: string }>(db, 'SELECT resource_id FROM tickets WHERE id=$1', [t2.id]);
    assert.equal(row2?.resource_id, chaise2.id);

    // Employé confiné à Chaise 1 ne peut pas réaffecter (403)
    const empPhone = '+212655112255';
    const invEmp = await json(await request('/pro/' + salon.slug + '/team/invite', {
      phone: empPhone, role: 'employee', permissions: {}, resource_id: chaise1.id,
    }, owner), 201);
    const empCookie = await login(empPhone);
    await json(await request('/invitation/' + new URL(invEmp.url).pathname.split('/').at(-1)!, {}, empCookie));
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'reassign', id: t1.id, resourceId: chaise2.id,
    }, empCookie)).status, 403);

    // Impossible de réaffecter un ticket actif (409)
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'start', id: t2.id }, owner)).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'reassign', id: t2.id, resourceId: chaise1.id,
    }, owner)).status, 409);

    // Impossible de réaffecter vers une ressource sans compétence requise (409)
    const t3 = await json(await request('/pro/' + salon.slug + '/tickets', {
      name: 'Client Soin', serviceId: soin.id, resourceId: chaise2.id,
    }, owner), 201);
    assert.equal((await request('/pro/' + salon.slug + '/catalog', {
      kind: 'resource', id: chaise1.id, name: 'Chaise 1', available: true, skills: [coupe.id],
    }, owner)).status, 204);
    assert.equal((await request('/pro/' + salon.slug + '/actions', {
      action: 'reassign', id: t3.id, resourceId: chaise1.id,
    }, owner)).status, 409);
  });

  await t.test('activation indépendante Nouba / Wajed / Avis Daba', async () => {
    // Commerce Avis Daba seul (ni Nouba ni Wajed)
    const avisOnly = await json(await request('/shops', {
      ...commerceFixture('Cabinet Avis Seul', 'coiffeur', ['Accueil 1']),
      settings: { opens: '00:00', closes: '23:59', days: [0, 1, 2, 3, 4, 5, 6], nouba_enabled: false, wajed_enabled: false, reviews_enabled: true },
    }, owner), 201);
    const avisPub = await json(await request('/public/' + avisOnly.slug));
    assert.equal(avisPub.shop.nouba_enabled, false);
    assert.equal(avisPub.shop.wajed_enabled, false);
    assert.equal(avisPub.shop.reviews_enabled, true);
    assert.equal(avisPub.slots.length, 0);

    // Refus 409 sur Nouba et Wajed désactivés
    assert.equal((await request('/public/' + avisOnly.slug + '/tickets', {
      name: 'Refusé N', serviceId: avisPub.services[0].id, mode: 'nouba', origin: 'onsite_qr',
    })).status, 409);
    assert.equal((await request('/pro/' + avisOnly.slug + '/tickets', {
      name: 'Refusé W', serviceId: avisPub.services[0].id, mode: 'wajed', origin: 'counter',
    }, owner)).status, 409);

    // Commerce hybride Nouba + Wajed
    const hybrid = await json(await request('/shops', {
      ...commerceFixture('Salon Hybride A01', 'coiffeur', ['Chaise 1']),
      settings: { opens: '00:00', closes: '23:59', days: [0, 1, 2, 3, 4, 5, 6], nouba_enabled: true, wajed_enabled: true, self_drop: true },
    }, owner), 201);
    const hPub = await json(await request('/public/' + hybrid.slug));
    const nTicket = await json(await request('/public/' + hybrid.slug + '/tickets', {
      name: 'File Hybride', serviceId: hPub.services[0].id, mode: 'nouba', origin: 'onsite_qr',
    }), 201);
    const wTicket = await json(await request('/public/' + hybrid.slug + '/tickets', {
      name: 'Dépôt Hybride', serviceId: hPub.services[0].id, mode: 'wajed', origin: 'onsite_qr',
    }), 201);
    assert.equal((await json(await request('/public/' + hybrid.slug + '/t/' + nTicket.token))).ticket.mode, 'nouba');
    assert.equal((await json(await request('/public/' + hybrid.slug + '/t/' + wTicket.token))).ticket.mode, 'wajed');
  });
});
