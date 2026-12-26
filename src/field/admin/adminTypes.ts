export type AdminScope = 'real' | 'demo' | 'all';

export type Providers = {
  web: 'free';
  push: 'configured' | 'blocked';
  whatsapp: 'configured' | 'blocked';
  sms: 'configured' | 'blocked';
};

export type AdminPack = {
  id: string;
  credits: number;
  price_dh: number;
  sales_count: number;
  credits_sold: number;
  revenue_dh: number;
};

export type AdminShop = {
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
  autonomy_score: number;
  autonomy_total: number;
  autonomous: boolean;
};

export type AutonomyCheck = { key: string; label: string; ok: boolean };

export type IntentFailure = {
  id: string;
  slug?: string;
  event_type: string;
  target_channel: string;
  state: string;
  reserved_credits: number;
  simulated: boolean;
  last_error: string | null;
  updated_at: string;
};

export type LegacyFailure = {
  id: string;
  slug?: string;
  event: string;
  state: string;
  attempt_at: string | null;
};

export type LedgerTotals = {
  topup: number;
  reserve: number;
  capture: number;
  release: number;
  adjust: number;
  total_cost_cents: number;
};

export type LedgerEntry = {
  id: string;
  slug?: string;
  entry_type: string;
  amount: number;
  balance_after: number;
  reserved_after: number;
  unit_cost_cents: number;
  channel: string | null;
  reference: string;
  pack_id?: string | null;
  created_at: string;
};

export type AuditEntry = {
  id: string;
  slug?: string;
  shop_name?: string;
  action: string;
  meta: Record<string, unknown>;
  created_at: string;
};

export type ScorecardItem = {
  key: string;
  label: string;
  current: number;
  paid?: number;
  target: number;
  definition: string;
};

export type AdminData = {
  scope: AdminScope;
  scopeCounts: { real: number; demo: number; all: number };
  provider: string;
  providers: Providers;
  shops: AdminShop[];
  packs: AdminPack[];
  failures: LegacyFailure[];
  intentFailures: IntentFailure[];
  ledger: { totals: LedgerTotals; recent: LedgerEntry[] };
  costsByChannel: { channel: string; captures: number; credits: number; cost_cents: number }[];
  ticketStatus: { status: string; count: number }[];
  recentAudit: AuditEntry[];
  summary: {
    totalShops: number;
    openShops: number;
    suspendedShops: number;
    pausedShops: number;
    configuredShops: number;
    activatedShops: number;
    active7dShops: number;
    active30dShops: number;
    recurringShops: number;
    tenPlusTicketsShops: number;
    premiumShops: number;
    freeShops: number;
    paidShops: number;
    autonomousShops: number;
    activationRate: number | null;
    ticketsTotal: number;
    tickets7d: number;
    tickets30d: number;
    ticketsDone: number;
    ticketsDelayed: number;
    reviewsTotal: number;
    reviewsClicks: number;
    reviewsUnread: number;
    packsSoldTotal: number;
    packsRevenueDh: number;
    creditsAvailableTotal: number;
    creditsReservedTotal: number;
    incidentsTotal: number;
    lockedPickupsTotal: number;
    supportInterventions14d: number;
  };
  modules: {
    noubaEnabled: number;
    wajedEnabled: number;
    reviewsEnabled: number;
    noubaOnly: number;
    wajedOnly: number;
    reviewsOnly: number;
    hybrid: number;
    googleConfigured: number;
  };
  retention: {
    active7d: number;
    active30d: number;
    recurring2Weeks30d: number;
    baseShops: number;
    rate7d: number | null;
    rate30d: number | null;
    recurringRate: number | null;
  };
  scorecard: {
    pilot: ScorecardItem[];
    funnel: { key: string; label: string; count: number }[];
  };
  systemHealth: {
    db: 'ok';
    dbLatencyMs: number;
    migrations: number;
    rlsTables: number;
    webhookEvents: number;
    webhookConfigured: boolean;
    demoMode: boolean;
    runJobs: boolean;
    uptimeSeconds: number;
    unitCostSmsCents: number;
    unitCostWaCents: number;
    outbox: { pending: number; processing: number; dispatched: number; failed: number };
    intents: {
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
    };
  };
};

export type ShopDossier = {
  shop: AdminShop;
  autonomy: { score: number; total: number; autonomous: boolean; checks: AutonomyCheck[] };
  roles: { role: string; active: boolean; count: number }[];
  ledger: { totals: LedgerTotals; recent: LedgerEntry[] };
  actions: AuditEntry[];
  incidents: { intents: IntentFailure[]; legacy: LegacyFailure[] };
};

export const channelLabel: Record<string, string> = {
  free: 'Gratuit',
  configured: 'Configuré',
  blocked: 'Non activé',
};

export const channelNames = { web: 'Page de suivi', push: 'Notifications', whatsapp: 'WhatsApp', sms: 'SMS' } as const;

export const sendState: Record<string, string> = {
  unknown: 'À vérifier',
  failed: 'Échec',
  no_balance: 'Crédits insuffisants',
  blocked: 'Canal non activé',
  expired: 'Expiré',
  disabled: 'Désactivé',
};

export const statusLabel: Record<string, string> = {
  route: 'En route',
  present: 'Présent',
  late: 'En retard',
  called: 'Appelé',
  active: 'En cours',
  done: 'Terminé',
  absent: 'Absent',
  cancelled: 'Annulé',
  deposited: 'Déposé',
  waiting: 'En attente',
  soon: 'Bientôt prêt',
  ready: 'Prêt',
  picked_up: 'Récupéré',
  unclaimed: 'Non retiré',
  reserved: 'Réservé',
  no_show: 'Non venu',
};

export const roleNames: Record<string, string> = {
  owner: 'Propriétaire',
  manager: 'Gérant',
  secretary: 'Secrétaire',
  employee: 'Employé',
  viewer: 'Lecture seule',
};
