import { useMemo, useState, type FormEvent } from 'react';
import { AdminDossier } from './AdminDossier';
import {
  channelLabel,
  statusLabel,
  type AdminData,
  type AdminScope,
  type Providers,
} from './adminTypes';
import { api } from '../api';
import { useLive, useMutation } from '../live';
import { time } from '../types';

type Tab = 'overview' | 'shops' | 'scorecard' | 'packs' | 'notifications' | 'audit' | 'health';
type ShopFilter = 'all' | 'open' | 'paused' | 'suspended' | 'premium' | 'free' | 'autonomous' | 'inactive' | 'incidents';
type ModuleFilter = 'all' | 'nouba' | 'wajed' | 'reviews';

function formatUptime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

function pct(current: number, target: number): number {
  if (target <= 0) return 0;
  return Math.min(100, Math.round((current / target) * 100));
}

function providerClass(status: Providers[keyof Providers]): string {
  if (status === 'free' || status === 'configured') return 'field-status-ok';
  return 'field-status-warn';
}

export function Admin() {
  const [scope, setScope] = useState<AdminScope>('real');
  const [tab, setTab] = useState<Tab>('overview');
  const [selectedShop, setSelectedShop] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [shopFilter, setShopFilter] = useState<ShopFilter>('all');
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>('all');
  const [notifFilter, setNotifFilter] = useState<string>('all');
  const [auditFilter, setAuditFilter] = useState<string>('all');
  const [confirmDeletePack, setConfirmDeletePack] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const { data, error, load } = useLive<AdminData>(`/admin?scope=${scope}`);
  const mutation = useMutation();

  const filteredShops = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.shops.filter(shop => {
      if (shopFilter === 'open' && shop.closed) return false;
      if (shopFilter === 'paused' && (!shop.paused || shop.closed)) return false;
      if (shopFilter === 'suspended' && !shop.closed) return false;
      if (shopFilter === 'premium' && shop.plan !== 'premium') return false;
      if (shopFilter === 'free' && shop.plan !== 'free') return false;
      if (shopFilter === 'autonomous' && !shop.autonomous) return false;
      if (shopFilter === 'inactive' && shop.tickets_total > 0) return false;
      if (shopFilter === 'incidents' && shop.open_incidents + shop.tickets_locked_pickup === 0) return false;

      if (moduleFilter === 'nouba' && !shop.nouba_enabled) return false;
      if (moduleFilter === 'wajed' && !shop.wajed_enabled) return false;
      if (moduleFilter === 'reviews' && !shop.reviews_enabled) return false;

      if (!q) return true;
      return (
        shop.name.toLowerCase().includes(q) ||
        shop.slug.toLowerCase().includes(q) ||
        shop.city.toLowerCase().includes(q) ||
        shop.template.toLowerCase().includes(q)
      );
    });
  }, [data, search, shopFilter, moduleFilter]);

  const filteredIntents = useMemo(() => {
    if (!data) return [];
    return notifFilter === 'all'
      ? data.intentFailures
      : data.intentFailures.filter(item => item.state === notifFilter);
  }, [data, notifFilter]);

  const filteredLegacy = useMemo(() => {
    if (!data) return [];
    return notifFilter === 'all'
      ? data.failures
      : data.failures.filter(item => item.state === notifFilter);
  }, [data, notifFilter]);

  const filteredAudit = useMemo(() => {
    if (!data) return [];
    return data.recentAudit.filter(item => {
      if (auditFilter === 'all') return true;
      if (auditFilter === 'support') return item.meta?.source === 'admin_support';
      if (auditFilter === 'state') return item.meta?.source === 'admin_state' || item.meta?.source === 'admin_modules';
      if (auditFilter === 'billing') {
        return item.action.startsWith('activation du pack') || item.action.startsWith('ajustement ledger');
      }
      return true;
    });
  }, [data, auditFilter]);

  function submitPackForm(event: FormEvent<HTMLFormElement>, route: 'activate' | 'packs' | 'adjust') {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    void mutation.run(async () => {
      setNotice('');
      const body = Object.fromEntries(values);
      if (route === 'activate') {
        const result = await api<{ balance: number; added: number }>('/admin/activate', body);
        setNotice(
          result.added
            ? `${result.added} crédits activés. Solde : ${result.balance}.`
            : `Référence déjà traitée. Solde : ${result.balance}.`,
        );
      } else if (route === 'adjust') {
        const result = await api<{ balance: number; reserved: number; applied: boolean }>('/admin/ledger/adjust', {
          shop: body.shop,
          delta: Number(body.delta),
          reason: body.reason,
          reference: body.reference,
        });
        setNotice(
          result.applied
            ? `Ajustement appliqué. Solde : ${result.balance} (${result.reserved} réservés).`
            : `Référence déjà appliquée. Solde : ${result.balance}.`,
        );
      } else {
        await api('/admin/packs', {
          id: body.id,
          credits: Number(body.credits),
          priceDh: Number(body.priceDh),
        });
        setNotice('Pack enregistré.');
      }
      form.reset();
      await load();
    });
  }

  function submitQuickSupport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const shopSlug = String(values.get('shop') || '');
    void mutation.run(async () => {
      setNotice('');
      await api(`/admin/shops/${shopSlug}/support`, {
        category: values.get('category'),
        note: String(values.get('note') || '').trim(),
        reference: String(values.get('reference') || '').trim() || undefined,
      });
      setNotice('Intervention de support enregistrée et auditée.');
      form.reset();
      await load();
    });
  }

  if (!data) {
    return (
      <div className="field-stack">
        <section className="field-card field-stack">
          <span className="field-skeleton field-skeleton-title" />
          <span className="field-skeleton field-skeleton-line" />
          <span className="field-skeleton field-skeleton-block" />
        </section>
        {error && <p className="field-error" role="alert">{error} <button type="button" className="secondary" onClick={()=>void load()}>Réessayer</button></p>}
      </div>
    );
  }

  const { summary, modules, retention, scorecard, systemHealth, ledger, providers } = data;
  const costDh = (ledger.totals.total_cost_cents / 100).toFixed(2);
  const maxStatusCount = Math.max(1, ...data.ticketStatus.map(s => s.count));
  const maxFunnelCount = Math.max(1, ...scorecard.funnel.map(s => s.count));

  const navItems: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Vue d’ensemble' },
    { id: 'shops', label: 'Commerces', count: summary.totalShops },
    { id: 'scorecard', label: 'Scorecard pilote' },
    { id: 'packs', label: 'Packs & crédits', count: data.packs.length },
    { id: 'notifications', label: 'Notifications', count: data.failures.length + data.intentFailures.length },
    { id: 'audit', label: 'Support & audit', count: data.recentAudit.length },
    { id: 'health', label: 'Santé système' },
  ];

  return (
    <div className="field-pro-layout">
      <aside className="field-card field-pro-sidebar field-stack">
        <div className="field-stack-tight">
          <p className="field-eyebrow">Pilotage SaaS</p>
          <h1>Control Center</h1>
          <p className="field-muted field-meta-line">
            Périmètre : <strong>{scope === 'real' ? 'Réel' : scope === 'demo' ? 'Démo' : 'Tout'}</strong>
          </p>
        </div>

        <nav className="field-tabs field-pro-nav" aria-label="Navigation Control Center">
          {navItems.map(item => (
            <button
              key={item.id}
              type="button"
              className={tab === item.id && !selectedShop ? '' : 'secondary'}
              aria-current={tab === item.id && !selectedShop ? 'page' : undefined}
              onClick={() => {
                setSelectedShop(null);
                setTab(item.id);
              }}
            >
              <span>{item.label}</span>
              {item.count !== undefined && <span className="field-nav-count field-tabular">{item.count}</span>}
            </button>
          ))}
        </nav>

        <div className="field-stack-tight field-pro-links">
          <p className="field-meta-line field-muted">
            Fournisseur SMS : <strong className={providerClass(providers.sms)}>{data.provider}</strong>
          </p>
          <p className="field-meta-line field-muted field-tabular">
            DB : <strong className="field-status-ok">{systemHealth.dbLatencyMs} ms</strong> · {systemHealth.migrations} migrations
          </p>
          <button type="button" className="secondary" onClick={() => void load()}>Actualiser</button>
        </div>
      </aside>

      <div className="field-pro-content field-stack">
        {/* Séparateur strict Réel / Démo */}
        <section className="field-card field-cc-scope-bar">
          <div className="field-row-between">
            <div className="field-stack-tight">
              <strong className="field-cc-scope-title">Données affichées</strong>
              <span className="field-muted field-meta-line">
                Séparation stricte entre commerces réels et environnements de démonstration.
              </span>
            </div>
            <div className="field-cc-scope-switch" role="group" aria-label="Périmètre des données">
              {([
                ['real', `Réel (${data.scopeCounts.real})`],
                ['demo', `Démo (${data.scopeCounts.demo})`],
                ['all', `Tout (${data.scopeCounts.all})`],
              ] as [AdminScope, string][]).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={scope === key ? '' : 'secondary'}
                  aria-pressed={scope === key}
                  onClick={() => {
                    setSelectedShop(null);
                    setScope(key);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {scope !== 'real' && (
            <p className="field-cc-warning" role="status">
              {scope === 'demo'
                ? 'Vue DÉMO active — ces données ne comptent pas dans la scorecard pilote réelle.'
                : 'Vue COMBINÉE active — les commerces de démonstration sont inclus. Basculez sur « Réel » pour le pilotage officiel.'}
            </p>
          )}
        </section>

        {(error || mutation.error) && <p className="field-error" role="alert">{error || mutation.error}</p>}
        {notice && <p className="field-status-ok" role="status">{notice}</p>}

        {selectedShop ? (
          <AdminDossier
            slug={selectedShop}
            onBack={() => setSelectedShop(null)}
            onChanged={async msg => {
              setNotice(msg);
              await load();
            }}
          />
        ) : null}

        {!selectedShop && tab === 'overview' && (
          <div className="field-stack">
            <section className="field-bento-kpis" aria-label="Indicateurs clés">
              <button type="button" className="field-kpi-tile" onClick={() => setTab('shops')}>
                <span className="field-kpi-label">Commerces</span>
                <span className="field-kpi-value field-tabular">{summary.totalShops}</span>
                <span className="field-muted field-meta-line field-tabular">{summary.openShops} ouverts · {summary.suspendedShops} susp.</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('scorecard')}>
                <span className="field-kpi-label">Activation</span>
                <span className="field-kpi-value field-tabular">
                  {summary.activationRate === null ? '—' : `${summary.activationRate} %`}
                </span>
                <span className="field-muted field-meta-line field-tabular">{summary.activatedShops}/{summary.totalShops} avec ticket</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('scorecard')}>
                <span className="field-kpi-label">Tickets</span>
                <span className="field-kpi-value field-tabular">{summary.ticketsTotal}</span>
                <span className="field-muted field-meta-line field-tabular">{summary.tickets7d} / 7 j · {summary.ticketsDone} clos</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('scorecard')}>
                <span className="field-kpi-label">Rétention (≥ 2 sem.)</span>
                <span className="field-kpi-value field-tabular">
                  {retention.recurringRate === null ? '—' : `${retention.recurringRate} %`}
                </span>
                <span className="field-muted field-meta-line field-tabular">{retention.recurring2Weeks30d}/{retention.active30d} actifs 30 j</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('shops')}>
                <span className="field-kpi-label">Avis Daba</span>
                <span className="field-kpi-value field-tabular">{summary.reviewsTotal}</span>
                <span className="field-muted field-meta-line field-tabular">{summary.reviewsClicks} clics Google</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('packs')}>
                <span className="field-kpi-label">Packs vendus</span>
                <span className="field-kpi-value field-tabular">{summary.packsSoldTotal}</span>
                <span className="field-muted field-meta-line field-tabular">{summary.packsRevenueDh} DH · {summary.creditsAvailableTotal} crédits</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('packs')}>
                <span className="field-kpi-label">Coût capturé</span>
                <span className="field-kpi-value field-tabular">{costDh} DH</span>
                <span className="field-muted field-meta-line field-tabular">{summary.creditsReservedTotal} crédits réservés</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('notifications')}>
                <span className="field-kpi-label">Incidents</span>
                <span className={`field-kpi-value field-tabular ${summary.incidentsTotal > 0 ? 'field-status-warn' : ''}`}>
                  {summary.incidentsTotal}
                </span>
                <span className="field-muted field-meta-line field-tabular">{summary.lockedPickupsTotal} retraits verr.</span>
              </button>
            </section>

            {/* Scorecard pilote compacte */}
            <section className="field-card field-stack">
              <div className="field-row-between">
                <div>
                  <h2>Scorecard pilote 10 / 5 / 1000 / 100 / 3</h2>
                  <p className="field-muted field-meta-line">Objectifs pilotes mesurés uniquement sur les enregistrements réels en base.</p>
                </div>
                <button type="button" className="secondary" onClick={() => setTab('scorecard')}>Détail & entonnoir</button>
              </div>
              <div className="field-cc-score-grid">
                {scorecard.pilot.map(item => (
                  <div key={item.key} className="field-cc-score-card">
                    <span className="field-kpi-label">{item.label}</span>
                    <strong className="field-cc-score-value field-tabular">
                      {item.current} <span className="field-muted">/ {item.target}</span>
                    </strong>
                    <div className="field-bar-track" aria-hidden="true">
                      <span className="field-bar-fill" style={{ width: `${pct(item.current, item.target)}%` }} />
                    </div>
                    <span className="field-muted field-meta-line">
                      {pct(item.current, item.target)} %{item.paid !== undefined ? ` · ${item.paid} payant(s)` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <div className="field-grid">
              <section className="field-card field-stack">
                <h2>Modules utilisés</h2>
                <ul className="field-bar-list">
                  {[
                    ['Nouba activé', modules.noubaEnabled],
                    ['Wajed activé', modules.wajedEnabled],
                    ['Avis Daba activé', modules.reviewsEnabled],
                    ['Hybride Nouba+Wajed', modules.hybrid],
                    ['Google configuré', modules.googleConfigured],
                    ['Offre Premium', summary.premiumShops],
                  ].map(([label, value]) => (
                    <li className="field-bar-row" key={String(label)}>
                      <span className="field-bar-label">{label}</span>
                      <span className="field-bar-track">
                        <span
                          className="field-bar-fill"
                          style={{ width: `${pct(Number(value), Math.max(1, summary.totalShops))}%` }}
                        />
                      </span>
                      <span className="field-bar-value field-tabular">{value}</span>
                    </li>
                  ))}
                </ul>
                <p className="field-muted field-meta-line field-tabular">
                  Autonomes : Nouba seul {modules.noubaOnly} · Wajed seul {modules.wajedOnly} · Avis seul {modules.reviewsOnly}
                </p>
              </section>

              <section className="field-card field-stack">
                <h2>Coûts capturés & santé canaux</h2>
                <div className="field-cc-channel-grid">
                  {(['web', 'push', 'whatsapp', 'sms'] as const).map(ch => (
                    <div key={ch} className="field-cc-mini">
                      <span className="field-kpi-label">{ch.toUpperCase()}</span>
                      <strong className={providerClass(providers[ch])}>{channelLabel[providers[ch]]}</strong>
                    </div>
                  ))}
                </div>
                {data.costsByChannel.length === 0 ? (
                  <p className="field-muted">Aucune capture de coût payant dans ce périmètre.</p>
                ) : (
                  <ul className="field-cc-list">
                    {data.costsByChannel.map(row => (
                      <li key={row.channel} className="field-row-between field-tabular">
                        <span>{row.channel.toUpperCase()} · {row.captures} envoi(s) · {row.credits} crédit(s)</span>
                        <strong>{(row.cost_cents / 100).toFixed(2)} DH</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {data.ticketStatus.length > 0 && (
              <section className="field-card field-stack">
                <h2>Répartition des tickets par statut</h2>
                <ul className="field-bar-list">
                  {data.ticketStatus.slice(0, 8).map(item => (
                    <li className="field-bar-row" key={item.status}>
                      <span className="field-bar-label">{statusLabel[item.status] ?? item.status}</span>
                      <span className="field-bar-track">
                        <span className="field-bar-fill" style={{ width: `${pct(item.count, maxStatusCount)}%` }} />
                      </span>
                      <span className="field-bar-value field-tabular">{item.count}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {!selectedShop && tab === 'shops' && (
          <section className="field-card field-stack">
            <div className="field-row-between">
              <div>
                <h2>Commerces ({filteredShops.length}/{data.shops.length})</h2>
                <p className="field-muted field-meta-line">Ouvrez un dossier pour suspendre/réactiver, ajuster les modules ou consigner du support.</p>
              </div>
            </div>
            <div className="field-toolbar-row">
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher nom, slug, ville, métier…"
                aria-label="Rechercher un commerce"
              />
              <select value={shopFilter} onChange={e => setShopFilter(e.target.value as ShopFilter)} aria-label="Filtrer par état">
                <option value="all">Tous états</option>
                <option value="open">Ouverts</option>
                <option value="paused">En pause</option>
                <option value="suspended">Suspendus</option>
                <option value="premium">Premium</option>
                <option value="free">Gratuit</option>
                <option value="autonomous">Autonomes</option>
                <option value="inactive">Sans ticket</option>
                <option value="incidents">Avec incidents</option>
              </select>
              <select value={moduleFilter} onChange={e => setModuleFilter(e.target.value as ModuleFilter)} aria-label="Filtrer par module">
                <option value="all">Tous modules</option>
                <option value="nouba">Nouba</option>
                <option value="wajed">Wajed</option>
                <option value="reviews">Avis Daba</option>
              </select>
            </div>
            {filteredShops.length === 0 ? (
              <p className="field-muted">Aucun commerce ne correspond à ces filtres.</p>
            ) : (
              filteredShops.map(shop => {
                const isPremium = shop.plan === 'premium';
                const mods = [
                  shop.nouba_enabled ? 'Nouba' : null,
                  shop.wajed_enabled ? 'Wajed' : null,
                  shop.reviews_enabled ? 'Avis' : null,
                ].filter(Boolean).join(' · ');
                return (
                  <div className="field-divider field-row-between" key={shop.slug}>
                    <div className="field-stack-tight">
                      <p className="field-tabular">
                        <strong>{shop.name}</strong> · {shop.city}{' '}
                        <span className="field-badge">{isPremium ? 'Premium' : 'Gratuit'}</span>{' '}
                        {shop.closed && <span className="field-badge field-badge-accent">Suspendu</span>}
                        {!shop.closed && shop.paused && <span className="field-badge">En pause</span>}
                        {shop.autonomous && <span className="field-badge field-cc-ok">Autonome</span>}
                        {shop.demo && <span className="field-badge field-badge-accent">Démo</span>}
                      </p>
                      <p className="field-muted field-meta-line field-tabular">
                        {mods || 'Aucun module'} · {shop.tickets_30d} tickets/30 j · {shop.sms_balance} crédits
                        {shop.sms_reserved ? ` (${shop.sms_reserved} rés.)` : ''} · autonomie {shop.autonomy_score}/{shop.autonomy_total}
                        {shop.open_incidents + shop.tickets_locked_pickup > 0 ? ` · ${shop.open_incidents + shop.tickets_locked_pickup} incident(s)` : ''}
                      </p>
                    </div>
                    <div className="field-row">
                      <button type="button" onClick={() => setSelectedShop(shop.slug)}>Ouvrir dossier</button>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}

        {!selectedShop && tab === 'scorecard' && (
          <div className="field-stack">
            <section className="field-card field-stack">
              <h2>Scorecard pilote 10 / 5 / 1000 / 100 / 3</h2>
              <p className="field-muted">
                Chaque objectif est calculé directement depuis les tables opérationnelles sur le périmètre « {scope} » (aucune extrapolation ni estimation fictive).
              </p>
              <div className="field-stack">
                {scorecard.pilot.map(item => (
                  <div className="field-divider field-stack-tight" key={item.key}>
                    <div className="field-row-between">
                      <strong>{item.label}</strong>
                      <span className="field-tabular">
                        <strong>{item.current}</strong> / {item.target} ({pct(item.current, item.target)} %)
                        {item.paid !== undefined ? ` · ${item.paid} commerce(s) avec pack payé` : ''}
                      </span>
                    </div>
                    <div className="field-bar-track">
                      <span className="field-bar-fill" style={{ width: `${pct(item.current, item.target)}%` }} />
                    </div>
                    <p className="field-muted field-meta-line">{item.definition}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="field-card field-stack">
              <h2>Entonnoir d’activation & autonomie</h2>
              <ul className="field-bar-list">
                {scorecard.funnel.map(step => (
                  <li className="field-bar-row" key={step.key}>
                    <span className="field-bar-label">{step.label}</span>
                    <span className="field-bar-track">
                      <span className="field-bar-fill" style={{ width: `${pct(step.count, maxFunnelCount)}%` }} />
                    </span>
                    <span className="field-bar-value field-tabular">{step.count}</span>
                  </li>
                ))}
              </ul>
              <dl className="field-grid field-metrics">
                <div><dt>Actifs 7 jours</dt><dd className="field-tabular">{retention.active7d} ({retention.rate7d ?? '—'} %)</dd></div>
                <div><dt>Actifs 30 jours</dt><dd className="field-tabular">{retention.active30d} ({retention.rate30d ?? '—'} %)</dd></div>
                <div><dt>Récurrents (≥ 2 sem.)</dt><dd className="field-tabular">{retention.recurring2Weeks30d}</dd></div>
                <div><dt>Interventions support (14 j)</dt><dd className="field-tabular">{summary.supportInterventions14d}</dd></div>
              </dl>
            </section>
          </div>
        )}

        {!selectedShop && tab === 'packs' && (
          <div className="field-stack">
            <div className="field-grid">
              <form className="field-card field-form" onSubmit={event => submitPackForm(event, 'activate')}>
                <h2>Activer un pack</h2>
                <label>
                  Commerce réel
                  <select name="shop" required>
                    <option value="">Choisir</option>
                    {data.shops.filter(shop => !shop.demo).map(shop => (
                      <option key={shop.slug} value={shop.slug}>
                        {shop.name} · {shop.city} · {shop.sms_balance} crédits
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Pack
                  <select name="pack" required>
                    {data.packs.map(pack => (
                      <option key={pack.id} value={pack.id}>{pack.credits} crédits · {pack.price_dh} DH</option>
                    ))}
                  </select>
                </label>
                <label>Référence du paiement hors ligne<input name="reference" required maxLength={100} /></label>
                <button disabled={mutation.busy}>Activer après paiement</button>
              </form>

              <form className="field-card field-form" onSubmit={event => submitPackForm(event, 'packs')}>
                <h2>Configurer un pack</h2>
                <label>Identifiant<input name="id" pattern="[a-z0-9\-]{1,24}" required maxLength={24} /></label>
                <label>Crédits<input name="credits" type="number" min={1} max={100000} required /></label>
                <label>Prix en DH<input name="priceDh" type="number" min={0} max={1000000} required /></label>
                <button disabled={mutation.busy}>Enregistrer le pack</button>
              </form>

              <form className="field-card field-form" onSubmit={event => submitPackForm(event, 'adjust')}>
                <h2>Ajustement comptable</h2>
                <label>
                  Commerce
                  <select name="shop" required>
                    <option value="">Choisir</option>
                    {data.shops.map(shop => (
                      <option key={shop.slug} value={shop.slug}>
                        {shop.name} · {shop.sms_balance} ({shop.sms_reserved} rés.)
                      </option>
                    ))}
                  </select>
                </label>
                <label>Delta (entier non nul)<input name="delta" type="number" required /></label>
                <label>Motif<input name="reason" required maxLength={180} /></label>
                <label>Référence unique<input name="reference" required maxLength={100} /></label>
                <button disabled={mutation.busy}>Appliquer l’ajustement</button>
              </form>
            </div>

            <section className="field-card field-stack">
              <h2>Catalogue des packs & ventes ({scope})</h2>
              {data.packs.map(pack => (
                <div className="field-divider field-row-between" key={pack.id}>
                  <div className="field-stack-tight">
                    <p className="field-tabular">
                      <strong>{pack.id}</strong> · {pack.credits} crédits · <strong>{pack.price_dh} DH</strong>
                    </p>
                    <p className="field-muted field-meta-line field-tabular">
                      {pack.sales_count} vente(s) · {pack.credits_sold} crédits livrés · {pack.revenue_dh} DH encaissés
                    </p>
                  </div>
                  {confirmDeletePack === pack.id ? (
                    <div className="field-row" role="alertdialog" aria-label={`Supprimer le pack ${pack.id}`}>
                      <button
                        type="button"
                        disabled={mutation.busy}
                        onClick={() => void mutation.run(async () => {
                          await api(`/admin/packs/${pack.id}`, undefined, 'DELETE');
                          setConfirmDeletePack(null);
                          setNotice(`Pack ${pack.id} supprimé.`);
                          await load();
                        })}
                      >
                        Confirmer
                      </button>
                      <button type="button" className="secondary" onClick={() => setConfirmDeletePack(null)}>Annuler</button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      disabled={mutation.busy || pack.sales_count > 0}
                      title={pack.sales_count > 0 ? 'Pack déjà vendu (historique protégé)' : 'Supprimer ce pack'}
                      onClick={() => setConfirmDeletePack(pack.id)}
                    >
                      Supprimer
                    </button>
                  )}
                </div>
              ))}
            </section>

            <section className="field-card field-stack">
              <h2>Compteur & journal prépayé (immuable)</h2>
              <p className="field-muted field-tabular">
                Topup +{ledger.totals.topup} · Reserve {ledger.totals.reserve} · Capture {ledger.totals.capture} · Release {ledger.totals.release} · Adjust {ledger.totals.adjust > 0 ? '+' : ''}{ledger.totals.adjust} · Coût capturé {costDh} DH
              </p>
              {ledger.recent.length === 0 ? (
                <p className="field-muted">Aucun mouvement comptable dans ce périmètre.</p>
              ) : (
                ledger.recent.slice(0, 25).map(entry => (
                  <p className="field-divider field-tabular field-meta-line" key={entry.id}>
                    {time(entry.created_at)} · <strong>{entry.slug ?? ''}</strong> · {entry.entry_type} · {entry.amount > 0 ? '+' : ''}{entry.amount}
                    {entry.channel ? ` · ${entry.channel}` : ''} · solde {entry.balance_after} (rés. {entry.reserved_after}) · réf. {entry.reference}
                  </p>
                ))
              )}
            </section>
          </div>
        )}

        {!selectedShop && tab === 'notifications' && (
          <div className="field-stack">
            <section className="field-card field-stack">
              <div className="field-row-between">
                <h2>Réconciliation des notifications</h2>
                <select value={notifFilter} onChange={e => setNotifFilter(e.target.value)} aria-label="Filtrer par état">
                  <option value="all">Tous états</option>
                  <option value="unknown">unknown (à rapprocher)</option>
                  <option value="failed">failed</option>
                  <option value="no_balance">no_balance</option>
                  <option value="blocked">blocked</option>
                  <option value="expired">expired</option>
                  <option value="disabled">disabled</option>
                </select>
              </div>
              <div className="field-cc-channel-grid">
                {(['web', 'push', 'whatsapp', 'sms'] as const).map(ch => (
                  <div key={ch} className="field-cc-mini">
                    <span className="field-kpi-label">{ch.toUpperCase()}</span>
                    <strong className={providerClass(providers[ch])}>{channelLabel[providers[ch]]}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="field-card field-stack">
              <h3>Intents outbox à vérifier ({filteredIntents.length})</h3>
              {filteredIntents.length === 0 ? (
                <p className="field-muted">Aucun intent correspondant.</p>
              ) : (
                filteredIntents.map(item => (
                  <div className="field-divider field-stack" key={item.id}>
                    <p className="field-tabular">
                      <strong>{item.slug}</strong> · {item.event_type} · {item.target_channel} · <span className="field-badge">{item.state}</span>
                      {item.simulated ? ' · SIMULÉ' : ''} · {item.reserved_credits} rés. · {time(item.updated_at)}
                    </p>
                    {item.last_error && <p className="field-muted field-meta-line">{item.last_error}</p>}
                    {item.state === 'unknown' && (
                      <form
                        className="field-row"
                        onSubmit={event => {
                          event.preventDefault();
                          const values = new FormData(event.currentTarget);
                          void mutation.run(async () => {
                            await api('/admin/reconcile-intent', {
                              shop: item.slug,
                              id: item.id,
                              state: values.get('outcome'),
                              providerId: values.get('providerId') || undefined,
                            });
                            setNotice('Notification rapprochée.');
                            await load();
                          });
                        }}
                      >
                        <label>
                          Résultat vérifié
                          <select name="outcome">
                            <option value="sent">Accepté</option>
                            <option value="delivered">Livré</option>
                            <option value="failed">Refusé (libérer crédit)</option>
                          </select>
                        </label>
                        <label>Référence fournisseur<input name="providerId" maxLength={200} /></label>
                        <button disabled={mutation.busy}>Rapprocher</button>
                      </form>
                    )}
                  </div>
                ))
              )}
            </section>

            <section className="field-card field-stack">
              <h3>Envois historiques à vérifier ({filteredLegacy.length})</h3>
              {filteredLegacy.length === 0 ? (
                <p className="field-muted">Aucun envoi historique à vérifier.</p>
              ) : (
                filteredLegacy.map(item => (
                  <div className="field-divider field-stack" key={item.id}>
                    <p className="field-tabular">
                      <strong>{item.slug}</strong> · {item.event} · <span className="field-badge">{item.state}</span>
                      {item.attempt_at ? ` · ${time(item.attempt_at)}` : ''}
                    </p>
                    {item.state === 'unknown' && (
                      <form
                        className="field-row"
                        onSubmit={event => {
                          event.preventDefault();
                          const values = new FormData(event.currentTarget);
                          void mutation.run(async () => {
                            await api('/admin/reconcile', {
                              shop: item.slug,
                              id: item.id,
                              state: values.get('outcome'),
                              providerId: values.get('providerId') || undefined,
                            });
                            setNotice('Envoi rapproché.');
                            await load();
                          });
                        }}
                      >
                        <label>
                          Résultat vérifié
                          <select name="outcome">
                            <option value="sent">Accepté</option>
                            <option value="failed">Refusé</option>
                          </select>
                        </label>
                        <label>Référence du fournisseur<input name="providerId" maxLength={200} /></label>
                        <button disabled={mutation.busy}>Rapprocher</button>
                      </form>
                    )}
                  </div>
                ))
              )}
            </section>
          </div>
        )}

        {!selectedShop && tab === 'audit' && (
          <div className="field-stack">
            <form className="field-card field-form" onSubmit={submitQuickSupport}>
              <h2>Consigner une intervention de support</h2>
              <p className="field-muted field-meta-line">Entrée immuable dans le journal d’audit. Aucun numéro de téléphone client ne doit être saisi.</p>
              <div className="field-form-grid">
                <label>
                  Commerce
                  <select name="shop" required>
                    <option value="">Choisir</option>
                    {data.shops.map(s => <option key={s.slug} value={s.slug}>{s.name} · {s.city}</option>)}
                  </select>
                </label>
                <label>
                  Catégorie
                  <select name="category" required>
                    <option value="support">Support</option>
                    <option value="onboarding">Accompagnement</option>
                    <option value="incident">Incident</option>
                    <option value="billing">Facturation</option>
                    <option value="compliance">Conformité</option>
                  </select>
                </label>
                <label>Référence (optionnel)<input name="reference" maxLength={100} /></label>
              </div>
              <label>Note factuelle<textarea name="note" rows={2} minLength={3} maxLength={500} required /></label>
              <button disabled={mutation.busy}>Enregistrer dans l’audit</button>
            </form>

            <section className="field-card field-stack">
              <div className="field-row-between">
                <h2>Journal d’administration ({filteredAudit.length})</h2>
                <select value={auditFilter} onChange={e => setAuditFilter(e.target.value)} aria-label="Filtrer l’audit">
                  <option value="all">Tout</option>
                  <option value="support">Support</option>
                  <option value="state">État & modules</option>
                  <option value="billing">Packs & ledger</option>
                </select>
              </div>
              {filteredAudit.length === 0 ? (
                <p className="field-muted">Aucune entrée d’audit dans ce périmètre.</p>
              ) : (
                filteredAudit.map(entry => {
                  const actor = typeof entry.meta?.actor_masked === 'string' ? entry.meta.actor_masked : null;
                  return (
                    <div className="field-divider field-row-between" key={entry.id}>
                      <p className="field-tabular field-meta-line">
                        <strong>{time(entry.created_at)}</strong> · <strong>{entry.shop_name ?? entry.slug}</strong> · {entry.action}
                        {actor ? ` · par ${actor}` : ''}
                      </p>
                      {entry.slug && (
                        <button type="button" className="secondary" onClick={() => setSelectedShop(entry.slug!)}>
                          Dossier
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </section>
          </div>
        )}

        {!selectedShop && tab === 'health' && (
          <div className="field-stack">
            <section className="field-card field-stack">
              <h2>Santé système (état réel serveur)</h2>
              <dl className="field-grid field-metrics">
                <div><dt>Base de données</dt><dd className="field-status-ok">{systemHealth.db.toUpperCase()} ({systemHealth.dbLatencyMs} ms)</dd></div>
                <div><dt>Migrations appliquées</dt><dd className="field-tabular">{systemHealth.migrations}</dd></div>
                <div><dt>Tables RLS actives</dt><dd className="field-tabular">{systemHealth.rlsTables}</dd></div>
                <div><dt>Uptime serveur</dt><dd className="field-tabular">{formatUptime(systemHealth.uptimeSeconds)}</dd></div>
                <div><dt>Webhooks reçus</dt><dd className="field-tabular">{systemHealth.webhookEvents}</dd></div>
                <div><dt>Secret webhook</dt><dd className={systemHealth.webhookConfigured ? 'field-status-ok' : 'field-status-warn'}>{systemHealth.webhookConfigured ? 'Configuré' : 'Absent (503)'}</dd></div>
                <div><dt>Workers intégrés</dt><dd>{systemHealth.runJobs ? 'Actifs' : 'Worker séparé'}</dd></div>
                <div><dt>Mode démo</dt><dd>{systemHealth.demoMode ? 'Activé' : 'Désactivé'}</dd></div>
              </dl>
            </section>

            <div className="field-grid">
              <section className="field-card field-stack">
                <h3>File ticket_outbox</h3>
                <ul className="field-cc-list">
                  <li className="field-row-between field-tabular"><span>En attente</span><strong>{systemHealth.outbox.pending}</strong></li>
                  <li className="field-row-between field-tabular"><span>En traitement</span><strong>{systemHealth.outbox.processing}</strong></li>
                  <li className="field-row-between field-tabular"><span>Distribués</span><strong>{systemHealth.outbox.dispatched}</strong></li>
                  <li className="field-row-between field-tabular"><span>Échoués</span><strong className={systemHealth.outbox.failed > 0 ? 'field-status-warn' : ''}>{systemHealth.outbox.failed}</strong></li>
                </ul>
              </section>

              <section className="field-card field-stack">
                <h3>File notification_intents</h3>
                <ul className="field-cc-list">
                  <li className="field-row-between field-tabular"><span>En attente</span><strong>{systemHealth.intents.pending}</strong></li>
                  <li className="field-row-between field-tabular"><span>En cours (baux)</span><strong>{systemHealth.intents.leased} ({systemHealth.intents.stale_leased} périmés)</strong></li>
                  <li className="field-row-between field-tabular"><span>Envoyés / livrés</span><strong>{systemHealth.intents.sent} / {systemHealth.intents.delivered}</strong></li>
                  <li className="field-row-between field-tabular"><span>À rapprocher (unknown)</span><strong className={systemHealth.intents.unknown > 0 ? 'field-status-warn' : ''}>{systemHealth.intents.unknown}</strong></li>
                  <li className="field-row-between field-tabular"><span>Échecs / no_balance</span><strong>{systemHealth.intents.failed} / {systemHealth.intents.no_balance}</strong></li>
                  <li className="field-row-between field-tabular"><span>Bloqués / expirés</span><strong>{systemHealth.intents.blocked} / {systemHealth.intents.expired}</strong></li>
                </ul>
              </section>
            </div>

            <section className="field-card field-stack">
              <h3>Coûts unitaires configurés</h3>
              <p className="field-muted field-tabular">
                Web : gratuit · Push : gratuit · WhatsApp officiel : {(systemHealth.unitCostWaCents / 100).toFixed(2)} DH / crédit · SMS : {(systemHealth.unitCostSmsCents / 100).toFixed(2)} DH / crédit.
              </p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
