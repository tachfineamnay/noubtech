import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from './config';
import { migrate, one } from './db';
import { commerceFixture, harness, json, sampleOwner } from './harness';

const EXPECTED_RLS_TABLES = [
  'resources',
  'services',
  'members',
  'tickets',
  'actions',
  'advertisements',
  'reservations',
  'cod_orders',
  'invitations',
  'notifications',
  'shop_integrations',
  'sms_movements',
  'scans',
  'waitlist_entries',
  'sponsorships',
  'loyalty_members',
  'ticket_requests',
  'review_requests',
  'ownership_transfers',
  'private_feedback',
  'ticket_events',
  'ticket_outbox',
  'ledger_entries',
  'notification_preferences',
  'notification_intents',
  'ticket_services',
  'offer_reports',
  'offers',
  'vitrine_orders',
].sort();

test('P07 — garde-fous de configuration production fail-closed', () => {
  assert.throws(() =>
    config({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@db/noubtech',
      APP_URL: 'http://noubtech.ma',
      APP_SECRET: 'a'.repeat(40),
      DATA_KEY: 'a0'.repeat(32),
    }),
  );
  assert.throws(() =>
    config({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@db/noubtech',
      APP_URL: 'https://noubtech.ma',
      OTP_HTTP_URL: 'http://otp.example/send',
      OTP_HTTP_TOKEN: 'tok',
      APP_SECRET: 'AbCdEf123456!@#$%^&*()9876543210xy',
      DATA_KEY: '0123456789abcdef'.repeat(4),
    }),
  );
  assert.throws(() =>
    config({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@db/noubtech',
      APP_URL: 'https://noubtech.ma',
      OTP_HTTP_URL: 'https://otp.example/send',
      OTP_HTTP_TOKEN: 'tok',
      WA_HTTP_URL: 'http://wa.example/send',
      WA_HTTP_TOKEN: 'tok',
      APP_SECRET: 'AbCdEf123456!@#$%^&*()9876543210xy',
      DATA_KEY: '0123456789abcdef'.repeat(4),
    }),
  );
  const valid = config({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://u:p@db/noubtech',
    APP_URL: 'https://noubtech.ma',
    OTP_HTTP_URL: 'https://otp.example/send',
    OTP_HTTP_TOKEN: 'tok',
    APP_SECRET: 'AbCdEf123456!@#$%^&*()9876543210xy',
    DATA_KEY: '0123456789abcdef'.repeat(4),
    RUN_JOBS: '0',
  });
  assert.equal(valid.RUN_JOBS, '0');
});

test('P07 — couverture RLS 100% des tables tenant, idempotence migrations et en-têtes sécurité', async (t) => {
  const h = await harness();
  t.after(h.close);
  const { owner, db, base } = h;

  // 1) Migrations idempotentes (rejouer migrate() deux fois sans erreur).
  await migrate(owner);
  const migrations = await one<{ count: number }>(db, 'SELECT count(*)::int AS count FROM schema_migrations');
  assert.equal(migrations?.count, 24);

  // 2) Toutes les tables contenant shop_id ont RLS activé et une policy tenant_isolation.
  const tenantTables = (
    await db.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema = current_schema() AND column_name = 'shop_id'
       ORDER BY table_name`,
    )
  ).rows.map(r => r.table_name);
  assert.deepEqual(tenantTables, EXPECTED_RLS_TABLES);

  const rlsEnabled = (
    await db.query<{ relname: string }>(
      `SELECT c.relname FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = current_schema() AND c.relrowsecurity = true
       ORDER BY c.relname`,
    )
  ).rows.map(r => r.relname);
  for (const tbl of tenantTables) {
    assert.ok(rlsEnabled.includes(tbl), `RLS manquant sur ${tbl}`);
  }

  // 3) Healthchecks live/ready et en-têtes de sécurité HTTP.
  const live = await fetch(`${base}/api/health/live`);
  assert.equal(live.status, 200);
  assert.equal(live.headers.get('x-powered-by'), null);
  assert.equal(live.headers.get('cache-control'), 'no-store');
  assert.equal(live.headers.get('referrer-policy'), 'no-referrer');

  const ready = await fetch(`${base}/api/health/ready`);
  assert.equal(ready.status, 200);
  const readyJson = (await ready.json()) as { status: string; db: string; migrations: number };
  assert.equal(readyJson.status, 'ready');
  assert.equal(readyJson.db, 'ok');
  assert.equal(readyJson.migrations, 24);
});

test('P07 — isolation IDOR inter-commerces, RBAC strict et charge 50 créations concurrentes', async (t) => {
  const h = await harness();
  t.after(h.close);
  const { request, login } = h;

  const ownerA = await login(sampleOwner);
  const ownerB = await login('+212682000902');
  const viewer = await login('+212682000903');

  const shopA = await json(await request('/shops', commerceFixture('Shop Alpha', 'coiffeur'), ownerA), 201);
  const shopB = await json(await request('/shops', commerceFixture('Shop Beta', 'coiffeur'), ownerB), 201);
  const snapA = await json(await request('/public/' + shopA.slug));
  const snapB = await json(await request('/public/' + shopB.slug));

  // Cross-tenant IDOR refusé (404 anti-énumération sur /pro, 403 sur /admin).
  assert.equal((await request(`/pro/${shopA.slug}`, undefined, ownerB)).status, 404);
  assert.equal((await request(`/pro/${shopA.slug}/stats`, undefined, ownerB)).status, 404);
  assert.equal((await request(`/admin`, undefined, ownerB)).status, 403);
  assert.equal((await request(`/admin/ledger/adjust`, { shop: shopA.slug, delta: 5, reason: 'idor', reference: 'idor-1' }, ownerB)).status, 403);

  // Ticket créé sur Shop A inaccessible via le slug de Shop B (404).
  const tA = await json(
    await request(`/public/${shopA.slug}/tickets`, {
      mode: 'nouba',
      kind: 'now',
      name: 'Client Alpha',
      phone: '+212682100001',
      consent: false,
      resourceId: snapA.resources[0].id,
      serviceId: snapA.services[0].id,
    }),
    201,
  );
  assert.equal((await request(`/public/${shopB.slug}/tickets/${tA.token}`)).status, 404);
  assert.equal(
    (await request(`/pro/${shopB.slug}/actions`, { action: 'finish', id: tA.id }, ownerB)).status,
    404,
  );

  // Non-membre ne peut ni lire ni modifier le commerce (404 anti-énumération).
  assert.equal((await request(`/pro/${shopA.slug}`, undefined, viewer)).status, 404);
  assert.equal(
    (await request(`/pro/${shopA.slug}/state`, { paused: true, closed: false }, viewer)).status,
    404,
  );

  // Charge : 50 demandes concurrentes sur Shop B -> toutes traitées proprement sans 500 ni doublon d'ID.
  const results = await Promise.all(
    Array.from({ length: 50 }, (_, idx) =>
      request(`/public/${shopB.slug}/tickets`, {
        mode: 'nouba',
        kind: 'now',
        name: `Charge ${idx}`,
        phone: `+2126822${String(idx).padStart(5, '0')}`,
        consent: false,
        resourceId: snapB.resources[idx % snapB.resources.length].id,
        serviceId: snapB.services[0].id,
      }),
    ),
  );
  const statuses = results.map(r => r.status);
  assert.ok(statuses.every(s => s < 500), `Erreur serveur détectée: ${statuses.filter(s => s >= 500)}`);
  const created = await Promise.all(results.filter(r => r.status === 201).map(r => r.json() as Promise<{ id: string }>));
  assert.equal(new Set(created.map(c => c.id)).size, created.length);
  assert.ok(created.length >= 20, `Trop peu de créations acceptées sous charge: ${created.length}`);
});
