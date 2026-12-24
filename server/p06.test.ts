import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createApp } from './app';
import { config } from './config';
import { bypassRls, migrate, one, type Database } from './db';
import { commerceFixture, harness, json, sampleOwner } from './harness';
import {
  dispatchIntentOnce,
  processOutboxOnce,
  recoverStaleIntents,
  setNotificationPreferences,
} from './notifications';
import { buildAdapters, providerStatus, simulatedAdapter } from './providers';
import { encrypt } from './model';
import { testDatabase } from './testing';
import { signWebhookBody } from './webhooks';

async function createTicketViaApi(
  h: Awaited<ReturnType<typeof harness>>,
  slug: string,
  resourceId: string,
  serviceId: string,
  phone: string,
  name: string,
  consent = true,
) {
  const receipt = await json(
    await h.request(`/public/${slug}/tickets`, {
      mode: 'nouba',
      kind: 'now',
      name,
      phone,
      consent,
      resourceId,
      serviceId,
    }),
    201,
  );
  return receipt as { id: string; token: string };
}

async function seedIntent(
  db: Database,
  settings: ReturnType<typeof config>,
  input: {
    shopId: string;
    ticketId: string;
    eventType: string;
    key?: string;
    deadlineOffsetSql?: string;
  },
) {
  const id = randomUUID();
  const key = input.key ?? `test:${id}`;
  await db.query(
    `INSERT INTO notification_intents
      (id, shop_id, ticket_id, event_type, idempotency_key, target_channel, deadline_at, body_cipher)
     VALUES ($1, $2, $3, $4, $5, 'web', now() + ($6)::interval, $7)`,
    [
      id,
      input.shopId,
      input.ticketId,
      input.eventType,
      key,
      input.deadlineOffsetSql ?? '2 hours',
      encrypt(settings, 'Test message Noubtech', `intent:${id}`),
    ],
  );
  return id;
}

test('T15/T19 — zéro crédit, socle Web gratuit, concurrence stricte et immuabilité du ledger', async (t) => {
  const h = await harness();
  t.after(h.close);
  const { db, settings, login, request } = h;
  const admin = await login(sampleOwner);
  const shop = await json(await request('/shops', commerceFixture('Atelier Ledger', 'coiffeur'), admin), 201);
  const snap = await json(await request('/public/' + shop.slug));
  const resourceId = snap.resources[0].id;
  const serviceId = snap.services[0].id;

  // Remise à zéro du solde pour vérifier le comportement zéro crédit.
  await db.query('UPDATE shops SET sms_balance = 0, sms_reserved = 0 WHERE id = $1', [shop.id]);

  // 1) Événement Web gratuit (ticket.created) réussit même à 0 crédit.
  const t0 = await createTicketViaApi(h, shop.slug, resourceId, serviceId, '+212682000001', 'Client Web', true);
  while (await processOutboxOnce(db, settings)) { /* drain */ }
  while (await dispatchIntentOnce(db, settings)) { /* drain */ }
  const webIntent = await one<{ state: string; provider_name: string; cost_cents: number }>(
    db,
    `SELECT state, provider_name, cost_cents FROM notification_intents WHERE shop_id = $1 AND ticket_id = $2 AND event_type = 'ticket.created'`,
    [shop.id, t0.id],
  );
  assert.equal(webIntent?.state, 'delivered');
  assert.equal(webIntent?.provider_name, 'web');
  assert.equal(webIntent?.cost_cents, 0);

  // 2) Envoi payant SMS à 0 crédit -> refusé (no_balance), solde toujours >= 0.
  const smsSim = simulatedAdapter('sms', async () => ({
    status: 'sent',
    providerName: 'sim:sms',
    providerId: `sms-${randomUUID()}`,
  }));
  const zeroId = await seedIntent(db, settings, { shopId: shop.id, ticketId: t0.id, eventType: 'ticket.ready' });
  await dispatchIntentOnce(db, settings, { adapters: { sms: smsSim } });
  const zeroRow = await one<{ state: string }>(db, 'SELECT state FROM notification_intents WHERE id = $1', [zeroId]);
  assert.equal(zeroRow?.state, 'no_balance');
  const afterZero = await one<{ sms_balance: number; sms_reserved: number }>(
    db,
    'SELECT sms_balance, sms_reserved FROM shops WHERE id = $1',
    [shop.id],
  );
  assert.equal(afterZero?.sms_balance, 0);
  assert.equal(afterZero?.sms_reserved, 0);

  // 3) Concurrence : 10 envois simultanés avec solde = 3 -> exactement 3 envoyés, 7 no_balance.
  await db.query('UPDATE shops SET sms_balance = 3, sms_reserved = 0 WHERE id = $1', [shop.id]);
  const tickets = [t0];
  for (let i = 0; i < 9; i++) {
    tickets.push(await createTicketViaApi(h, shop.slug, resourceId, serviceId, `+21268200001${i}`, `Client ${i}`, true));
  }
  const intentIds = await Promise.all(
    tickets.map(ticket => seedIntent(db, settings, { shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.ready' })),
  );
  await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      dispatchIntentOnce(db, settings, { adapters: { sms: smsSim }, workerId: `w-${idx}` }),
    ),
  );
  const outcomes = (
    await db.query<{ state: string; count: number }>(
      `SELECT state, count(*)::int AS count FROM notification_intents WHERE id = ANY($1::uuid[]) GROUP BY state`,
      [intentIds],
    )
  ).rows;
  const byState = Object.fromEntries(outcomes.map(row => [row.state, row.count]));
  assert.equal(byState.sent, 3);
  assert.equal(byState.no_balance, 7);

  const finalShop = await one<{ sms_balance: number; sms_reserved: number }>(
    db,
    'SELECT sms_balance, sms_reserved FROM shops WHERE id = $1',
    [shop.id],
  );
  assert.equal(finalShop?.sms_balance, 0);
  assert.equal(finalShop?.sms_reserved, 0);

  // 4) Contraintes SQL strictes : solde négatif interdit et ledger_entries immuable.
  await assert.rejects(() => db.query('UPDATE shops SET sms_balance = -1 WHERE id = $1', [shop.id]));
  await assert.rejects(() => db.query('UPDATE shops SET sms_reserved = 1 WHERE id = $1', [shop.id]));
  await assert.rejects(() => db.query(`UPDATE ledger_entries SET amount = 999 WHERE shop_id = $1`, [shop.id]));
});

test('T15 — cascade Web > Push > WhatsApp officiel > SMS, consentements et état BLOCKED honnête', async (t) => {
  const h = await harness();
  t.after(h.close);
  const { db, settings, login, request } = h;
  const admin = await login(sampleOwner);
  const shop = await json(await request('/shops', commerceFixture('Atelier Cascade', 'coiffeur'), admin), 201);
  const snap = await json(await request('/public/' + shop.slug));
  const resourceId = snap.resources[0].id;
  const serviceId = snap.services[0].id;

  // Statuts par défaut honnêtes : web gratuit, autres BLOCKED.
  assert.deepEqual(providerStatus(settings), {
    web: 'free',
    push: 'blocked',
    whatsapp: 'blocked',
    sms: 'blocked',
  });

  // 1) Fournisseurs non configurés -> BLOCKED (jamais faux 'sent').
  const t1 = await createTicketViaApi(h, shop.slug, resourceId, serviceId, '+212682000101', 'Client Bloqué', true);
  const blockedId = await seedIntent(db, settings, { shopId: shop.id, ticketId: t1.id, eventType: 'ticket.ready' });
  await dispatchIntentOnce(db, settings, { adapters: buildAdapters(settings) });
  const blocked = await one<{ state: string; simulated: boolean }>(
    db,
    'SELECT state, simulated FROM notification_intents WHERE id = $1',
    [blockedId],
  );
  assert.equal(blocked?.state, 'blocked');
  assert.equal(blocked?.simulated, false);

  // 2) Aucun consentement externe -> skipped_no_consent (Web déjà livré).
  const t2 = await createTicketViaApi(h, shop.slug, resourceId, serviceId, '+212682000102', 'Sans Consent', false);
  const skipId = await seedIntent(db, settings, { shopId: shop.id, ticketId: t2.id, eventType: 'ticket.ready' });
  await dispatchIntentOnce(db, settings, {
    adapters: { sms: simulatedAdapter('sms', async () => ({ status: 'sent', providerName: 'sim:sms', providerId: 'never' })) },
  });
  const skipped = await one<{ state: string; attempted_channels: string[] }>(
    db,
    'SELECT state, attempted_channels FROM notification_intents WHERE id = $1',
    [skipId],
  );
  assert.equal(skipped?.state, 'skipped_no_consent');
  assert.ok(skipped?.attempted_channels.includes('web:delivered'));

  // 3) Cascade Push (échec) -> WhatsApp officiel simulé (succès, coût WA capturé).
  await db.transaction(async tx =>
    setNotificationPreferences(tx, settings, {
      shopId: shop.id,
      ticketId: t1.id,
      pushEnabled: true,
      pushEndpoint: 'https://push.example/sub/123',
      whatsappEnabled: true,
      smsEnabled: true,
    }),
  );
  const waId = await seedIntent(db, settings, { shopId: shop.id, ticketId: t1.id, eventType: 'ticket.ready' });
  await dispatchIntentOnce(db, settings, {
    adapters: {
      push: simulatedAdapter('push', async () => ({ status: 'failed', providerName: 'sim:push', retryable: false, error: 'Push expiré' })),
      whatsapp: simulatedAdapter('whatsapp', async () => ({ status: 'sent', providerName: 'sim:whatsapp', providerId: 'wa-001' })),
      sms: simulatedAdapter('sms', async () => ({ status: 'sent', providerName: 'sim:sms', providerId: 'sms-should-not-run' })),
    },
  });
  const waRow = await one<{ state: string; target_channel: string; simulated: boolean; cost_cents: number; attempted_channels: string[] }>(
    db,
    'SELECT state, target_channel, simulated, cost_cents, attempted_channels FROM notification_intents WHERE id = $1',
    [waId],
  );
  assert.equal(waRow?.state, 'sent');
  assert.equal(waRow?.target_channel, 'whatsapp');
  assert.equal(waRow?.simulated, true);
  assert.equal(waRow?.cost_cents, settings.WA_UNIT_COST_CENTS);
  assert.ok(waRow?.attempted_channels.includes('push:failed'));
  assert.ok(waRow?.attempted_channels.includes('whatsapp:sent'));
});

test('T19 — timeout, reprise après crash worker, retry backoff et deadline expirée', async (t) => {
  const h = await harness();
  t.after(h.close);
  const { db, settings, login, request } = h;
  const admin = await login(sampleOwner);
  const shop = await json(await request('/shops', commerceFixture('Atelier Fiabilité', 'coiffeur'), admin), 201);
  const snap = await json(await request('/public/' + shop.slug));
  const t1 = await createTicketViaApi(h, shop.slug, snap.resources[0].id, snap.services[0].id, '+212682000201', 'Client Timeout', true);

  // 1) Timeout -> 'unknown' avec réservation maintenue, réconciliation admin 'failed' -> libération.
  const timeoutId = await seedIntent(db, settings, { shopId: shop.id, ticketId: t1.id, eventType: 'ticket.ready' });
  await dispatchIntentOnce(db, settings, {
    adapters: {
      sms: simulatedAdapter('sms', async () => {
        throw new Error('Timeout réseau simulé');
      }),
    },
  });
  const afterTimeout = await one<{ state: string; reserved_credits: number }>(
    db,
    'SELECT state, reserved_credits FROM notification_intents WHERE id = $1',
    [timeoutId],
  );
  assert.equal(afterTimeout?.state, 'unknown');
  assert.equal(afterTimeout?.reserved_credits, 1);

  const shopHeld = await one<{ sms_balance: number; sms_reserved: number }>(
    db,
    'SELECT sms_balance, sms_reserved FROM shops WHERE id = $1',
    [shop.id],
  );
  assert.equal(shopHeld?.sms_balance, 5);
  assert.equal(shopHeld?.sms_reserved, 1);

  const reconciled = await request('/admin/reconcile-intent', { shop: shop.slug, id: timeoutId, state: 'failed' }, admin);
  assert.equal(reconciled.status, 204);

  const shopReleased = await one<{ sms_balance: number; sms_reserved: number }>(
    db,
    'SELECT sms_balance, sms_reserved FROM shops WHERE id = $1',
    [shop.id],
  );
  assert.equal(shopReleased?.sms_balance, 5);
  assert.equal(shopReleased?.sms_reserved, 0);

  // 2) Reprise après crash worker : bail expiré avec réservation -> 'unknown', sans réservation -> 'pending'.
  const crashPaidId = await seedIntent(db, settings, { shopId: shop.id, ticketId: t1.id, eventType: 'ticket.ready' });
  await db.query(
    `UPDATE notification_intents SET state = 'leased', reserved_credits = 1, leased_at = now() - interval '5 minutes', lease_owner = 'dead-worker' WHERE id = $1`,
    [crashPaidId],
  );
  const crashFreeId = await seedIntent(db, settings, { shopId: shop.id, ticketId: t1.id, eventType: 'ticket.created' });
  await db.query(
    `UPDATE notification_intents SET state = 'leased', reserved_credits = 0, leased_at = now() - interval '5 minutes', lease_owner = 'dead-worker' WHERE id = $1`,
    [crashFreeId],
  );
  const recoveredCount = await recoverStaleIntents(db, 120);
  assert.equal(recoveredCount, 2);
  const paidState = await one<{ state: string }>(db, 'SELECT state FROM notification_intents WHERE id = $1', [crashPaidId]);
  const freeState = await one<{ state: string }>(db, 'SELECT state FROM notification_intents WHERE id = $1', [crashFreeId]);
  assert.equal(paidState?.state, 'unknown');
  assert.equal(freeState?.state, 'pending');
  await dispatchIntentOnce(db, settings);
  const freeDelivered = await one<{ state: string }>(db, 'SELECT state FROM notification_intents WHERE id = $1', [crashFreeId]);
  assert.equal(freeDelivered?.state, 'delivered');

  // 3) Retry temporaire avec backoff + libération de la réservation.
  const retryId = await seedIntent(db, settings, { shopId: shop.id, ticketId: t1.id, eventType: 'ticket.ready' });
  await dispatchIntentOnce(db, settings, {
    adapters: {
      sms: simulatedAdapter('sms', async () => ({
        status: 'failed',
        providerName: 'sim:sms',
        retryable: true,
        error: '429 trop de requêtes',
      })),
    },
  });
  const retryRow = await one<{ state: string; reserved_credits: number; attempts: number }>(
    db,
    'SELECT state, reserved_credits, attempts FROM notification_intents WHERE id = $1',
    [retryId],
  );
  assert.equal(retryRow?.state, 'pending');
  assert.equal(retryRow?.reserved_credits, 0);
  assert.equal(retryRow?.attempts, 1);

  // 4) Deadline dépassée -> 'expired', jamais envoyé.
  const expiredId = await seedIntent(db, settings, {
    shopId: shop.id,
    ticketId: t1.id,
    eventType: 'ticket.ready',
    deadlineOffsetSql: '-5 minutes',
  });
  await db.query('UPDATE notification_intents SET priority = 10 WHERE id = $1', [expiredId]);
  await dispatchIntentOnce(db, settings, {
    adapters: {
      sms: simulatedAdapter('sms', async () => {
        throw new Error('Ne doit jamais être appelé après deadline');
      }),
    },
  });
  const expiredRow = await one<{ state: string }>(db, 'SELECT state FROM notification_intents WHERE id = $1', [expiredId]);
  assert.equal(expiredRow?.state, 'expired');
});

test('T15/T19 — webhook authentifié HMAC, anti-rejeu, 503 sans secret, packs idempotents et adjust admin', async (t) => {
  // 1) Sans WEBHOOK_SECRET -> 503.
  const hNoSecret = await harness();
  t.after(hNoSecret.close);
  const noSecretRes = await hNoSecret.request('/webhooks/notifications/sms', {
    eventId: 'ev-0',
    providerId: 'p-0',
    outcome: 'delivered',
  });
  assert.equal(noSecretRes.status, 503);

  // 2) Avec WEBHOOK_SECRET configuré.
  const { owner, appDb, close } = await testDatabase();
  await migrate(owner);
  const db = bypassRls(appDb);
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const webhookSecret = 'noubtech-webhook-test-secret-0123456789abcdef';
  const settings = config({
    NODE_ENV: 'test',
    DATABASE_URL: 'unused',
    APP_SECRET: 'integration-only account/session secret',
    APP_URL: base,
    ADMIN_PHONES: sampleOwner,
    WELCOME_SMS: '5',
    WEBHOOK_SECRET: webhookSecret,
  });
  const codes = new Map<string, string>();
  const app = createApp(appDb, settings, async (to, code) => { codes.set(to, code); }, false);
  server.on('request', app);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await close();
  });

  const apiReq = (path: string, body?: unknown, cookie?: string) =>
    fetch(base + '/api' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const login = async (phone: string) => {
    await apiReq('/auth/request', { phone });
    const res = await apiReq('/auth/verify', { phone, code: codes.get(phone) });
    return res.headers.get('set-cookie')!.split(';')[0];
  };

  const adminCookie = await login(sampleOwner);
  const staffCookie = await login('+212682000399');
  const shop = await json(await apiReq('/shops', commerceFixture('Atelier Webhook', 'coiffeur'), adminCookie), 201);
  const snap = await json(await apiReq('/public/' + shop.slug));

  // RBAC admin refusé au non-admin.
  assert.equal((await apiReq('/admin/ledger/adjust', { shop: shop.slug, delta: 10, reason: 'test', reference: 'r-no' }, staffCookie)).status, 403);

  // Topup idempotent + conflit si même référence sur autre pack.
  const act1 = await json(await apiReq('/admin/activate', { shop: shop.slug, pack: '100', reference: 'PAY-001' }, adminCookie));
  assert.equal(act1.added, 100);
  const act2 = await json(await apiReq('/admin/activate', { shop: shop.slug, pack: '100', reference: 'PAY-001' }, adminCookie));
  assert.equal(act2.added, 0);
  assert.equal((await apiReq('/admin/activate', { shop: shop.slug, pack: '300', reference: 'PAY-001' }, adminCookie)).status, 409);

  // Création ticket + intent en état 'unknown' avec provider_id pour test webhook.
  const ticket = await json(
    await apiReq(`/public/${shop.slug}/tickets`, {
      mode: 'nouba',
      kind: 'now',
      name: 'Client Hook',
      phone: '+212682000301',
      consent: true,
      resourceId: snap.resources[0].id,
      serviceId: snap.services[0].id,
    }),
    201,
  );
  const intentId = await seedIntent(db, settings, { shopId: shop.id, ticketId: ticket.id, eventType: 'ticket.ready' });
  await dispatchIntentOnce(db, settings, {
    adapters: {
      sms: simulatedAdapter('sms', async () => {
        throw new Error('Timeout webhook test');
      }),
    },
  });
  await db.query(`UPDATE notification_intents SET provider_name = 'sms', provider_id = 'ext-msg-123' WHERE id = $1`, [intentId]);

  // Ajustement refusé si descend sous sms_reserved (solde 105, reserved 1 -> -105 refusé).
  assert.equal(
    (await apiReq('/admin/ledger/adjust', { shop: shop.slug, delta: -105, reason: 'Trop bas', reference: 'ADJ-LOW' }, adminCookie)).status,
    409,
  );
  // Ajustement valide -5.
  const adjOk = await json(await apiReq('/admin/ledger/adjust', { shop: shop.slug, delta: -5, reason: 'Régularisation', reference: 'ADJ-OK' }, adminCookie));
  assert.equal(adjOk.balance, 100);
  assert.equal(adjOk.reserved, 1);

  const rawPayload = JSON.stringify({ eventId: 'evt-abc-1', providerId: 'ext-msg-123', outcome: 'delivered' });

  // Signature absente / invalide -> 401.
  const missingSig = await fetch(base + '/api/webhooks/notifications/sms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawPayload,
  });
  assert.equal(missingSig.status, 401);

  const badSig = await fetch(base + '/api/webhooks/notifications/sms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Noubtech-Signature': '0'.repeat(64) },
    body: rawPayload,
  });
  assert.equal(badSig.status, 401);

  // Signature HMAC valide -> 200, capture ledger 1 crédit.
  const sig = signWebhookBody(webhookSecret, rawPayload);
  const okHook = await json(
    await fetch(base + '/api/webhooks/notifications/sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Noubtech-Signature': sig },
      body: rawPayload,
    }),
  );
  assert.equal(okHook.duplicate, false);

  // Replay du même eventId -> duplicate: true, aucune double capture.
  const replayHook = await json(
    await fetch(base + '/api/webhooks/notifications/sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Noubtech-Signature': sig },
      body: rawPayload,
    }),
  );
  assert.equal(replayHook.duplicate, true);

  const finalBalance = await one<{ sms_balance: number; sms_reserved: number }>(
    db,
    'SELECT sms_balance, sms_reserved FROM shops WHERE id = $1',
    [shop.id],
  );
  assert.equal(finalBalance?.sms_balance, 99);
  assert.equal(finalBalance?.sms_reserved, 0);

  const intentFinal = await one<{ state: string; captured_credits: number }>(
    db,
    'SELECT state, captured_credits FROM notification_intents WHERE id = $1',
    [intentId],
  );
  assert.equal(intentFinal?.state, 'delivered');
  assert.equal(intentFinal?.captured_credits, 1);

  // /api/pro/:shop expose bien le compteur et les statuts canaux.
  const proSnap = await json(await apiReq(`/pro/${shop.slug}`, undefined, adminCookie));
  assert.equal(proSnap.sms.balance, 99);
  assert.equal(proSnap.sms.reserved, 0);
  assert.equal(proSnap.sms.available, 99);
  assert.equal(proSnap.sms.costCents, settings.SMS_UNIT_COST_CENTS);
  assert.equal(proSnap.sms.providers.sms, 'blocked');
});
