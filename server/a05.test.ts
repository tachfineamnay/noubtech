import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json, sampleOwner } from './harness';

test('A05 — Control Center : RBAC, séparation réel/démo, scorecard 10/5/1000/100/3, dossier non-PII, support audité et packs', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login } = h;

  const admin = await login(sampleOwner);
  const outsider = await login('+212682000099');

  const realShop = await json(
    await request('/shops', commerceFixture('Salon Réel Casa', 'coiffeur'), admin),
    201,
  );
  const demoShop = await json(
    await request('/shops', commerceFixture('Salon Démo Test', 'coiffeur'), admin),
    201,
  );
  await db.query('UPDATE shops SET demo = true WHERE id = $1', [demoShop.id]);

  // Ticket sur commerce réel avec numéro client (qui ne doit jamais fuiter dans /admin)
  const snapReal = await json(await request(`/public/${realShop.slug}`));
  const secretPhone = '+212682123456';
  await json(
    await request(`/public/${realShop.slug}/tickets`, {
      mode: 'nouba',
      kind: 'now',
      name: 'Client Pilote',
      phone: secretPhone,
      consent: true,
      origin: 'onsite_qr',
      resourceId: snapReal.resources[0].id,
      serviceId: snapReal.services[0].id,
    }),
    201,
  );

  // Ticket sur commerce démo (ne doit pas gonfler les métriques réelles)
  const snapDemo = await json(await request(`/public/${demoShop.slug}`));
  await json(
    await request(`/public/${demoShop.slug}/tickets`, {
      mode: 'nouba',
      kind: 'now',
      name: 'Client Démo',
      phone: '+212682999999',
      consent: false,
      origin: 'onsite_qr',
      resourceId: snapDemo.resources[0].id,
      serviceId: snapDemo.services[0].id,
    }),
    201,
  );

  // 1) RBAC strict sur toutes les nouvelles routes admin
  assert.equal((await request('/admin?scope=real', undefined, outsider)).status, 403);
  assert.equal((await request(`/admin/shops/${realShop.slug}`, undefined, outsider)).status, 403);
  assert.equal((await request(`/admin/shops/${realShop.slug}/state`, { closed: true, reason: 'test' }, outsider)).status, 403);
  assert.equal(
    (await request(`/admin/shops/${realShop.slug}/modules`, { nouba_enabled: true, wajed_enabled: false, reviews_enabled: false, reason: 'test' }, outsider)).status,
    403,
  );
  assert.equal(
    (await request(`/admin/shops/${realShop.slug}/support`, { category: 'support', note: 'test note' }, outsider)).status,
    403,
  );
  assert.equal((await request('/admin/packs/unused-pack', undefined, outsider)).status, 403);

  // 2) Séparation stricte Réel vs Démo + Scorecard 10/5/1000/100/3
  const realView = await json(await request('/admin?scope=real', undefined, admin));
  assert.equal(realView.scope, 'real');
  assert.equal(realView.scopeCounts.real, 1);
  assert.equal(realView.scopeCounts.demo, 1);
  assert.equal(realView.summary.totalShops, 1);
  assert.equal(realView.summary.ticketsTotal, 1);
  assert.equal(realView.summary.autonomousShops, 1);
  assert.deepEqual(
    realView.scorecard.pilot.map((p: { target: number }) => p.target),
    [10, 5, 1000, 100, 3],
  );
  assert.equal(realView.systemHealth.db, 'ok');
  assert.equal(realView.systemHealth.migrations, 23);
  assert.equal(realView.providers.sms, 'blocked');
  assert.ok(!JSON.stringify(realView).includes(secretPhone));

  const demoView = await json(await request('/admin?scope=demo', undefined, admin));
  assert.equal(demoView.scope, 'demo');
  assert.equal(demoView.summary.totalShops, 1);
  assert.equal(demoView.shops[0].slug, demoShop.slug);

  // 3) Dossier commerce sans PII + autonomie 5/5
  const dossier = await json(await request(`/admin/shops/${realShop.slug}`, undefined, admin));
  assert.equal(dossier.autonomy.autonomous, true);
  assert.equal(dossier.autonomy.score, 5);
  assert.ok(!JSON.stringify(dossier).includes(secretPhone));

  // 4) Suspension / réactivation motivée et auditée
  assert.equal(
    (await request(`/admin/shops/${realShop.slug}/state`, { closed: true, reason: 'ok' }, admin)).status,
    400,
  );
  const suspended = await json(
    await request(`/admin/shops/${realShop.slug}/state`, { closed: true, reason: 'Vérification compte pilote' }, admin),
  );
  assert.equal(suspended.closed, true);

  // 5) Modules indépendants : refus de tout couper, succès audité sinon
  assert.equal(
    (await request(`/admin/shops/${realShop.slug}/modules`, {
      nouba_enabled: false,
      wajed_enabled: false,
      reviews_enabled: false,
      reason: 'Tout couper',
    }, admin)).status,
    400,
  );
  assert.equal(
    (await request(`/admin/shops/${realShop.slug}/modules`, {
      nouba_enabled: true,
      wajed_enabled: true,
      reviews_enabled: false,
      reason: 'Activation Wajed demandée',
    }, admin)).status,
    204,
  );

  // 6) Support audité -> fait baisser l'autonomie car intervention support < 14j
  assert.equal(
    (await request(`/admin/shops/${realShop.slug}/support`, {
      category: 'onboarding',
      note: 'Accompagnement paramétrage QR caisse',
      reference: 'SUP-01',
    }, admin)).status,
    201,
  );
  const afterSupport = await json(await request(`/admin/shops/${realShop.slug}`, undefined, admin));
  assert.equal(afterSupport.shop.closed, true);
  assert.equal(afterSupport.shop.wajed_enabled, true);
  assert.equal(afterSupport.autonomy.autonomous, false);
  assert.ok(afterSupport.actions.some((a: { action: string }) => a.action.includes('support [onboarding]')));
  assert.ok(afterSupport.actions.some((a: { action: string }) => a.action.includes('suspension admin')));

  // 7) Réactivation
  const reactivated = await json(
    await request(`/admin/shops/${realShop.slug}/state`, { closed: false, reason: 'Compte vérifié' }, admin),
  );
  assert.equal(reactivated.closed, false);

  // 8) Packs : suppression autorisée si inutilisé, refusée (409) si vendu
  assert.equal((await request('/admin/packs', { id: 'temp-50', credits: 50, priceDh: 49 }, admin)).status, 204);
  const del = (id: string, cookie: string) =>
    fetch(`${h.base}/api/admin/packs/${id}`, { method: 'DELETE', headers: { Cookie: cookie } });
  assert.equal((await del('temp-50', outsider)).status, 403);
  assert.equal((await del('temp-50', admin)).status, 204);
  assert.equal((await del('temp-50', admin)).status, 404);

  await json(await request('/admin/activate', { shop: realShop.slug, pack: '100', reference: 'A05-PAY-1' }, admin));
  assert.equal((await del('100', admin)).status, 409);

  const afterPack = await json(await request('/admin?scope=real', undefined, admin));
  assert.equal(afterPack.summary.packsSoldTotal, 1);
  assert.equal(afterPack.summary.packsRevenueDh, 99);
  assert.equal(afterPack.summary.paidShops, 1);
});
