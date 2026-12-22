import test from 'node:test';
import assert from 'node:assert/strict';
import { commerceFixture, harness, json } from './harness';
import { googleDestination } from './reviews';
import { dispatchOne } from './sms';

const placeId = 'ChIJnoubtechP04PlaceId';
const googleUrl = 'https://search.google.com/local/writereview?placeid=' + placeId;
const settings = {
  google: placeId,
  enabled: true,
  automatic: true,
  reminderMinutes: 120,
  reminderSms: false,
  startRating: 4.5,
  startCount: 18,
};
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('T12 — validation stricte du lien Google et refus d’open redirect', () => {
  assert.equal(googleDestination(placeId).url, googleUrl);
  assert.equal(googleDestination('https://www.google.co.ma/maps/search/?api=1&query_place_id=' + placeId).url, googleUrl);
  for (const bad of [
    'javascript:alert(1)',
    'http://g.page/r/test/review',
    'https://user:pass@g.page/r/test/review',
    'https://g.page:8443/r/test/review',
    'https://evil.example/local/writereview?placeid=' + placeId,
    'https://google.com/url?q=https://evil.example',
    'https://search.google.com/local/writereview?placeid=short',
  ]) {
    assert.throws(() => googleDestination(bad), /lien|HTTPS|Place ID/);
  }
});

test('T12 — Avis Daba autonome & intégré, entonnoir distinct, QR, RBAC et limite de fréquence', async (t) => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login } = h;
  const owner = await login('+212681000001');

  const createShop = async (name: string, template = 'coiffeur', cookie = owner) => {
    const shop = await json(await request('/shops', commerceFixture(name, template), cookie), 201);
    const snap = await json(await request('/public/' + shop.slug));
    return { ...shop, resources: snap.resources, serviceId: snap.services[0].id };
  };

  const shop = await createShop('Atelier Avis P04');
  const pro = '/pro/' + shop.slug;
  const pub = '/public/' + shop.slug;

  assert.equal((await request(pro + '/reviews/settings', settings, owner)).status, 204);

  const invite = async (number: string, role: string, resourceId?: string) => {
    const { url } = await json(
      await request(pro + '/team/invite', { phone: number, role, resource_id: resourceId, permissions: { numbers: true } }, owner),
      201,
    );
    const cookie = await login(number);
    await json(await request(new URL(url).pathname, {}, cookie));
    return cookie;
  };

  const employee = await invite('+212681000002', 'employee', shop.resources[0].id);
  const manager = await invite('+212681000003', 'manager');
  const secretary = await invite('+212681000004', 'secretary');
  const viewer = await invite('+212681000005', 'viewer');

  const dashboard = async (cookie = owner) => json(await request(pro + '/reviews', undefined, cookie));

  await t.test('parcours intégré Nouba DONE → écran auto avec QR/lien, entonnoir distinct et zéro PII', async () => {
    const ticket = await json(
      await request(pub + '/tickets', {
        name: 'Salma',
        phone: '+212681000010',
        consent: true,
        resourceId: shop.resources[0].id,
        serviceId: shop.serviceId,
      }),
      201,
    );
    assert.equal((await request(pub + '/t/' + ticket.token, { action: 'check-in' })).status, 204);
    assert.equal((await request(pro + '/actions', { action: 'next', resourceId: shop.resources[0].id, activeId: null, candidateId: ticket.id }, owner)).status, 204);
    assert.equal((await request(pro + '/actions', { action: 'finish', id: ticket.id }, owner)).status, 204);

    const view = await json(await request(pub + '/t/' + ticket.token));
    assert.equal(view.ticket.status, 'done');
    assert.ok(view.review);
    assert.ok(view.review.shareUrl.includes('/' + shop.slug + '/avis/' + view.review.token));
    assert.equal(view.review.qrPath, '/api' + pub + '/reviews/' + view.review.token + '/qr');

    // QR public PNG valide tant que la demande est ouverte
    const qrRes = await fetch(h.base + view.review.qrPath);
    assert.equal(qrRes.status, 200);
    assert.match(qrRes.headers.get('content-type') || '', /image\/png/);
    const qrBuf = Buffer.from(await qrRes.arrayBuffer());
    assert.deepEqual(qrBuf.subarray(0, 8), pngSignature);

    // QR caisse pro PNG valide
    const counterQr = await fetch(h.base + '/api' + pro + '/reviews/counter/qr', { headers: { Cookie: owner } });
    assert.equal(counterQr.status, 200);
    assert.deepEqual(Buffer.from(await counterQr.arrayBuffer()).subarray(0, 8), pngSignature);

    // Clic Google mesuré → 303 vers l'URL validée (sans présumer un avis constaté)
    const clicked = await fetch(h.base + view.review.googlePath, { redirect: 'manual' });
    assert.equal(clicked.status, 303);
    assert.equal(clicked.headers.get('location'), googleUrl);

    const s1 = await dashboard();
    assert.equal(s1.stats.automatic, 1);
    assert.equal(s1.stats.whatsappOpened, 0);
    assert.equal(s1.stats.sentConfirmed, 0);
    assert.equal(s1.stats.clicks, 1);
    assert.equal(s1.stats.observed, 0);

    // Attestation manuelle réservée à owner/manager
    assert.equal((await request(pro + '/reviews/' + view.review.id + '/observed', {}, employee)).status, 403);
    assert.equal((await request(pro + '/reviews/' + view.review.id + '/observed', {}, secretary)).status, 403);
    assert.equal((await request(pro + '/reviews/' + view.review.id + '/observed', {}, viewer)).status, 403);
    assert.equal((await request(pro + '/reviews/' + view.review.id + '/observed', {}, manager)).status, 204);
    assert.equal((await request(pro + '/reviews/' + view.review.id + '/observed', {}, owner)).status, 204);

    const s2 = await dashboard();
    assert.equal(s2.stats.observed, 1);
    assert.ok(s2.requests.find((r: any) => r.id === view.review.id).observed_at);

    // Refus ferme aussi le QR public (410)
    assert.equal((await request(pub + '/reviews/' + view.review.token, { action: 'decline' })).status, 204);
    assert.equal((await request(pub + '/reviews/' + view.review.token + '/qr')).status, 410);

    // Continuité non-PII dans ticket_events / ticket_outbox
    const { rows: evs } = await db.query<{ event_type: string; meta: unknown }>(
      'SELECT event_type, meta FROM ticket_events WHERE shop_id=$1 AND ticket_id=$2 ORDER BY id',
      [shop.id, ticket.id],
    );
    const types = evs.map((e) => e.event_type);
    assert.ok(types.includes('review.requested'));
    assert.ok(types.includes('review.clicked'));
    assert.ok(types.includes('review.observed'));
    assert.ok(!JSON.stringify(evs).includes('+212681000010'));
    assert.ok(!JSON.stringify(evs).includes(view.review.token));

    const { rows: outs } = await db.query<{ event_type: string; payload: unknown }>(
      'SELECT event_type, payload FROM ticket_outbox WHERE shop_id=$1 AND ticket_id=$2',
      [shop.id, ticket.id],
    );
    assert.ok(outs.some((o) => o.event_type === 'review.requested'));
    assert.ok(outs.some((o) => o.event_type === 'review.clicked'));
    assert.ok(outs.some((o) => o.event_type === 'review.observed'));
    assert.ok(!JSON.stringify(outs).includes('+212681000010'));
  });

  await t.test('parcours intégré Wajed PICKED_UP → écran auto sur le même ticket', async () => {
    const wash = await createShop('Lavage Avis P04', 'lavage');
    const wPro = '/pro/' + wash.slug;
    const wPub = '/public/' + wash.slug;
    assert.equal((await request(wPro + '/reviews/settings', settings, owner)).status, 204);
    assert.equal((await request(wPro + '/settings', { self_drop: true }, owner)).status, 204);
    const deposit = await json(
      await request(wPub + '/tickets', {
        name: 'Karim',
        phone: '+212681000011',
        serviceId: wash.serviceId,
        detail: { plate: '1234-A-1' },
      }),
      201,
    );
    for (const action of ['active', 'ready']) {
      assert.equal((await request(wPro + '/actions', { id: deposit.id, action }, owner)).status, 204);
    }
    const before = await json(await request(wPub + '/t/' + deposit.token));
    assert.equal(before.review, null);
    assert.equal((await request(wPro + '/actions', { id: deposit.id, action: 'picked_up', code: before.ticket.pickupCode }, owner)).status, 204);
    const after = await json(await request(wPub + '/t/' + deposit.token));
    assert.equal(after.ticket.status, 'picked_up');
    assert.ok(after.review);
    assert.ok(after.review.qrPath);
  });

  await t.test('WhatsApp manuel : composeur ouvert ≠ envoi confirmé, SMS confirmé distinct et concurrence dédupliquée', async () => {
    // Double envoi concurrent pour le même numéro → un seul 201, un seul 409
    const burst = await Promise.all([
      request(pro + '/reviews', { name: 'Amina', phone: '+212681000020', channel: 'whatsapp', resourceId: shop.resources[0].id }, owner),
      request(pro + '/reviews', { name: 'Amina', phone: '+212681000020', channel: 'whatsapp', resourceId: shop.resources[0].id }, owner),
    ]);
    const codes = burst.map((r) => r.status).sort();
    assert.deepEqual(codes, [201, 409]);
    const wa = await json(burst.find((r) => r.status === 201)!, 201);
    assert.match(wa.whatsapp, /^https:\/\/wa\.me\/212681000020\?text=/);

    // Ouverture du composeur WhatsApp ≠ envoi confirmé
    assert.equal((await request(pro + '/reviews/' + wa.id + '/whatsapp-opened', {}, owner)).status, 204);
    const sWa = await dashboard();
    assert.equal(sWa.stats.whatsappOpened, 1);
    assert.equal(sWa.stats.sentConfirmed, 0);
    assert.equal(sWa.requests.find((r: any) => r.id === wa.id).sms_state, null);

    // Envoi SMS réellement confirmé par le fournisseur → incrémente sentConfirmed uniquement
    h.settings.SMS_HTTP_URL = 'https://provider.invalid';
    const smsReq = await json(
      await request(pro + '/reviews', { name: 'Youssef', phone: '+212681000021', channel: 'sms', resourceId: shop.resources[0].id }, owner),
      201,
    );
    await dispatchOne(db, h.settings, async (job) => ({ accepted: true, id: job.idempotencyKey }));
    const sSms = await dashboard();
    assert.equal(sSms.stats.sentConfirmed, 1);
    assert.equal(sSms.stats.whatsappOpened, 1);
    assert.equal(sSms.requests.find((r: any) => r.id === smsReq.id).sms_state, 'sent');

    // Avis Daba autonome via QR caisse sans ticket
    const standalone = await json(await request(pub + '/reviews', {}), 201);
    assert.ok(standalone.url.includes('/' + shop.slug + '/avis/'));

    // Token invalide sur QR public → 404
    assert.equal((await request(pub + '/reviews/' + 'a'.repeat(43) + '/qr')).status, 404);
  });

  await t.test('limite de fréquence sur demandes manuelles (429)', async () => {
    const spammer = await invite('+212681000030', 'manager');
    const statuses: number[] = [];
    for (let i = 0; i < 32; i++) {
      const res = await request(pro + '/reviews', {
        phone: '+21268100' + String(1000 + i).padStart(4, '0'),
        channel: 'link',
      }, spammer);
      statuses.push(res.status);
    }
    assert.equal(statuses.slice(0, 30).every((code) => code === 201), true);
    assert.equal(statuses[30], 429);
    assert.equal(statuses[31], 429);
  });
});
