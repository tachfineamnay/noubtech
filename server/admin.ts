import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from './auth';
import { log, shopBySlug, touch, assertModulesFree } from './commerce';
import type { Config } from './config';
import { bypassRls, one, type Database } from './db';
import { HttpError, route } from './http';
import { adjustCredits, getLedgerSummary, topupCredits } from './ledger';
import { decrypt, slug, text, uuid } from './model';
import { settleIntent } from './notifications';
import { providerStatus } from './providers';
import { settle } from './sms';

type AdminScope = 'real' | 'demo' | 'all';

function parseScope(raw: unknown): AdminScope {
  if (raw === 'demo') return 'demo';
  if (raw === 'all') return 'all';
  return 'real';
}

function scopeClause(scope: AdminScope, alias = 's'): string {
  if (scope === 'demo') return `${alias}.demo = true`;
  if (scope === 'all') return 'true';
  return `${alias}.demo = false`;
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `••••${digits.slice(-4)}`;
}

async function getScopedLedgerSummary(db: Database, scope: AdminScope) {
  if (scope === 'all') return getLedgerSummary(db);
  const where = scope === 'demo' ? 's.demo = true' : 's.demo = false';
  const totals = await one<{
    topup: number;
    reserve: number;
    capture: number;
    release: number;
    adjust: number;
    total_cost_cents: number;
  }>(
    db,
    `SELECT
      COALESCE(SUM(l.amount) FILTER (WHERE l.entry_type = 'topup'), 0)::int AS topup,
      COALESCE(SUM(-l.amount) FILTER (WHERE l.entry_type = 'reserve'), 0)::int AS reserve,
      COALESCE(SUM(-l.amount) FILTER (WHERE l.entry_type = 'capture'), 0)::int AS capture,
      COALESCE(SUM(l.amount) FILTER (WHERE l.entry_type = 'release'), 0)::int AS release,
      COALESCE(SUM(l.amount) FILTER (WHERE l.entry_type = 'adjust'), 0)::int AS adjust,
      COALESCE(SUM(l.unit_cost_cents * (-l.amount)) FILTER (WHERE l.entry_type = 'capture'), 0)::int AS total_cost_cents
     FROM ledger_entries l
     JOIN shops s ON s.id = l.shop_id
     WHERE ${where}`,
  );
  const recent = (
    await db.query(
      `SELECT l.id, l.shop_id, s.slug, l.entry_type, l.amount, l.balance_after, l.reserved_after,
              l.unit_cost_cents, l.channel, l.reference, l.pack_id, l.meta, l.created_at
       FROM ledger_entries l
       JOIN shops s ON s.id = l.shop_id
       WHERE ${where}
       ORDER BY l.id DESC LIMIT 40`,
    )
  ).rows;
  return {
    totals: totals ?? { topup: 0, reserve: 0, capture: 0, release: 0, adjust: 0, total_cost_cents: 0 },
    recent,
  };
}

function computeAutonomy(row: {
  closed: boolean;
  resources_count: number;
  services_count: number;
  members_active: number;
  scans_total: number;
  qr_tickets_total: number;
  tickets_7d: number;
  support_14d: number;
  reviews_enabled: boolean;
  google_configured: boolean;
  open_incidents: number;
}) {
  const configured = row.resources_count >= 1 && row.services_count >= 1 && (!row.reviews_enabled || row.google_configured);
  const qrUsed = row.scans_total > 0 || row.qr_tickets_total > 0;
  const activeWeek = row.tickets_7d >= 1;
  const noSupportNeeded = row.support_14d === 0;
  const healthy = row.open_incidents === 0 && !row.closed && row.members_active >= 1;
  const checks = [
    { key: 'configured', label: 'Configuration métier complète', ok: configured },
    { key: 'qr', label: 'QR ou lien public utilisé', ok: qrUsed },
    { key: 'active_7d', label: 'Activité client sur 7 jours', ok: activeWeek },
    { key: 'no_support', label: '0 intervention support (14 j)', ok: noSupportNeeded },
    { key: 'healthy', label: 'Ouvert, équipe active et sans incident', ok: healthy },
  ];
  const score = checks.filter(item => item.ok).length;
  const autonomous = !row.closed && configured && qrUsed && activeWeek && noSupportNeeded;
  return { score, total: checks.length, autonomous, checks };
}

type ShopMetricRow = {
  id: string;
  slug: string;
  name: string;
  city: string;
  template: string;
  pattern: string;
  mode: string;
  plan: 'free' | 'premium';
  nouba_enabled: boolean;
  wajed_enabled: boolean;
  reviews_enabled: boolean;
  paused: boolean;
  closed: boolean;
  demo: boolean;
  sms_balance: number;
  sms_reserved: number;
  google_configured: boolean;
  has_logo: boolean;
  created_at: string;
  resources_count: number;
  services_count: number;
  members_active: number;
  scans_total: number;
  tickets_total: number;
  tickets_7d: number;
  tickets_30d: number;
  tickets_done: number;
  tickets_active: number;
  tickets_delayed: number;
  tickets_locked_pickup: number;
  qr_tickets_total: number;
  distinct_weeks_30d: number;
  reviews_total: number;
  reviews_clicks: number;
  reviews_unread: number;
  packs_bought: number;
  open_incidents: number;
  support_14d: number;
  last_ticket_at: string | null;
};

async function queryShopMetrics(db: Database, whereSql: string): Promise<ShopMetricRow[]> {
  return (
    await db.query<ShopMetricRow>(
      `SELECT
        s.id, s.slug, s.name, s.city, s.template, s.pattern, s.mode, s.plan,
        s.nouba_enabled, s.wajed_enabled, s.reviews_enabled,
        s.paused, s.closed, s.demo,
        s.sms_balance, s.sms_reserved,
        (s.google_review_url IS NOT NULL AND s.google_review_url <> '') AS google_configured,
        (s.logo IS NOT NULL AND s.logo <> '') AS has_logo,
        s.created_at,
        COALESCE(res.cnt, 0)::int AS resources_count,
        COALESCE(srv.cnt, 0)::int AS services_count,
        COALESCE(mem.cnt, 0)::int AS members_active,
        COALESCE(sc.total, 0)::int AS scans_total,
        COALESCE(tk.total, 0)::int AS tickets_total,
        COALESCE(tk.d7, 0)::int AS tickets_7d,
        COALESCE(tk.d30, 0)::int AS tickets_30d,
        COALESCE(tk.done, 0)::int AS tickets_done,
        COALESCE(tk.active, 0)::int AS tickets_active,
        COALESCE(tk.delayed, 0)::int AS tickets_delayed,
        COALESCE(tk.locked_pickup, 0)::int AS tickets_locked_pickup,
        COALESCE(tk.qr_total, 0)::int AS qr_tickets_total,
        COALESCE(tk.weeks_30d, 0)::int AS distinct_weeks_30d,
        COALESCE(rv.total, 0)::int AS reviews_total,
        COALESCE(rv.clicks, 0)::int AS reviews_clicks,
        COALESCE(pf.unread, 0)::int AS reviews_unread,
        COALESCE(pk.cnt, 0)::int AS packs_bought,
        (COALESCE(ni.inc, 0) + COALESCE(nt.inc, 0))::int AS open_incidents,
        COALESCE(sup.cnt, 0)::int AS support_14d,
        tk.last_at AS last_ticket_at
      FROM shops s
      LEFT JOIN (SELECT shop_id, count(*)::int AS cnt FROM resources GROUP BY shop_id) res ON res.shop_id = s.id
      LEFT JOIN (SELECT shop_id, count(*)::int AS cnt FROM services GROUP BY shop_id) srv ON srv.shop_id = s.id
      LEFT JOIN (SELECT shop_id, count(*)::int AS cnt FROM members WHERE active GROUP BY shop_id) mem ON mem.shop_id = s.id
      LEFT JOIN (SELECT shop_id, SUM(hits)::int AS total FROM scans GROUP BY shop_id) sc ON sc.shop_id = s.id
      LEFT JOIN (
        SELECT
          shop_id,
          count(*)::int AS total,
          count(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS d7,
          count(*) FILTER (WHERE created_at >= now() - interval '30 days')::int AS d30,
          count(*) FILTER (WHERE status IN ('done','picked_up'))::int AS done,
          count(*) FILTER (WHERE status NOT IN ('done','picked_up','absent','cancelled','no_show'))::int AS active,
          count(*) FILTER (WHERE delay_count > 0)::int AS delayed,
          count(*) FILTER (WHERE pickup_locked_until IS NOT NULL AND pickup_locked_until > now())::int AS locked_pickup,
          count(*) FILTER (WHERE origin IN ('onsite_qr','remote'))::int AS qr_total,
          count(DISTINCT date_trunc('week', created_at)) FILTER (WHERE created_at >= now() - interval '30 days')::int AS weeks_30d,
          max(created_at) AS last_at
        FROM tickets
        WHERE mode <> 'cod'
        GROUP BY shop_id
      ) tk ON tk.shop_id = s.id
      LEFT JOIN (
        SELECT shop_id, count(*)::int AS total, count(*) FILTER (WHERE clicked_at IS NOT NULL)::int AS clicks
        FROM review_requests
        GROUP BY shop_id
      ) rv ON rv.shop_id = s.id
      LEFT JOIN (
        SELECT shop_id, count(*)::int AS unread
        FROM private_feedback
        WHERE read_at IS NULL
        GROUP BY shop_id
      ) pf ON pf.shop_id = s.id
      LEFT JOIN (
        SELECT shop_id, count(*)::int AS cnt
        FROM sms_movements
        WHERE kind = 'pack'
        GROUP BY shop_id
      ) pk ON pk.shop_id = s.id
      LEFT JOIN (
        SELECT shop_id, count(*)::int AS inc
        FROM notification_intents
        WHERE state IN ('failed','unknown','no_balance','blocked','expired')
        GROUP BY shop_id
      ) ni ON ni.shop_id = s.id
      LEFT JOIN (
        SELECT shop_id, count(*)::int AS inc
        FROM notifications
        WHERE state IN ('failed','unknown','no_balance','disabled')
        GROUP BY shop_id
      ) nt ON nt.shop_id = s.id
      LEFT JOIN (
        SELECT shop_id, count(*)::int AS cnt
        FROM actions
        WHERE created_at >= now() - interval '14 days'
          AND (meta->>'source' = 'admin_support' OR action LIKE 'suspension admin%')
        GROUP BY shop_id
      ) sup ON sup.shop_id = s.id
      WHERE ${whereSql}
      ORDER BY s.name, s.id`,
    )
  ).rows;
}

export function adminRoutes(database: Database, config: Config) {
  const db = bypassRls(database);
  const router = Router();
  router.use('/admin', (req, res, next) => {
    void currentUser(db, config, req)
      .then(user => {
        if (!config.ADMIN_PHONES.split(',').map(value => value.trim()).includes(user.phone)) {
          throw new HttpError(403, 'Espace réservé à l’administration.');
        }
        res.locals.admin = user;
        next();
      })
      .catch(next);
  });

  router.get('/admin', route(async (req, res) => {
    const scope = parseScope(req.query.scope);
    const whereSql = scopeClause(scope, 's');
    const pingStart = Date.now();
    await db.query('SELECT 1');
    const dbLatencyMs = Date.now() - pingStart;

    const scopeCounts = await one<{ real: number; demo: number; all: number }>(
      db,
      `SELECT
        count(*) FILTER (WHERE demo = false)::int AS real,
        count(*) FILTER (WHERE demo = true)::int AS demo,
        count(*)::int AS all
       FROM shops`,
    );

    const shopRows = await queryShopMetrics(db, whereSql);
    const shops = shopRows.map(row => {
      const autonomy = computeAutonomy(row);
      return {
        ...row,
        autonomy_score: autonomy.score,
        autonomy_total: autonomy.total,
        autonomous: autonomy.autonomous,
      };
    });

    const packs = (
      await db.query<{
        id: string;
        credits: number;
        price_dh: number;
        sales_count: number;
        credits_sold: number;
        revenue_dh: number;
      }>(
        `SELECT
          p.id, p.credits, p.price_dh,
          COALESCE(m.sales_count, 0)::int AS sales_count,
          COALESCE(m.credits_sold, 0)::int AS credits_sold,
          (COALESCE(m.sales_count, 0) * p.price_dh)::int AS revenue_dh
         FROM sms_packs p
         LEFT JOIN (
           SELECT sm.pack_id, count(*)::int AS sales_count, COALESCE(SUM(sm.delta), 0)::int AS credits_sold
           FROM sms_movements sm
           JOIN shops s ON s.id = sm.shop_id
           WHERE sm.kind = 'pack' AND sm.pack_id IS NOT NULL AND ${whereSql}
           GROUP BY sm.pack_id
         ) m ON m.pack_id = p.id
         ORDER BY p.credits`,
      )
    ).rows;

    const failures = (
      await db.query(
        `SELECT n.id, s.slug, n.event, n.state, n.attempt_at
         FROM notifications n JOIN shops s ON s.id = n.shop_id
         WHERE n.state IN ('failed', 'unknown', 'no_balance', 'disabled') AND ${whereSql}
         ORDER BY n.attempt_at DESC LIMIT 100`,
      )
    ).rows;

    const intentFailures = (
      await db.query(
        `SELECT i.id, s.slug, i.event_type, i.target_channel, i.state, i.reserved_credits,
                i.simulated, i.last_error, i.updated_at
         FROM notification_intents i JOIN shops s ON s.id = i.shop_id
         WHERE i.state IN ('failed', 'unknown', 'no_balance', 'blocked', 'expired') AND ${whereSql}
         ORDER BY i.updated_at DESC LIMIT 100`,
      )
    ).rows;

    const ledger = await getScopedLedgerSummary(db, scope);

    const costsByChannel = (
      await db.query<{ channel: string; captures: number; credits: number; cost_cents: number }>(
        `SELECT
          COALESCE(l.channel, 'autre') AS channel,
          count(*)::int AS captures,
          COALESCE(SUM(-l.amount), 0)::int AS credits,
          COALESCE(SUM(l.unit_cost_cents * (-l.amount)), 0)::int AS cost_cents
         FROM ledger_entries l
         JOIN shops s ON s.id = l.shop_id
         WHERE l.entry_type = 'capture' AND ${whereSql}
         GROUP BY COALESCE(l.channel, 'autre')
         ORDER BY cost_cents DESC, channel`,
      )
    ).rows;

    const recentAudit = (
      await db.query<{
        id: string;
        slug: string;
        shop_name: string;
        action: string;
        meta: Record<string, unknown>;
        created_at: string;
      }>(
        `SELECT a.id::text, s.slug, s.name AS shop_name, a.action, a.meta, a.created_at
         FROM actions a
         JOIN shops s ON s.id = a.shop_id
         WHERE ${whereSql}
           AND (
             a.meta->>'source' IN ('admin_support', 'admin_state', 'admin_modules')
             OR a.action LIKE 'suspension admin%'
             OR a.action LIKE 'réactivation admin%'
             OR a.action LIKE 'pause admin%'
             OR a.action LIKE 'reprise admin%'
             OR a.action LIKE 'activation du pack%'
             OR a.action LIKE 'ajustement ledger%'
             OR a.action LIKE 'offre ·%'
             OR a.action LIKE 'modules ·%'
           )
         ORDER BY a.id DESC LIMIT 60`,
      )
    ).rows;

    const ticketStatusRows = (
      await db.query<{ status: string; count: number }>(
        `SELECT t.status, count(*)::int AS count
         FROM tickets t JOIN shops s ON s.id = t.shop_id
         WHERE ${whereSql} AND t.mode <> 'cod'
         GROUP BY t.status
         ORDER BY count DESC, t.status`,
      )
    ).rows;

    const outboxStats = await one<{ pending: number; processing: number; dispatched: number; failed: number }>(
      db,
      `SELECT
        count(*) FILTER (WHERE state = 'pending')::int AS pending,
        count(*) FILTER (WHERE state = 'processing')::int AS processing,
        count(*) FILTER (WHERE state = 'dispatched')::int AS dispatched,
        count(*) FILTER (WHERE state = 'failed')::int AS failed
       FROM ticket_outbox`,
    );

    const intentQueueStats = await one<{
      pending: number;
      leased: number;
      stale_leased: number;
      sent: number;
      delivered: number;
      unknown: number;
      failed: number;
      blocked: number;
      no_balance: number;
      expired: number;
    }>(
      db,
      `SELECT
        count(*) FILTER (WHERE state = 'pending')::int AS pending,
        count(*) FILTER (WHERE state = 'leased')::int AS leased,
        count(*) FILTER (WHERE state = 'leased' AND leased_at < now() - interval '2 minutes')::int AS stale_leased,
        count(*) FILTER (WHERE state = 'sent')::int AS sent,
        count(*) FILTER (WHERE state = 'delivered')::int AS delivered,
        count(*) FILTER (WHERE state = 'unknown')::int AS unknown,
        count(*) FILTER (WHERE state = 'failed')::int AS failed,
        count(*) FILTER (WHERE state = 'blocked')::int AS blocked,
        count(*) FILTER (WHERE state = 'no_balance')::int AS no_balance,
        count(*) FILTER (WHERE state = 'expired')::int AS expired
       FROM notification_intents`,
    );

    const migrationCount = await one<{ count: number }>(db, 'SELECT count(*)::int AS count FROM schema_migrations');
    const rlsCount = await one<{ count: number }>(
      db,
      `SELECT count(*)::int AS count FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relrowsecurity = true`,
    );
    const webhookCount = await one<{ count: number }>(db, 'SELECT count(*)::int AS count FROM notification_webhook_events');

    const totalShops = shops.length;
    const openShops = shops.filter(s => !s.closed).length;
    const suspendedShops = shops.filter(s => s.closed).length;
    const pausedShops = shops.filter(s => s.paused && !s.closed).length;
    const configuredShops = shops.filter(s => s.resources_count >= 1 && s.services_count >= 1).length;
    const activatedShops = shops.filter(s => s.tickets_total >= 1).length;
    const active7dShops = shops.filter(s => s.tickets_7d >= 1).length;
    const active30dShops = shops.filter(s => !s.closed && s.tickets_30d >= 1).length;
    const recurringShops = shops.filter(s => s.distinct_weeks_30d >= 2).length;
    const tenPlusTicketsShops = shops.filter(s => s.tickets_total >= 10).length;
    const premiumShops = shops.filter(s => s.plan === 'premium').length;
    const paidShops = shops.filter(s => s.packs_bought > 0).length;
    const autonomousShops = shops.filter(s => s.autonomous).length;
    const lockedPickupsTotal = shops.reduce((sum, s) => sum + s.tickets_locked_pickup, 0);
    const ticketsTotal = shops.reduce((sum, s) => sum + s.tickets_total, 0);
    const tickets7d = shops.reduce((sum, s) => sum + s.tickets_7d, 0);
    const tickets30d = shops.reduce((sum, s) => sum + s.tickets_30d, 0);
    const ticketsDone = shops.reduce((sum, s) => sum + s.tickets_done, 0);
    const ticketsDelayed = shops.reduce((sum, s) => sum + s.tickets_delayed, 0);
    const reviewsTotal = shops.reduce((sum, s) => sum + s.reviews_total, 0);
    const reviewsClicks = shops.reduce((sum, s) => sum + s.reviews_clicks, 0);
    const reviewsUnread = shops.reduce((sum, s) => sum + s.reviews_unread, 0);
    const packsSoldTotal = packs.reduce((sum, p) => sum + p.sales_count, 0);
    const packsRevenueDh = packs.reduce((sum, p) => sum + p.revenue_dh, 0);
    const creditsAvailableTotal = shops.reduce((sum, s) => sum + Math.max(0, s.sms_balance - s.sms_reserved), 0);
    const creditsReservedTotal = shops.reduce((sum, s) => sum + s.sms_reserved, 0);

    const modules = {
      noubaEnabled: shops.filter(s => s.nouba_enabled).length,
      wajedEnabled: shops.filter(s => s.wajed_enabled).length,
      reviewsEnabled: shops.filter(s => s.reviews_enabled).length,
      noubaOnly: shops.filter(s => s.nouba_enabled && !s.wajed_enabled && !s.reviews_enabled).length,
      wajedOnly: shops.filter(s => !s.nouba_enabled && s.wajed_enabled && !s.reviews_enabled).length,
      reviewsOnly: shops.filter(s => !s.nouba_enabled && !s.wajed_enabled && s.reviews_enabled).length,
      hybrid: shops.filter(s => s.nouba_enabled && s.wajed_enabled).length,
      googleConfigured: shops.filter(s => s.google_configured).length,
    };

    const providers = providerStatus(config);

    res.json({
      scope,
      scopeCounts: scopeCounts ?? { real: 0, demo: 0, all: 0 },
      shops,
      packs,
      failures,
      intentFailures,
      ledger,
      costsByChannel,
      ticketStatus: ticketStatusRows,
      recentAudit,
      providers,
      provider: providers.sms === 'configured' ? 'configuré' : 'BLOCKED',
      summary: {
        totalShops,
        openShops,
        suspendedShops,
        pausedShops,
        configuredShops,
        activatedShops,
        active7dShops,
        active30dShops,
        recurringShops,
        tenPlusTicketsShops,
        premiumShops,
        freeShops: totalShops - premiumShops,
        paidShops,
        autonomousShops,
        activationRate: totalShops > 0 ? Math.round((activatedShops / totalShops) * 100) : null,
        ticketsTotal,
        tickets7d,
        tickets30d,
        ticketsDone,
        ticketsDelayed,
        reviewsTotal,
        reviewsClicks,
        reviewsUnread,
        packsSoldTotal,
        packsRevenueDh,
        creditsAvailableTotal,
        creditsReservedTotal,
        incidentsTotal: failures.length + intentFailures.length + lockedPickupsTotal,
        lockedPickupsTotal,
        supportInterventions14d: shops.reduce((sum, s) => sum + s.support_14d, 0),
      },
      modules,
      retention: {
        active7d: active7dShops,
        active30d: active30dShops,
        recurring2Weeks30d: recurringShops,
        baseShops: totalShops,
        rate7d: totalShops > 0 ? Math.round((active7dShops / totalShops) * 100) : null,
        rate30d: totalShops > 0 ? Math.round((active30dShops / totalShops) * 100) : null,
        recurringRate: active30dShops > 0 ? Math.round((recurringShops / active30dShops) * 100) : null,
      },
      scorecard: {
        pilot: [
          {
            key: 'active_shops',
            label: 'Commerces pilotes actifs (30 j)',
            current: active30dShops,
            target: 10,
            definition: 'Commerces ouverts ayant créé au moins 1 ticket sur les 30 derniers jours.',
          },
          {
            key: 'retained_shops',
            label: 'Commerces récurrents (≥ 2 semaines / 30 j)',
            current: recurringShops,
            target: 5,
            definition: 'Commerces ayant eu des tickets sur au moins 2 semaines distinctes sur 30 jours.',
          },
          {
            key: 'tickets_volume',
            label: 'Tickets traités (total périmètre)',
            current: ticketsTotal,
            target: 1000,
            definition: 'Volume total de tickets enregistrés dans le périmètre sélectionné (hors démo par défaut).',
          },
          {
            key: 'reviews_volume',
            label: 'Demandes Avis Daba émises',
            current: reviewsTotal,
            target: 100,
            definition: `Demandes créées (${reviewsClicks} clic(s) Google observé(s), aucun avis fictif).`,
          },
          {
            key: 'autonomous_paid',
            label: 'Commerces autonomes (ou packs payés)',
            current: autonomousShops,
            paid: paidShops,
            target: 3,
            definition: 'Commerces ouverts, configurés, QR utilisé, actifs sur 7 j et 0 intervention support sur 14 j.',
          },
        ],
        funnel: [
          { key: 'created', label: 'Créés', count: totalShops },
          { key: 'configured', label: 'Configurés (service + poste)', count: configuredShops },
          { key: 'first_ticket', label: '1er ticket créé', count: activatedShops },
          { key: 'ten_tickets', label: '≥ 10 tickets', count: tenPlusTicketsShops },
          { key: 'active_7d', label: 'Actifs 7 jours', count: active7dShops },
          { key: 'autonomous', label: 'Autonomes', count: autonomousShops },
        ],
      },
      systemHealth: {
        db: 'ok' as const,
        dbLatencyMs,
        migrations: migrationCount?.count ?? 0,
        rlsTables: rlsCount?.count ?? 0,
        webhookEvents: webhookCount?.count ?? 0,
        webhookConfigured: Boolean(config.WEBHOOK_SECRET),
        demoMode: config.DEMO_MODE === '1',
        runJobs: config.RUN_JOBS === '1',
        uptimeSeconds: Math.round(process.uptime()),
        unitCostSmsCents: config.SMS_UNIT_COST_CENTS,
        unitCostWaCents: config.WA_UNIT_COST_CENTS,
        outbox: outboxStats ?? { pending: 0, processing: 0, dispatched: 0, failed: 0 },
        intents: intentQueueStats ?? {
          pending: 0, leased: 0, stale_leased: 0, sent: 0, delivered: 0,
          unknown: 0, failed: 0, blocked: 0, no_balance: 0, expired: 0,
        },
      },
    });
  }));

  router.get('/admin/shops/:slug', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.slug);
    const target = await one<{ id: string }>(db, 'SELECT id FROM shops WHERE slug = $1', [shopSlug]);
    if (!target) throw new HttpError(404, 'Commerce introuvable.');
    const [row] = (
      await db.query<ShopMetricRow>(
        `SELECT
          s.id, s.slug, s.name, s.city, s.template, s.pattern, s.mode, s.plan,
          s.nouba_enabled, s.wajed_enabled, s.reviews_enabled,
          s.paused, s.closed, s.demo,
          s.sms_balance, s.sms_reserved,
          (s.google_review_url IS NOT NULL AND s.google_review_url <> '') AS google_configured,
          (s.logo IS NOT NULL AND s.logo <> '') AS has_logo,
          s.created_at,
          COALESCE(res.cnt, 0)::int AS resources_count,
          COALESCE(srv.cnt, 0)::int AS services_count,
          COALESCE(mem.cnt, 0)::int AS members_active,
          COALESCE(sc.total, 0)::int AS scans_total,
          COALESCE(tk.total, 0)::int AS tickets_total,
          COALESCE(tk.d7, 0)::int AS tickets_7d,
          COALESCE(tk.d30, 0)::int AS tickets_30d,
          COALESCE(tk.done, 0)::int AS tickets_done,
          COALESCE(tk.active, 0)::int AS tickets_active,
          COALESCE(tk.delayed, 0)::int AS tickets_delayed,
          COALESCE(tk.locked_pickup, 0)::int AS tickets_locked_pickup,
          COALESCE(tk.qr_total, 0)::int AS qr_tickets_total,
          COALESCE(tk.weeks_30d, 0)::int AS distinct_weeks_30d,
          COALESCE(rv.total, 0)::int AS reviews_total,
          COALESCE(rv.clicks, 0)::int AS reviews_clicks,
          COALESCE(pf.unread, 0)::int AS reviews_unread,
          COALESCE(pk.cnt, 0)::int AS packs_bought,
          (COALESCE(ni.inc, 0) + COALESCE(nt.inc, 0))::int AS open_incidents,
          COALESCE(sup.cnt, 0)::int AS support_14d,
          tk.last_at AS last_ticket_at
        FROM shops s
        LEFT JOIN (SELECT shop_id, count(*)::int AS cnt FROM resources WHERE shop_id = $1 GROUP BY shop_id) res ON res.shop_id = s.id
        LEFT JOIN (SELECT shop_id, count(*)::int AS cnt FROM services WHERE shop_id = $1 GROUP BY shop_id) srv ON srv.shop_id = s.id
        LEFT JOIN (SELECT shop_id, count(*)::int AS cnt FROM members WHERE shop_id = $1 AND active GROUP BY shop_id) mem ON mem.shop_id = s.id
        LEFT JOIN (SELECT shop_id, SUM(hits)::int AS total FROM scans WHERE shop_id = $1 GROUP BY shop_id) sc ON sc.shop_id = s.id
        LEFT JOIN (
          SELECT
            shop_id,
            count(*)::int AS total,
            count(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS d7,
            count(*) FILTER (WHERE created_at >= now() - interval '30 days')::int AS d30,
            count(*) FILTER (WHERE status IN ('done','picked_up'))::int AS done,
            count(*) FILTER (WHERE status NOT IN ('done','picked_up','absent','cancelled','no_show'))::int AS active,
            count(*) FILTER (WHERE delay_count > 0)::int AS delayed,
            count(*) FILTER (WHERE pickup_locked_until IS NOT NULL AND pickup_locked_until > now())::int AS locked_pickup,
            count(*) FILTER (WHERE origin IN ('onsite_qr','remote'))::int AS qr_total,
            count(DISTINCT date_trunc('week', created_at)) FILTER (WHERE created_at >= now() - interval '30 days')::int AS weeks_30d,
            max(created_at) AS last_at
          FROM tickets WHERE shop_id = $1 AND mode <> 'cod' GROUP BY shop_id
        ) tk ON tk.shop_id = s.id
        LEFT JOIN (
          SELECT shop_id, count(*)::int AS total, count(*) FILTER (WHERE clicked_at IS NOT NULL)::int AS clicks
          FROM review_requests WHERE shop_id = $1 GROUP BY shop_id
        ) rv ON rv.shop_id = s.id
        LEFT JOIN (
          SELECT shop_id, count(*)::int AS unread FROM private_feedback WHERE shop_id = $1 AND read_at IS NULL GROUP BY shop_id
        ) pf ON pf.shop_id = s.id
        LEFT JOIN (
          SELECT shop_id, count(*)::int AS cnt FROM sms_movements WHERE shop_id = $1 AND kind = 'pack' GROUP BY shop_id
        ) pk ON pk.shop_id = s.id
        LEFT JOIN (
          SELECT shop_id, count(*)::int AS inc FROM notification_intents WHERE shop_id = $1 AND state IN ('failed','unknown','no_balance','blocked','expired') GROUP BY shop_id
        ) ni ON ni.shop_id = s.id
        LEFT JOIN (
          SELECT shop_id, count(*)::int AS inc FROM notifications WHERE shop_id = $1 AND state IN ('failed','unknown','no_balance','disabled') GROUP BY shop_id
        ) nt ON nt.shop_id = s.id
        LEFT JOIN (
          SELECT shop_id, count(*)::int AS cnt FROM actions WHERE shop_id = $1 AND created_at >= now() - interval '14 days'
            AND (meta->>'source' = 'admin_support' OR action LIKE 'suspension admin%') GROUP BY shop_id
        ) sup ON sup.shop_id = s.id
        WHERE s.id = $1`,
        [target.id],
      )
    ).rows;

    const roles = (
      await db.query<{ role: string; active: boolean; count: number }>(
        `SELECT role, active, count(*)::int AS count FROM members WHERE shop_id = $1 GROUP BY role, active ORDER BY role, active DESC`,
        [target.id],
      )
    ).rows;

    const ledger = await getLedgerSummary(db, target.id);

    const actions = (
      await db.query<{ id: string; action: string; meta: Record<string, unknown>; created_at: string }>(
        `SELECT id::text, action, meta, created_at FROM actions WHERE shop_id = $1 ORDER BY id DESC LIMIT 40`,
        [target.id],
      )
    ).rows;

    const shopIntents = (
      await db.query(
        `SELECT id, event_type, target_channel, state, reserved_credits, simulated, last_error, updated_at
         FROM notification_intents WHERE shop_id = $1 AND state IN ('failed','unknown','no_balance','blocked','expired')
         ORDER BY updated_at DESC LIMIT 30`,
        [target.id],
      )
    ).rows;

    const shopFailures = (
      await db.query(
        `SELECT id, event, state, attempt_at FROM notifications
         WHERE shop_id = $1 AND state IN ('failed','unknown','no_balance','disabled')
         ORDER BY attempt_at DESC LIMIT 30`,
        [target.id],
      )
    ).rows;

    const autonomy = computeAutonomy(row);
    res.json({
      shop: {
        ...row,
        autonomy_score: autonomy.score,
        autonomy_total: autonomy.total,
        autonomous: autonomy.autonomous,
      },
      autonomy,
      roles,
      ledger,
      actions,
      incidents: { intents: shopIntents, legacy: shopFailures },
    });
  }));

  router.get('/admin/qrib', route(async (_req, res) => {
    // Actif : au moins un ticket sur 30 jours. Premium très actif : au moins 20.
    const { rows: zones } = await db.query(
      `SELECT lower(s.city) AS city, lower(s.district) AS district, count(*)::int AS shops,
         count(*) FILTER (WHERE a.total>0)::int AS active,
         count(*) FILTER (WHERE s.plan='premium' AND a.total>=20)::int AS premium,
         coalesce(bool_or(z.open),false) AS open
       FROM shops s
       LEFT JOIN (SELECT shop_id, count(*)::int AS total FROM tickets WHERE created_at>now()-interval '30 days' GROUP BY shop_id) a ON a.shop_id=s.id
       LEFT JOIN qrib_zones z ON z.city=lower(s.city) AND z.district=lower(s.district)
       WHERE s.qrib_visible AND NOT s.demo AND s.district<>'' GROUP BY 1,2 ORDER BY 1,2`);
    const { rows } = await db.query<{ id: string; city: string; district: string; query: string; phone_cipher: string | null; created_at: Date }>(
      'SELECT * FROM qrib_requests ORDER BY created_at DESC LIMIT 100');
    res.json({ zones, threshold: { active: 50, premium: 20 }, requests: rows.map(({ phone_cipher, ...row }) =>
      ({ ...row, phone: phone_cipher ? decrypt(config, phone_cipher, 'qrib-request') : null })) });
  }));

  router.post('/admin/qrib/zones', route(async (req, res) => {
    const input = z.object({ city: text(80), district: text(80), open: z.boolean(), force: z.boolean().default(false) }).parse(req.body);
    const city = input.city.toLowerCase(), district = input.district.toLowerCase();
    if (input.open && !input.force) {
      const counts = await one<{ active: number; premium: number }>(db,
        `SELECT count(*) FILTER (WHERE a.total>0)::int AS active, count(*) FILTER (WHERE s.plan='premium' AND a.total>=20)::int AS premium
         FROM shops s LEFT JOIN (SELECT shop_id, count(*)::int AS total FROM tickets WHERE created_at>now()-interval '30 days' GROUP BY shop_id) a ON a.shop_id=s.id
         WHERE s.qrib_visible AND NOT s.demo AND lower(s.city)=$1 AND lower(s.district)=$2`, [city, district]);
      if (counts!.active < 50 && counts!.premium < 20) throw new HttpError(409, 'Densité insuffisante : confirmez l’ouverture anticipée.', 'LOW_DENSITY');
    }
    await db.query(`INSERT INTO qrib_zones (city,district,open) VALUES ($1,$2,$3)
      ON CONFLICT (city,district) DO UPDATE SET open=EXCLUDED.open, updated_at=now()`, [city, district, input.open]);
    res.json({ ok: true });
  }));

  router.get('/admin/growth', route(async (_req, res) => {
    const { rows: cohorts } = await db.query(
      `SELECT to_char(s.created_at,'YYYY-MM') AS month, count(*)::int AS installed,
         count(*) FILTER (WHERE EXISTS (SELECT 1 FROM tickets t WHERE t.shop_id=s.id AND t.created_at>now()-interval '30 days'))::int AS active
       FROM shops s WHERE NOT s.demo GROUP BY 1 ORDER BY 1 DESC LIMIT 12`);
    const sms = await one(db,
      `SELECT (SELECT count(*)::int FROM notifications n JOIN shops s ON s.id=n.shop_id WHERE NOT s.demo AND n.state='sent') AS sent,
         (SELECT coalesce(sum(l.unit_cost_cents*abs(l.amount)),0)::int FROM ledger_entries l JOIN shops s ON s.id=l.shop_id WHERE NOT s.demo AND l.entry_type='capture') AS provider_cost_cents,
         (SELECT coalesce(sum(p.price_dh),0)::int FROM sms_movements m JOIN sms_packs p ON p.id=m.pack_id JOIN shops s ON s.id=m.shop_id WHERE NOT s.demo AND m.kind='pack') AS pack_revenue_dh`);
    const { rows: sponsorships } = await db.query(
      `SELECT p.id, s.slug AS shop, p.days, p.price_dh, p.reference, p.ends_at FROM sponsorships p JOIN shops s ON s.id=p.shop_id ORDER BY p.created_at DESC LIMIT 50`);
    res.json({ cohorts, sms, sponsorships });
  }));

  router.post('/admin/sponsorships', route(async (req, res) => {
    const input = z.object({ shop: slug, days: z.number().int().min(1).max(366), priceDh: z.number().int().min(0).max(1_000_000), reference: text(100) }).parse(req.body);
    const outcome = await db.transaction(async tx => {
      // Une référence de paiement n'ouvre qu'une mise en avant ; lue avant que shopBySlug ne restreigne au commerce.
      const previous = await one<{ shop_id: string; ends_at: Date }>(tx, 'SELECT shop_id,ends_at FROM sponsorships WHERE reference=$1', [input.reference]);
      const shop = await shopBySlug(tx, input.shop, true);
      if (shop.demo) throw new HttpError(409, 'Les démonstrations ne sont pas mises en avant.');
      if (previous) {
        if (previous.shop_id !== shop.id) throw new HttpError(409, 'Référence de paiement déjà utilisée.');
        return { created: false, endsAt: previous.ends_at };
      }
      const updated = await one<{ sponsored_until: Date }>(tx,
        `UPDATE shops SET sponsored_until=greatest(coalesce(sponsored_until,now()),now())+make_interval(days=>$2::int) WHERE id=$1 RETURNING sponsored_until`,
        [shop.id, input.days]);
      await tx.query('INSERT INTO sponsorships (id,shop_id,days,price_dh,reference,actor_id,ends_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [randomUUID(), shop.id, input.days, input.priceDh, input.reference, res.locals.admin.id, updated!.sponsored_until]);
      await log(tx, shop.id, res.locals.admin.id, null, 'mise en avant activée', { days: input.days, reference: input.reference });
      await touch(tx, shop.id);
      return { created: true, endsAt: updated!.sponsored_until };
    });
    res.status(outcome.created ? 201 : 200).json({ endsAt: outcome.endsAt });
  }));

  router.get('/admin/reports', route(async (_req, res) => {
    const { rows } = await db.query(
      `SELECT r.id, r.reason, r.created_at, o.title, o.price_mad, o.description, s.slug, s.name AS shop_name
       FROM offer_reports r JOIN offers o ON o.shop_id=r.shop_id AND o.id=r.offer_id JOIN shops s ON s.id=r.shop_id
       WHERE r.resolved_at IS NULL ORDER BY r.created_at LIMIT 100`);
    res.json({ reports: rows });
  }));

  router.post('/admin/reports/:id', route(async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    const input = z.object({ action: z.enum(['hide', 'dismiss']), reason: text(240) }).parse(req.body);
    await db.transaction(async tx => {
      const report = await one<{ shop_id: string; offer_id: string }>(tx,
        'SELECT shop_id, offer_id FROM offer_reports WHERE id=$1 AND resolved_at IS NULL FOR UPDATE', [id]);
      if (!report) throw new HttpError(404, 'Signalement introuvable ou déjà traité.');
      if (input.action === 'hide')
        await tx.query('UPDATE offers SET hidden_at=now(), hidden_reason=$3 WHERE shop_id=$1 AND id=$2', [report.shop_id, report.offer_id, input.reason]);
      await tx.query('UPDATE offer_reports SET resolved_at=now(), resolution=$2 WHERE id=$1', [id, input.action === 'hide' ? 'hidden' : 'dismissed']);
      await log(tx, report.shop_id, res.locals.admin.id, null, `signalement ${input.action === 'hide' ? 'offre masquée' : 'classé'} · ${input.reason}`,
        { offer_id: report.offer_id, source: 'admin_report' });
      await touch(tx, report.shop_id);
    });
    res.json({ ok: true });
  }));

  router.post('/admin/shops/:slug/state', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.slug);
    const input = z.object({
      closed: z.boolean().optional(),
      paused: z.boolean().optional(),
      reason: text(240).refine(value => value.trim().length >= 3, 'Motif obligatoire (3 caractères minimum).'),
    }).refine(v => v.closed !== undefined || v.paused !== undefined, 'Changement d’état requis.').parse(req.body);

    const updated = await db.transaction(async tx => {
      const shop = await shopBySlug(tx, shopSlug, true);
      const nextClosed = input.closed ?? shop.closed;
      const nextPaused = input.paused ?? shop.paused;
      await tx.query('UPDATE shops SET closed = $2, paused = $3 WHERE id = $1', [shop.id, nextClosed, nextPaused]);
      const actionLabel = nextClosed && !shop.closed
        ? 'suspension admin'
        : !nextClosed && shop.closed
          ? 'réactivation admin'
          : nextPaused && !shop.paused
            ? 'pause admin'
            : 'reprise admin';
      await log(tx, shop.id, res.locals.admin.id, null, `${actionLabel} · ${input.reason}`, {
        source: 'admin_state',
        reason: input.reason,
        previous: { closed: shop.closed, paused: shop.paused },
        next: { closed: nextClosed, paused: nextPaused },
        actor_masked: maskPhone(res.locals.admin.phone),
      });
      await touch(tx, shop.id);
      return { closed: nextClosed, paused: nextPaused, action: actionLabel };
    });
    res.json(updated);
  }));

  router.post('/admin/shops/:slug/modules', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.slug);
    const input = z.object({
      nouba_enabled: z.boolean(),
      wajed_enabled: z.boolean(),
      reviews_enabled: z.boolean(),
      reason: text(240).refine(value => value.trim().length >= 3, 'Motif obligatoire (3 caractères minimum).'),
    }).refine(
      v => v.nouba_enabled || v.wajed_enabled || v.reviews_enabled,
      'Au moins un module doit rester actif.',
    ).parse(req.body);

    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, shopSlug, true);
      await assertModulesFree(tx, shop, input);
      await tx.query(
        'UPDATE shops SET nouba_enabled = $2, wajed_enabled = $3, reviews_enabled = $4 WHERE id = $1',
        [shop.id, input.nouba_enabled, input.wajed_enabled, input.reviews_enabled],
      );
      await log(tx, shop.id, res.locals.admin.id, null, `modules · ${input.reason}`, {
        source: 'admin_modules',
        reason: input.reason,
        previous: {
          nouba_enabled: shop.nouba_enabled,
          wajed_enabled: shop.wajed_enabled,
          reviews_enabled: shop.reviews_enabled,
        },
        next: {
          nouba_enabled: input.nouba_enabled,
          wajed_enabled: input.wajed_enabled,
          reviews_enabled: input.reviews_enabled,
        },
        actor_masked: maskPhone(res.locals.admin.phone),
      });
      await touch(tx, shop.id);
    });
    res.status(204).end();
  }));

  router.post('/admin/shops/:slug/support', route(async (req, res) => {
    const shopSlug = slug.parse(req.params.slug);
    const input = z.object({
      category: z.enum(['support', 'incident', 'onboarding', 'billing', 'compliance']),
      note: text(500).refine(value => value.trim().length >= 3, 'Note obligatoire (3 caractères minimum).'),
      reference: text(100).optional(),
    }).parse(req.body);

    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, shopSlug, true);
      await log(tx, shop.id, res.locals.admin.id, null, `support [${input.category}] · ${input.note.slice(0, 120)}`, {
        source: 'admin_support',
        category: input.category,
        note: input.note,
        reference: input.reference ?? null,
        actor_masked: maskPhone(res.locals.admin.phone),
      });
      await touch(tx, shop.id);
    });
    res.status(201).json({ ok: true });
  }));

  router.post('/admin/packs', route(async (req, res) => {
    const input = z.object({
      id: z.string().regex(/^[a-z0-9-]{1,24}$/),
      credits: z.number().int().min(1).max(100000),
      priceDh: z.number().int().min(0).max(1000000),
    }).parse(req.body);
    await db.query(
      `INSERT INTO sms_packs VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET credits = EXCLUDED.credits, price_dh = EXCLUDED.price_dh`,
      [input.id, input.credits, input.priceDh],
    );
    res.status(204).end();
  }));

  router.delete('/admin/packs/:id', route(async (req, res) => {
    const id = z.string().regex(/^[a-z0-9-]{1,24}$/).parse(req.params.id);
    const existing = await one<{ id: string }>(db, 'SELECT id FROM sms_packs WHERE id = $1', [id]);
    if (!existing) throw new HttpError(404, 'Pack introuvable.');
    const usedMovements = await one<{ exists: boolean }>(
      db,
      'SELECT EXISTS(SELECT 1 FROM sms_movements WHERE pack_id = $1) AS exists',
      [id],
    );
    const usedLedger = await one<{ exists: boolean }>(
      db,
      'SELECT EXISTS(SELECT 1 FROM ledger_entries WHERE pack_id = $1) AS exists',
      [id],
    );
    if (usedMovements?.exists || usedLedger?.exists) {
      throw new HttpError(409, 'Impossible de supprimer un pack déjà utilisé dans l’historique comptable.');
    }
    await db.query('DELETE FROM sms_packs WHERE id = $1', [id]);
    res.status(204).end();
  }));

  router.post('/admin/activate', route(async (req, res) => {
    const input = z.object({ shop: slug, pack: text(24), reference: text(100) }).parse(req.body);
    const outcome = await db.transaction(async tx => {
      const shop = await shopBySlug(tx, input.shop, true);
      const pack = await one<{ credits: number }>(tx, 'SELECT credits FROM sms_packs WHERE id = $1', [input.pack]);
      if (!pack) throw new HttpError(404, 'Pack introuvable.');
      const result = await topupCredits(tx, {
        shopId: shop.id,
        credits: pack.credits,
        packId: input.pack,
        reference: input.reference,
        actorId: res.locals.admin.id,
        meta: { source: 'manual_pack_activation' },
      });
      if (!result.duplicate) {
        await log(tx, shop.id, res.locals.admin.id, null, 'activation du pack ' + input.pack, {
          source: 'manual_pack_activation',
          pack: input.pack,
          reference: input.reference,
          actor_masked: maskPhone(res.locals.admin.phone),
        });
        await touch(tx, shop.id);
      }
      return { balance: result.balance, reserved: result.reserved, available: result.available, added: result.added };
    });
    res.json(outcome);
  }));

  router.post('/admin/plan', route(async (req, res) => {
    const input = z.object({
      shop: slug,
      plan: z.enum(['free', 'premium']),
    }).parse(req.body);
    await db.transaction(async tx => {
      const shop = await shopBySlug(tx, input.shop, true);
      await tx.query('UPDATE shops SET plan = $2 WHERE id = $1', [shop.id, input.plan]);
      if (input.plan === 'premium') {
        await tx.query('UPDATE advertisements SET enabled = false WHERE shop_id = $1 AND enabled = true', [shop.id]);
      }
      await log(tx, shop.id, res.locals.admin.id, null, `offre · ${input.plan}`, {
        source: 'admin_state',
        plan: input.plan,
        actor_masked: maskPhone(res.locals.admin.phone),
      });
      await touch(tx, shop.id);
    });
    res.status(204).end();
  }));

  router.post('/admin/ledger/adjust', route(async (req, res) => {
    const input = z.object({
      shop: slug,
      delta: z.number().int().refine(value => value !== 0 && Math.abs(value) <= 100000, 'Ajustement invalide.'),
      reason: text(180),
      reference: text(100),
    }).parse(req.body);
    const outcome = await db.transaction(async tx => {
      const shop = await shopBySlug(tx, input.shop, true);
      const result = await adjustCredits(tx, {
        shopId: shop.id,
        delta: input.delta,
        reason: input.reason,
        reference: input.reference,
        actorId: res.locals.admin.id,
      });
      if (result.applied) {
        await log(tx, shop.id, res.locals.admin.id, null, `ajustement ledger ${input.delta > 0 ? '+' : ''}${input.delta}`, {
          reason: input.reason,
          reference: input.reference,
          actor_masked: maskPhone(res.locals.admin.phone),
        });
        await touch(tx, shop.id);
      }
      return result;
    });
    res.json(outcome);
  }));

  router.post('/admin/reconcile', route(async (req, res) => {
    const input = z.object({
      shop: slug,
      id: uuid,
      state: z.enum(['sent', 'failed']),
      providerId: text(200).optional(),
    }).parse(req.body);
    if (input.state === 'sent' && !input.providerId) throw new HttpError(400, 'Référence fournisseur requise.');
    const shop = await shopBySlug(db, input.shop);
    if (!await settle(db, shop.id, input.id, input.state, input.providerId, res.locals.admin.id)) {
      throw new HttpError(409, 'Envoi déjà rapproché ou introuvable.');
    }
    res.status(204).end();
  }));

  router.post('/admin/reconcile-intent', route(async (req, res) => {
    const input = z.object({
      shop: slug,
      id: uuid,
      state: z.enum(['sent', 'delivered', 'failed']),
      providerId: text(200).optional(),
    }).parse(req.body);
    if (input.state !== 'failed' && !input.providerId) throw new HttpError(400, 'Référence fournisseur requise.');
    const shop = await shopBySlug(db, input.shop);
    const ok = await settleIntent(db, config, {
      shopId: shop.id,
      intentId: input.id,
      outcome: input.state,
      providerId: input.providerId,
      actorId: res.locals.admin.id,
    });
    if (!ok) throw new HttpError(409, 'Notification déjà rapprochée ou introuvable.');
    res.status(204).end();
  }));

  return router;
}
