import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import { one } from './db';
import { shopBySlug } from './commerce';
import type { Ticket } from './model';
import { transition } from './tickets';

test('Vitrine V1.1 : permissions offres, visibilité client, snapshot figé, masquage téléphone, audit, anti-spam, Avis Daba et parcours complet', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login } = h;

  const owner = await login(sampleOwner);
  const otherOwner = await login('+212699887766');

  const salon = await json(await request('/shops', {
    ...commerceFixture('Atelier Vitrine', 'coiffeur', ['Chaise 1', 'Chaise 2']),
    services: [{ name: 'Coupe', minutes: 25 }],
    settings: {
      opens: '00:00',
      closes: '23:59',
      days: [0, 1, 2, 3, 4, 5, 6],
      nouba_enabled: true,
      wajed_enabled: true,
      self_drop: true,
      reviews_enabled: false,
    },
  }, owner), 201);

  const otherShop = await json(await request('/shops', {
    ...commerceFixture('Autre Boutique', 'coiffeur', ['Poste A']),
  }, otherOwner), 201);

  // Configure Avis Daba automatique sur salon
  assert.equal((await request('/pro/' + salon.slug + '/reviews/settings', {
    google: 'ChIJN1t_tDeuEmsRUsoyG83frY4',
    enabled: true,
    automatic: true,
    reminderMinutes: 120,
    reminderSms: false,
    startRating: 4.6,
    startCount: 40,
  }, owner)).status, 204);

  // Inviter secrétaire, employé terrain (sans numbers) et lecture seule
  const secPhone = '+212611000001';
  const empPhone = '+212611000002';
  const viewPhone = '+212611000003';

  const pubSalon = await json(await request('/public/' + salon.slug));
  const chaise1 = pubSalon.resources.find((r: { name: string }) => r.name === 'Chaise 1');

  const inviteAndJoin = async (phone: string, role: string, permissions: Record<string, boolean>, resource_id?: string) => {
    const inv = await json(await request('/pro/' + salon.slug + '/team/invite', {
      phone, role, permissions, ...(resource_id ? { resource_id } : {}),
    }, owner), 201);
    const cookie = await login(phone);
    await json(await request('/invitation/' + new URL(inv.url).pathname.split('/').at(-1)!, {}, cookie));
    return cookie;
  };

  const secCookie = await inviteAndJoin(secPhone, 'secretary', { numbers: true });
  const empCookie = await inviteAndJoin(empPhone, 'employee', { numbers: false }, chaise1.id);
  const viewerCookie = await inviteAndJoin(viewPhone, 'viewer', {});

  let offerId = '';
  let secondOfferId = '';

  await t.test('permissions offres côté serveur, validation prix et isolation entre commerces', async () => {
    // Prix invalide : sur_devis avec prix -> 400
    assert.equal((await request('/pro/' + salon.slug + '/offers', {
      title: 'Devis invalide',
      kind: 'service',
      price_type: 'sur_devis',
      price_mad: 100,
      action: 'devis',
    }, owner)).status, 400);

    // Prix invalide : fixe sans prix -> 400
    assert.equal((await request('/pro/' + salon.slug + '/offers', {
      title: 'Fixe invalide',
      kind: 'produit',
      price_type: 'fixe',
      price_mad: null,
      action: 'commander',
    }, owner)).status, 400);

    // Employé et viewer refusés (403)
    assert.equal((await request('/pro/' + salon.slug + '/offers', {
      title: 'Refus Employé',
      kind: 'service',
      price_type: 'fixe',
      price_mad: 80,
      action: 'reserver',
    }, empCookie)).status, 403);

    assert.equal((await request('/pro/' + salon.slug + '/offers', {
      title: 'Refus Viewer',
      kind: 'service',
      price_type: 'fixe',
      price_mad: 80,
      action: 'reserver',
    }, viewerCookie)).status, 403);

    // Patron crée une offre
    const created = await json(await request('/pro/' + salon.slug + '/offers', {
      title: 'Coupe Prestige',
      kind: 'service',
      category: 'Coiffure',
      description: 'Shampoing, coupe et coiffage.',
      conditions: 'Paiement sur place uniquement.',
      price_type: 'fixe',
      price_mad: 120,
      duration_minutes: 30,
      delay_text: 'En 30 min',
      action: 'reserver',
      active: true,
    }, owner), 201);
    offerId = created.id;
    assert.equal(created.price_mad, 120);
    assert.equal(created.active, true);

    // Secrétaire peut créer, modifier et dupliquer
    const secOffer = await json(await request('/pro/' + salon.slug + '/offers', {
      title: 'Baume Barbe',
      kind: 'produit',
      category: 'Soins',
      description: 'Baume naturel 50 ml.',
      conditions: 'Retrait au comptoir sous 48h.',
      price_type: 'a_partir_de',
      price_mad: 90,
      delay_text: 'Dispo aujourd’hui',
      action: 'commander',
      active: true,
    }, secCookie), 201);
    secondOfferId = secOffer.id;

    // Employé ne peut ni modifier ni dupliquer ni réordonner (403)
    assert.equal((await request('/pro/' + salon.slug + '/offers/' + offerId, { title: 'Piratage' }, empCookie)).status, 403);
    assert.equal((await request('/pro/' + salon.slug + '/offers/' + offerId + '/duplicate', {}, empCookie)).status, 403);
    assert.equal((await request('/pro/' + salon.slug + '/offers/reorder', { ids: [secondOfferId, offerId] }, empCookie)).status, 403);

    // Isolation stricte entre commerces : otherOwner reçoit 404
    assert.equal((await request('/pro/' + salon.slug + '/offers', undefined, otherOwner)).status, 404);
    assert.equal((await request('/pro/' + salon.slug + '/offers/' + offerId, { title: 'Cross' }, otherOwner)).status, 404);
    assert.equal((await request('/pro/' + otherShop.slug + '/offers/' + offerId, { title: 'WrongShop' }, otherOwner)).status, 404);

    // Réordonnancement par la secrétaire
    assert.equal((await request('/pro/' + salon.slug + '/offers/reorder', { ids: [secondOfferId, offerId] }, secCookie)).status, 204);
    const proList = await json(await request('/pro/' + salon.slug + '/offers', undefined, secCookie));
    assert.equal(proList.offers[0].id, secondOfferId);
    assert.equal(proList.offers[1].id, offerId);

    // Duplication (créée masquée par défaut)
    const copy = await json(await request('/pro/' + salon.slug + '/offers/' + offerId + '/duplicate', {}, secCookie), 201);
    assert.equal(copy.active, false);
    assert.ok(copy.title.includes('(copie)'));
  });

  await t.test('offre masquée invisible côté client et impossible à commander', async () => {
    // Masquer la deuxième offre
    assert.equal((await request('/pro/' + salon.slug + '/offers/' + secondOfferId, { active: false }, secCookie)).status, 200);

    const publicList = await json(await request('/public/' + salon.slug + '/offers'));
    const ids = publicList.offers.map((item: { id: string }) => item.id);
    assert.ok(ids.includes(offerId));
    assert.ok(!ids.includes(secondOfferId), 'offre masquée ne doit pas être visible côté client');

    // Tentative de commande sur offre masquée -> 404
    assert.equal((await request('/public/' + salon.slug + '/orders', {
      offerId: secondOfferId, price_type: 'a_partir_de', price_mad: 90,
      name: 'Client Test',
      phone: '+212622000010',
      timing_choice: 'daba',
    })).status, 404);

    // Anti-spam honeypot -> 400
    assert.equal((await request('/public/' + salon.slug + '/orders', {
      offerId, price_type: 'fixe', price_mad: 120,
      name: 'Spam Bot',
      phone: '+212622000011',
      website: 'https://spam.example',
    })).status, 400);
  });

  await t.test('parcours complet, prix/conditions figés, masquage téléphone, audit et Avis Daba automatique', async () => {
    const clientPhone = '+212633112233';
    const reqId = '11111111-1111-4111-8111-111111111111';

    // 1. Client commande sans compte (idempotence avec requestId)
    const orderReceipt = await json(await request('/public/' + salon.slug + '/orders', {
      offerId, price_type: 'fixe', price_mad: 120,
      name: 'Amine',
      phone: clientPhone,
      timing_choice: 'daba',
      resourceId: chaise1.id,
      note: 'Coupe courte sur les côtés',
      requestId: reqId,
    }), 201);

    const duplicateReceipt = await json(await request('/public/' + salon.slug + '/orders', {
      offerId, price_type: 'fixe', price_mad: 120,
      name: 'Amine',
      phone: clientPhone,
      timing_choice: 'daba',
      resourceId: chaise1.id,
      note: 'Coupe courte sur les côtés',
      requestId: reqId,
    }), 201);
    assert.equal(duplicateReceipt.orderId, orderReceipt.orderId);
    assert.equal(duplicateReceipt.token, orderReceipt.token);

    // 2. Modifier prix, titre et conditions de l'offre + la masquer ensuite
    assert.equal((await request('/pro/' + salon.slug + '/offers/' + offerId, {
      title: 'Coupe Nouveau Nom',
      price_mad: 250,
      conditions: 'Nouvelles conditions strictes.',
      active: false,
    }, owner)).status, 200);

    // 3. Vérifier que le suivi ticket public conserve le prix et les conditions FIGÉS
    const followBefore = await json(await request('/public/' + salon.slug + '/t/' + orderReceipt.token));
    assert.equal(followBefore.order.snapshot_title, 'Coupe Prestige');
    assert.equal(followBefore.order.snapshot_price_mad, 120);
    assert.equal(followBefore.order.snapshot_conditions, 'Paiement sur place uniquement.');
    assert.equal(followBefore.order.status, 'demande');

    // 4. Vérifier masquage téléphone côté pro selon rôle
    const ownerOrders = await json(await request('/pro/' + salon.slug + '/orders', undefined, owner));
    const ownerOrder = ownerOrders.orders.find((o: { id: string }) => o.id === orderReceipt.orderId);
    assert.equal(ownerOrder.phone, clientPhone);
    assert.equal(ownerOrder.snapshot_price_mad, 120);

    const empOrders = await json(await request('/pro/' + salon.slug + '/orders', undefined, empCookie));
    const empOrder = empOrders.orders.find((o: { id: string }) => o.id === orderReceipt.orderId);
    assert.equal(empOrder.phone, undefined);
    assert.ok(empOrder.phone_masked.includes('****'));

    // 5. Refus sans motif obligatoire -> 400
    assert.equal((await request('/pro/' + salon.slug + '/orders/' + orderReceipt.orderId + '/status', {
      status: 'annulee',
      reason: 'ok',
    }, owner)).status, 400);

    // 6. Confirmer côté pro -> en_cours -> prête -> terminée
    assert.equal((await request('/pro/' + salon.slug + '/orders/' + orderReceipt.orderId + '/status', {
      status: 'confirmee',
    }, secCookie)).status, 200);
    assert.equal((await request('/pro/' + salon.slug + '/orders/' + orderReceipt.orderId + '/status', {
      status: 'en_cours',
    }, owner)).status, 200);
    assert.equal((await request('/pro/' + salon.slug + '/orders/' + orderReceipt.orderId + '/status', {
      status: 'terminee',
    }, owner)).status, 200);

    // 7. Vérifier Avis Daba automatique déclenché à la fin de la commande
    const reviewRow = await one<{ source: string; channel: string }>(
      db,
      'SELECT source, channel FROM review_requests WHERE shop_id=$1 AND ticket_id=$2',
      [salon.id, orderReceipt.id],
    );
    assert.ok(reviewRow, 'une demande Avis Daba automatique doit être créée');
    assert.equal(reviewRow?.source, 'automatic');
    assert.equal(reviewRow?.channel, 'screen');

    const followAfter = await json(await request('/public/' + salon.slug + '/t/' + orderReceipt.token));
    assert.equal(followAfter.order.status, 'terminee');
    assert.ok(followAfter.review?.googlePath, 'le lien Avis Daba doit apparaître sur le suivi client');

    // 8. Vérifier journal d'audit sur offre créée, modifiée, masquée, commande confirmée
    const auditActions = (await db.query<{ action: string }>(
      'SELECT action FROM actions WHERE shop_id=$1 ORDER BY id',
      [salon.id],
    )).rows.map(r => r.action);
    assert.ok(auditActions.some(a => a.startsWith('offre créée')));
    assert.ok(auditActions.some(a => a.startsWith('offre modifiée')));
    assert.ok(auditActions.some(a => a.startsWith('offre masquée')));
    assert.ok(auditActions.some(a => a.startsWith('vitrine · commande confirmée')));
  });

  await t.test('refus commande avec motif journalisé et mode avis manuel toujours possible', async () => {
    // Réactiver une offre et désactiver l'avis automatique
    const freshOffer = await json(await request('/pro/' + salon.slug + '/offers', {
      title: 'Dépôt Linge Express',
      kind: 'service',
      price_type: 'fixe',
      price_mad: 65,
      action: 'deposer',
      active: true,
    }, owner), 201);

    // Commande Wajed refusée avec motif
    const refused = await json(await request('/public/' + salon.slug + '/orders', {
      offerId: freshOffer.id, price_type: 'fixe', price_mad: 65,
      name: 'Nadia',
      phone: '+212644556677',
      timing_choice: 'daba',
    }), 201);

    assert.equal((await request('/pro/' + salon.slug + '/orders/' + refused.orderId + '/status', {
      status: 'annulee',
      reason: 'Atelier complet aujourd’hui',
    }, owner)).status, 200);

    const refusedFollow = await json(await request('/public/' + salon.slug + '/t/' + refused.token));
    assert.equal(refusedFollow.order.status, 'annulee');
    assert.equal(refusedFollow.order.refusal_reason, 'Atelier complet aujourd’hui');

    const refusedAudit = await one<{ action: string }>(
      db,
      `SELECT action FROM actions WHERE shop_id=$1 AND ticket_id=$2 AND action LIKE 'vitrine · commande refusée%'`,
      [salon.id, refused.id],
    );
    assert.ok(refusedAudit?.action.includes('Atelier complet aujourd’hui'));

    // Désactiver avis automatique -> terminer commande -> demande manuelle toujours possible
    assert.equal((await request('/pro/' + salon.slug + '/reviews/settings', {
      google: 'ChIJN1t_tDeuEmsRUsoyG83frY4',
      enabled: true,
      automatic: false,
      reminderMinutes: 120,
      reminderSms: false,
      startRating: 4.6,
      startCount: 40,
    }, owner)).status, 204);

    const manualOrder = await json(await request('/public/' + salon.slug + '/orders', {
      offerId: freshOffer.id, price_type: 'fixe', price_mad: 65,
      name: 'Salma',
      phone: '+212655443322',
      timing_choice: 'daba',
    }), 201);

    assert.equal((await request('/pro/' + salon.slug + '/orders/' + manualOrder.orderId + '/status', {
      status: 'confirmee',
    }, owner)).status, 200);
    assert.equal((await request('/pro/' + salon.slug + '/orders/' + manualOrder.orderId + '/status', {
      status: 'en_cours',
    }, owner)).status, 200);
    assert.equal((await request('/pro/' + salon.slug + '/orders/' + manualOrder.orderId + '/status', {
      status: 'prete',
    }, owner)).status, 200);
    const pickup = (await json(await request('/public/' + salon.slug + '/t/' + manualOrder.token))).ticket.pickupCode;
    assert.equal((await request('/pro/' + salon.slug + '/actions', { action: 'picked_up', id: manualOrder.id, code: pickup }, owner)).status, 204);

    const noAuto = await one(db, 'SELECT id FROM review_requests WHERE shop_id=$1 AND ticket_id=$2', [salon.id, manualOrder.id]);
    assert.equal(noAuto, undefined);

    const manualReview = await json(await request('/pro/' + salon.slug + '/reviews', {
      ticketId: manualOrder.id,
      channel: 'link',
    }, owner), 201);
    assert.ok(manualReview.link);

    // Le ticket évolue hors de l’onglet Commandes : la commande suit.
    const booking = await json(await request('/pro/' + salon.slug + '/offers', {
      title: 'Rendez-vous', kind: 'service', action: 'reserver', price_type: 'fixe', price_mad: 60,
    }, owner), 201);
    const order = async (name: string, phone: string) => json(await request('/public/' + salon.slug + '/orders', {
      offerId: booking.id, price_type: 'fixe', price_mad: 60, name, phone, timing_choice: 'daba',
    }), 201);
    const statusOf = async (token: string) => (await json(await request('/public/' + salon.slug + '/t/' + token))).order.status;
    const cancelled = await order('Annule', '+212655443323');
    assert.equal((await request('/public/' + salon.slug + '/t/' + cancelled.token, { action: 'cancel' })).status, 204);
    assert.equal(await statusOf(cancelled.token), 'annulee');
    const followed = await order('Suivi', '+212655443324');
    for (const [target, expected] of [['active', 'en_cours'], ['done', 'terminee']] as const) {
      await db.transaction(async tx => {
        const ticket = await one<Ticket>(tx, 'SELECT * FROM tickets WHERE id=$1', [followed.id]);
        await transition(tx, h.settings, await shopBySlug(tx, salon.slug), ticket!, target, null);
      });
      assert.equal(await statusOf(followed.token), expected);
    }
  });
});
