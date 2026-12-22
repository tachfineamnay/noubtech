import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createApp } from './app';
import { config } from './config';
import { withTenant, type Database } from './db';
import { commerceFixture, harness, json, sampleOwner } from './harness';

const TENANT_TABLES = [
  'resources',
  'services',
  'members',
  'tickets',
  'actions',
  'advertisements',
  'reservations',
  'invitations',
  'notifications',
  'sms_movements',
  'scans',
  'ticket_requests',
  'review_requests',
  'private_feedback',
] as const;

test('P00 socle : healthchecks, FK/RLS multi-tenant, immuabilité audit et T13–T14 côté staff', async t => {
  const h = await harness();
  t.after(h.close);
  const { db, request, login } = h;

  const owner = await login(sampleOwner);
  const otherOwnerPhone = '+212622000101';
  const otherOwner = await login(otherOwnerPhone);

  const salonA = await json(await request('/shops', commerceFixture('Salon P00 A', 'coiffeur', ['Chaise 1', 'Chaise 2']), owner), 201);
  const salonB = await json(await request('/shops', commerceFixture('Salon P00 B', 'coiffeur', ['Chaise B1']), otherOwner), 201);
  const pubA = await json(await request('/public/' + salonA.slug));
  const pubB = await json(await request('/public/' + salonB.slug));

  const chaise1 = pubA.resources.find((r: { name: string }) => r.name === 'Chaise 1');
  const chaise2 = pubA.resources.find((r: { name: string }) => r.name === 'Chaise 2');
  const serviceA = pubA.services[0];
  const chaiseB1 = pubB.resources[0];
  const serviceB = pubB.services[0];

  const ticketA1 = await json(await request('/public/' + salonA.slug + '/tickets', {
    name: 'Amine', phone: '+212680111001', resourceId: chaise1.id, serviceId: serviceA.id,
  }), 201);
  const ticketA2 = await json(await request('/public/' + salonA.slug + '/tickets', {
    name: 'Salma', phone: '+212680111002', resourceId: chaise2.id, serviceId: serviceA.id,
  }), 201);
  const ticketB1 = await json(await request('/public/' + salonB.slug + '/tickets', {
    name: 'Youssef', phone: '+212680111003', resourceId: chaiseB1.id, serviceId: serviceB.id,
  }), 201);

  await t.test('healthchecks live et ready (nominal 200 et dégradé 503)', async () => {
    const health = await json(await request('/health'));
    assert.equal(health.status, 'ok');
    const live = await json(await request('/health/live'));
    assert.equal(live.status, 'ok');
    const ready = await json(await request('/health/ready'));
    assert.equal(ready.status, 'ready');
    assert.equal(ready.db, 'ok');
    assert.ok(ready.migrations >= 7, `attendu >= 7 migrations, reçu ${ready.migrations}`);

    const brokenDb: Database = {
      query: async () => { throw new Error('DB down'); },
      transaction: async () => { throw new Error('DB down'); },
    };
    const brokenSettings = config({
      NODE_ENV: 'test',
      DATABASE_URL: 'unused',
      APP_SECRET: 'test-only-healthcheck-secret-value',
    });
    const brokenServer = createServer(createApp(brokenDb, brokenSettings)).listen(0, '127.0.0.1');
    try {
      await new Promise<void>(resolve => brokenServer.once('listening', resolve));
      const addr = brokenServer.address();
      assert(addr && typeof addr !== 'string');
      const downBase = `http://127.0.0.1:${addr.port}/api`;
      const liveDown = await fetch(downBase + '/health/live');
      assert.equal(liveDown.status, 200);
      const readyDown = await fetch(downBase + '/health/ready');
      assert.equal(readyDown.status, 503);
      assert.deepEqual(await readyDown.json(), { status: 'unavailable', db: 'error' });
    } finally {
      brokenServer.closeAllConnections();
      await new Promise<void>(resolve => brokenServer.close(() => resolve()));
    }
  });

  await t.test('intégrité des clés étrangères composites multi-tenant', async () => {
    // Ticket dans salonA référençant la ressource de salonB
    await assert.rejects(
      db.query(
        `INSERT INTO tickets (id,shop_id,resource_id,service_id,mode,name,status)
         VALUES ($1,$2,$3,$4,'nouba','Cross','present')`,
        [randomUUID(), salonA.id, chaiseB1.id, serviceA.id],
      ),
      (err: { code?: string }) => err.code === '23503',
    );
    // Ticket dans salonA référençant le service de salonB
    await assert.rejects(
      db.query(
        `INSERT INTO tickets (id,shop_id,resource_id,service_id,mode,name,status)
         VALUES ($1,$2,$3,$4,'nouba','Cross','present')`,
        [randomUUID(), salonA.id, chaise1.id, serviceB.id],
      ),
      (err: { code?: string }) => err.code === '23503',
    );
    // Membre dans salonA affecté à la ressource de salonB
    const outsiderUser = (await db.query<{ id: string }>('SELECT id FROM pro_users WHERE phone=$1', [otherOwnerPhone])).rows[0];
    await assert.rejects(
      db.query(
        `INSERT INTO members (shop_id,user_id,role,resource_id) VALUES ($1,$2,'employee',$3)`,
        [salonA.id, outsiderUser.id, chaiseB1.id],
      ),
      (err: { code?: string }) => err.code === '23503',
    );
    // Réservation mélangeant shopA et ticketB
    await assert.rejects(
      db.query(
        `INSERT INTO reservations (ticket_id,shop_id,resource_id,starts_at,ends_at)
         VALUES ($1,$2,$3,now(),now()+interval '30 minutes')`,
        [ticketB1.id, salonA.id, chaise1.id],
      ),
      (err: { code?: string }) => err.code === '23503',
    );
  });

  await t.test('PostgreSQL RLS activée sur toutes les tables tenant et fail-closed sous rôle non-propriétaire', async () => {
    const rlsRows = (await db.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT c.relname, c.relrowsecurity
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = current_schema() AND c.relname = ANY($1::text[])`,
      [TENANT_TABLES],
    )).rows;
    assert.equal(rlsRows.length, TENANT_TABLES.length);
    for (const row of rlsRows) {
      assert.equal(row.relrowsecurity, true, `RLS désactivée sur ${row.relname}`);
    }

    await db.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'noubtech_rls_check') THEN
        CREATE ROLE noubtech_rls_check NOLOGIN NOINHERIT;
      END IF;
    END $$`);
    await db.query('GRANT USAGE ON SCHEMA public TO noubtech_rls_check');
    await db.query('GRANT SELECT, INSERT ON tickets, resources, services, actions TO noubtech_rls_check');

    // Sans contexte app.shop_id : 0 ligne visible et INSERT refusé
    await db.transaction(async tx => {
      await tx.query('SET LOCAL ROLE noubtech_rls_check');
      const count = (await tx.query<{ count: number }>('SELECT count(*)::int AS count FROM tickets')).rows[0].count;
      assert.equal(count, 0);
      await assert.rejects(
        tx.query(
          `INSERT INTO tickets (id,shop_id,resource_id,service_id,mode,name,status)
           VALUES ($1,$2,$3,$4,'nouba','Blocked','present')`,
          [randomUUID(), salonA.id, chaise1.id, serviceA.id],
        ),
        (err: { code?: string }) => err.code === '42501',
      );
    });

    // Avec withTenant(salonA) : uniquement salonA visible, écriture vers salonB refusée
    await withTenant(db, salonA.id, async tx => {
      await tx.query('SET LOCAL ROLE noubtech_rls_check');
      const rows = (await tx.query<{ shop_id: string }>('SELECT shop_id FROM tickets')).rows;
      assert.equal(rows.length, 2);
      assert.ok(rows.every(r => r.shop_id === salonA.id));
      await assert.rejects(
        tx.query(
          `INSERT INTO tickets (id,shop_id,resource_id,service_id,mode,name,status)
           VALUES ($1,$2,$3,$4,'nouba','CrossRLS','present')`,
          [randomUUID(), salonB.id, chaiseB1.id, serviceB.id],
        ),
        (err: { code?: string }) => err.code === '42501',
      );
    });

    // Avec withTenant(salonB) : uniquement salonB visible
    await withTenant(db, salonB.id, async tx => {
      await tx.query('SET LOCAL ROLE noubtech_rls_check');
      const rows = (await tx.query<{ shop_id: string }>('SELECT shop_id FROM tickets')).rows;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].shop_id, salonB.id);
    });
  });

  await t.test('T13 côté staff : invitations vérifiées, délégation, multi-commerces et révocation immédiate', async () => {
    const invite = async (shopSlug: string, phone: string, role: string, permissions: object = {}, resource_id?: string, inviter = owner) => {
      const created = await json(await request(`/pro/${shopSlug}/team/invite`, { phone, role, permissions, resource_id }, inviter), 201);
      return { url: created.url as string, key: new URL(created.url).pathname.split('/').at(-1)! };
    };

    // Invitation expirée refusée
    const expiredPhone = '+212633000101';
    const expiredInvite = await invite(salonA.slug, expiredPhone, 'secretary');
    await db.query(`UPDATE invitations SET expires_at=now()-interval '1 minute' WHERE shop_id=$1 AND phone=$2`, [salonA.id, expiredPhone]);
    const expiredCookie = await login(expiredPhone);
    assert.equal((await request('/invitation/' + expiredInvite.key, {}, expiredCookie)).status, 404);

    // Invitation révoquée refusée
    const revokedPhone = '+212633000102';
    const revokedInvite = await invite(salonA.slug, revokedPhone, 'secretary');
    const teamBeforeRevoke = await json(await request(`/pro/${salonA.slug}/team`, undefined, owner));
    const targetInvite = teamBeforeRevoke.invitations.find((i: { phone?: string }) => i.phone === revokedPhone);
    assert(targetInvite);
    const delRes = await fetch(`${h.base}/api/pro/${salonA.slug}/team/invite/${targetInvite.digest}`, {
      method: 'DELETE', headers: { cookie: owner },
    });
    assert.equal(delRes.status, 204);
    const revokedCookie = await login(revokedPhone);
    assert.equal((await request('/invitation/' + revokedInvite.key, {}, revokedCookie)).status, 404);

    // Multi-commerces : otherOwner (owner de salonB) est invité en secrétaire (numéros masqués) sur salonA
    const dualInvite = await invite(salonA.slug, otherOwnerPhone, 'secretary', { numbers: false });
    assert.equal((await request('/invitation/' + dualInvite.key, {}, owner)).status, 404); // mauvais numéro
    await json(await request('/invitation/' + dualInvite.key, {}, otherOwner));
    assert.equal((await request('/invitation/' + dualInvite.key, {}, otherOwner)).status, 404); // usage unique

    const dualViewA = await json(await request(`/pro/${salonA.slug}`, undefined, otherOwner));
    assert.equal(dualViewA.member.role, 'secretary');
    assert(!JSON.stringify(dualViewA).includes('+212680111001'));
    assert.equal((await request(`/pro/${salonA.slug}/stats`, undefined, otherOwner)).status, 403);
    assert.equal((await request(`/pro/${salonA.slug}/team`, undefined, otherOwner)).status, 403);
    assert.equal((await request(`/pro/${salonA.slug}/settings`, { name: 'Hack' }, otherOwner)).status, 403);

    // Retrait de otherOwner dans salonA : coupe immédiatement salonA, conserve accès owner sur salonB
    const otherUserId = dualViewA.member.id;
    assert.equal((await request(`/pro/${salonA.slug}/team/${otherUserId}`, { action: 'remove' }, owner)).status, 204);
    assert.equal((await request(`/pro/${salonA.slug}`, undefined, otherOwner)).status, 404);
    assert.equal((await request(`/pro/${salonA.slug}/actions`, { action: 'absent', id: ticketA1.id }, otherOwner)).status, 404);
    assert.equal((await request(`/pro/${salonA.slug}/qr`, undefined, otherOwner)).status, 404);
    // Accès owner à salonB intact
    const ownViewB = await json(await request(`/pro/${salonB.slug}`, undefined, otherOwner));
    assert.equal(ownViewB.member.role, 'owner');
    assert.equal(ownViewB.tickets.length, 1);

    // Manager : garde-fous d'escalade et auto-modification
    const managerPhone = '+212633000103';
    const mgrInvite = await invite(salonA.slug, managerPhone, 'manager', { sms: false });
    const manager = await login(managerPhone);
    await json(await request('/invitation/' + mgrInvite.key, {}, manager));
    const mgrSnap = await json(await request(`/pro/${salonA.slug}`, undefined, manager));
    const ownerSnap = await json(await request(`/pro/${salonA.slug}`, undefined, owner));
    // Ne peut pas modifier/retirer owner
    assert.equal((await request(`/pro/${salonA.slug}/team/${ownerSnap.member.id}`, { action: 'remove' }, manager)).status, 403);
    // Ne peut pas s'auto-modifier
    assert.equal((await request(`/pro/${salonA.slug}/team/${mgrSnap.member.id}`, { action: 'suspend' }, manager)).status, 403);
    // Ne peut pas inviter un autre manager
    assert.equal((await request(`/pro/${salonA.slug}/team/invite`, { phone: '+212633000104', role: 'manager' }, manager)).status, 403);
    // Ne peut pas déléguer sms=true qu'il ne détient pas
    assert.equal((await request(`/pro/${salonA.slug}/team/invite`, {
      phone: '+212633000104', role: 'secretary', permissions: { sms: true },
    }, manager)).status, 403);

    // Employé confiné à Chaise 1
    const empPhone = '+212633000105';
    const empInvite = await invite(salonA.slug, empPhone, 'employee', {}, chaise1.id);
    const employee = await login(empPhone);
    await json(await request('/invitation/' + empInvite.key, {}, employee));
    const empView = await json(await request(`/pro/${salonA.slug}`, undefined, employee));
    assert.deepEqual(empView.resources.map((r: { id: string }) => r.id), [chaise1.id]);
    assert.deepEqual(empView.tickets.map((tk: { id: string }) => tk.id), [ticketA1.id]);
    assert.equal((await request(`/pro/${salonA.slug}/actions`, { action: 'absent', id: ticketA2.id }, employee)).status, 404);
    assert.equal((await request(`/pro/${salonA.slug}/actions`, {
      action: 'next', resourceId: chaise2.id, activeId: null, candidateId: null,
    }, employee)).status, 404);
    assert.equal((await request(`/pro/${salonA.slug}/tickets`, {
      name: 'CrossSeat', resourceId: chaise2.id, serviceId: serviceA.id,
    }, employee)).status, 404);
  });

  await t.test('T14 côté staff : audit signé, métadonnées, conservation après retrait et immuabilité SQL', async () => {
    const ownerView = await json(await request(`/pro/${salonA.slug}`, undefined, owner));
    const actionsA = (await db.query<{ actor_id: string | null; action: string; meta: Record<string, unknown> }>(
      `SELECT actor_id, action, meta FROM actions WHERE shop_id=$1 ORDER BY id`, [salonA.id],
    )).rows;
    assert.ok(actionsA.some(a => a.action === 'création' && a.actor_id === ownerView.member.id));
    assert.ok(actionsA.some(a => a.action === 'invitation équipe' && a.meta?.role === 'secretary'));
    assert.ok(actionsA.some(a => a.action === 'invitation révoquée' && a.meta?.role === 'secretary'));
    assert.ok(actionsA.some(a => a.action === 'invitation acceptée' && a.meta?.role === 'manager'));
    assert.ok(actionsA.some(a => a.action.startsWith('équipe · remove ·') && a.meta?.action === 'remove' && a.meta?.previous_role === 'secretary'));

    // Aucun numéro de téléphone dans actions.meta
    assert(!JSON.stringify(actionsA.map(a => a.meta)).includes('+212'));

    // L'historique conserve l'actor_id du membre retiré (otherOwner)
    const otherUserId = (await db.query<{ id: string }>('SELECT id FROM pro_users WHERE phone=$1', [otherOwnerPhone])).rows[0].id;
    assert.ok(actionsA.some(a => a.action === 'invitation acceptée' && a.actor_id === otherUserId));

    // L'employé Chaise 1 ne voit aucune entrée d'équipe ni d'action liée à Chaise 2
    const empPhone = '+212633000105';
    const employee = await login(empPhone);
    const empView = await json(await request(`/pro/${salonA.slug}`, undefined, employee));
    assert.ok(empView.journal.every((entry: { ticket_id: string | null }) => entry.ticket_id !== null && entry.ticket_id !== ticketA2.id));
    assert.ok(!empView.journal.some((entry: { action: string }) => entry.action.includes('invitation')));

    // Immuabilité SQL : UPDATE sur actions doit échouer
    await assert.rejects(
      db.query(`UPDATE actions SET action='tampered' WHERE shop_id=$1`, [salonA.id]),
      (err: { code?: string }) => err.code === '55000',
    );
  });

  await t.test('sessions hachées : aucun jeton brut stocké en base', async () => {
    const rawToken = owner.split('=')[1];
    const hits = (await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM sessions WHERE digest=$1`, [rawToken],
    )).rows[0].count;
    assert.equal(hits, 0);
  });
});
