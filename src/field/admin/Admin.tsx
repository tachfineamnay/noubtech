import { useMemo, useState, type FormEvent } from 'react';
import { AdminGrowth } from './AdminGrowth';
import { AdminQrib } from './AdminQrib';
import { Reports } from './Reports';
import { AdminDossier } from './AdminDossier';
import {
  channelLabel,
  channelNames,
  sendState,
  statusLabel,
  type AdminData,
  type AdminScope,
  type Providers,
} from './adminTypes';
import { api } from '../api';
import { useLive, useMutation } from '../live';
import { ledgerLabels, plural, time } from '../types';

type Tab = 'overview' | 'shops' | 'scorecard' | 'packs' | 'notifications' | 'audit' | 'reports' | 'qrib' | 'growth' | 'health';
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
      setNotice('Note enregistrée dans le journal.');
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
    { id: 'scorecard', label: 'Objectifs du pilote' },
    { id: 'packs', label: 'Packs et crédits', count: data.packs.length },
    { id: 'notifications', label: 'Notifications', count: data.failures.length + data.intentFailures.length },
    { id: 'audit', label: 'Support et journal', count: data.recentAudit.length },
    { id: 'reports', label: 'Signalements' },
    { id: 'qrib', label: 'Qrib' },
    { id: 'growth', label: 'Croissance' },
    { id: 'health', label: 'État du système' },
  ];

  return (
    <div className="field-pro-layout">
      <aside className="field-card field-pro-sidebar field-stack">
        <div className="field-stack-tight">
          <h1>Administration</h1>
          <p className="field-muted field-meta-line">
            {scope === 'real' ? 'Commerces réels' : scope === 'demo' ? 'Commerces de démonstration' : 'Tous les commerces'}
          </p>
        </div>

        <nav className="field-tabs field-pro-nav" aria-label="Sections de l’administration">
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
            SMS : <strong className={providerClass(providers.sms)}>{channelLabel[providers.sms]}</strong>
          </p>
          <p className="field-meta-line field-muted field-tabular">
            Base de données : <strong className="field-status-ok">{systemHealth.dbLatencyMs} ms</strong>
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
                « Réel » exclut toujours les commerces de démonstration.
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
                ? 'Vous regardez les commerces de démonstration. Ils ne comptent pas dans les objectifs du pilote.'
                : 'Les commerces de démonstration sont inclus. Choisissez « Réel » pour les chiffres officiels.'}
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
                <span className="field-muted field-meta-line field-tabular">{plural(summary.openShops, 'ouvert')}, {plural(summary.suspendedShops, 'suspendu')}</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('scorecard')}>
                <span className="field-kpi-label">Commerces lancés</span>
                <span className="field-kpi-value field-tabular">
                  {summary.activationRate === null ? '—' : `${summary.activationRate} %`}
                </span>
                <span className="field-muted field-meta-line field-tabular">{summary.activatedShops} sur {summary.totalShops} ont un ticket</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('scorecard')}>
                <span className="field-kpi-label">Tickets</span>
                <span className="field-kpi-value field-tabular">{summary.ticketsTotal}</span>
                <span className="field-muted field-meta-line field-tabular">{summary.tickets7d} en 7 jours, {summary.ticketsDone} clos</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('scorecard')}>
                <span className="field-kpi-label">Commerces réguliers</span>
                <span className="field-kpi-value field-tabular">
                  {retention.recurringRate === null ? '—' : `${retention.recurringRate} %`}
                </span>
                <span className="field-muted field-meta-line field-tabular">{retention.recurring2Weeks30d} sur {retention.active30d} actifs 2 semaines ou plus</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('shops')}>
                <span className="field-kpi-label">Avis Daba</span>
                <span className="field-kpi-value field-tabular">{summary.reviewsTotal}</span>
                <span className="field-muted field-meta-line field-tabular">{plural(summary.reviewsClicks, 'clic')} vers Google</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('packs')}>
                <span className="field-kpi-label">Packs vendus</span>
                <span className="field-kpi-value field-tabular">{summary.packsSoldTotal}</span>
                <span className="field-muted field-meta-line field-tabular">{summary.packsRevenueDh} DH encaissés, {plural(summary.creditsAvailableTotal, 'crédit')} en circulation</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('packs')}>
                <span className="field-kpi-label">Coût des envois</span>
                <span className="field-kpi-value field-tabular">{costDh} DH</span>
                <span className="field-muted field-meta-line field-tabular">{plural(summary.creditsReservedTotal, 'crédit réservé', 'crédits réservés')}</span>
              </button>
              <button type="button" className="field-kpi-tile" onClick={() => setTab('notifications')}>
                <span className="field-kpi-label">Incidents</span>
                <span className={`field-kpi-value field-tabular ${summary.incidentsTotal > 0 ? 'field-status-warn' : ''}`}>
                  {summary.incidentsTotal}
                </span>
                <span className="field-muted field-meta-line field-tabular">dont {plural(summary.lockedPickupsTotal, 'retrait bloqué', 'retraits bloqués')}</span>
              </button>
            </section>

            {/* Scorecard pilote compacte */}
            <section className="field-card field-stack">
              <div className="field-row-between">
                <div>
                  <h2>Objectifs du pilote</h2>
                </div>
                <button type="button" className="secondary" onClick={() => setTab('scorecard')}>Voir le détail</button>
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
                      {pct(item.current, item.target)} %{item.paid !== undefined ? `, ${plural(item.paid, 'payant')}` : ''}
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
                    ['Nouba et Wajed', modules.hybrid],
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
                  Un seul module : {modules.noubaOnly} avec Nouba, {modules.wajedOnly} avec Wajed, {modules.reviewsOnly} avec Avis Daba
                </p>
              </section>

              <section className="field-card field-stack">
                <h2>Canaux et coût des envois</h2>
                <div className="field-cc-channel-grid">
                  {(['web', 'push', 'whatsapp', 'sms'] as const).map(ch => (
                    <div key={ch} className="field-cc-mini">
                      <span className="field-kpi-label">{channelNames[ch]}</span>
                      <strong className={providerClass(providers[ch])}>{channelLabel[providers[ch]]}</strong>
                    </div>
                  ))}
                </div>
                {data.costsByChannel.length === 0 ? (
                  <p className="field-muted">Aucun envoi payant pour l’instant.</p>
                ) : (
                  <ul className="field-cc-list">
                    {data.costsByChannel.map(row => (
                      <li key={row.channel} className="field-row-between field-tabular">
                        <span>{channelNames[row.channel as keyof typeof channelNames] ?? row.channel} : {plural(row.captures, 'envoi')}, {plural(row.credits, 'crédit')}</span>
                        <strong>{(row.cost_cents / 100).toFixed(2)} DH</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {data.ticketStatus.length > 0 && (
              <section className="field-card field-stack">
                <h2>Tickets par statut</h2>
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
                <p className="field-muted field-meta-line">Ouvrez un dossier pour suspendre, réactiver, changer les modules ou noter une intervention.</p>
              </div>
            </div>
            <div className="field-toolbar-row">
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Nom, adresse, ville, métier…"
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
                ].filter(Boolean).join(', ');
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
                        {mods || 'Aucun module'} · {plural(shop.tickets_30d, 'ticket')} en 30 jours · {plural(shop.sms_balance, 'crédit')}
                        {shop.sms_reserved ? ` dont ${plural(shop.sms_reserved, 'réservé')}` : ''} · autonomie {shop.autonomy_score}/{shop.autonomy_total}
                        {shop.open_incidents + shop.tickets_locked_pickup > 0 ? ` · ${plural(shop.open_incidents + shop.tickets_locked_pickup, 'incident')}` : ''}
                      </p>
                    </div>
                    <div className="field-row">
                      <button type="button" className="secondary" aria-label={`Ouvrir le dossier de ${shop.name}`} onClick={() => setSelectedShop(shop.slug)}>Ouvrir le dossier</button>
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
              <h2>Objectifs du pilote</h2>
              <div className="field-stack">
                {scorecard.pilot.map(item => (
                  <div className="field-divider field-stack-tight" key={item.key}>
                    <div className="field-row-between">
                      <strong>{item.label}</strong>
                      <span className="field-tabular">
                        <strong>{item.current}</strong> / {item.target} ({pct(item.current, item.target)} %)
                        {item.paid !== undefined ? `, ${plural(item.paid, 'commerce')} avec pack payé` : ''}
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
              <h2>De l’inscription à l’autonomie</h2>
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
                <div><dt>Actifs au moins 2 semaines</dt><dd className="field-tabular">{retention.recurring2Weeks30d}</dd></div>
                <div><dt>Interventions en 14 jours</dt><dd className="field-tabular">{summary.supportInterventions14d}</dd></div>
              </dl>
            </section>
          </div>
        )}

        {!selectedShop && tab === 'reports' && <Reports />}

        {!selectedShop && tab === 'qrib' && <AdminQrib />}

        {!selectedShop && tab === 'growth' && <AdminGrowth />}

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
                        {shop.name}, {shop.city} ({plural(shop.sms_balance, 'crédit')})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Pack
                  <select name="pack" required>
                    {data.packs.map(pack => (
                      <option key={pack.id} value={pack.id}>{pack.credits} crédits pour {pack.price_dh} DH</option>
                    ))}
                  </select>
                </label>
                <label>Référence du paiement reçu<input name="reference" required maxLength={100} /></label>
                <button disabled={mutation.busy}>Activer après paiement</button>
              </form>

              <form className="field-card field-form" onSubmit={event => submitPackForm(event, 'packs')}>
                <h2>Créer ou modifier un pack</h2>
                <label>Identifiant<input name="id" pattern="[a-z0-9\-]{1,24}" title="Lettres minuscules, chiffres et tirets" placeholder="pack-300" required maxLength={24} /></label>
                <label>Crédits<input name="credits" type="number" min={1} max={100000} required /></label>
                <label>Prix en DH<input name="priceDh" type="number" min={0} max={1000000} required /></label>
                <button disabled={mutation.busy}>Enregistrer le pack</button>
              </form>

              <form className="field-card field-form" onSubmit={event => submitPackForm(event, 'adjust')}>
                <h2>Corriger un solde</h2>
                <label>
                  Commerce
                  <select name="shop" required>
                    <option value="">Choisir</option>
                    {data.shops.map(shop => (
                      <option key={shop.slug} value={shop.slug}>
                        {shop.name} ({plural(shop.sms_balance, 'crédit')}, dont {plural(shop.sms_reserved, 'réservé')})
                      </option>
                    ))}
                  </select>
                </label>
                <label>Crédits à ajouter ou retirer (ex. 20 ou -20)<input name="delta" type="number" required /></label>
                <label>Motif<input name="reason" required maxLength={180} /></label>
                <label>Référence unique<input name="reference" required maxLength={100} /></label>
                <button disabled={mutation.busy}>Corriger le solde</button>
              </form>
            </div>

            <section className="field-card field-stack">
              <h2>Packs et ventes</h2>
              {data.packs.map(pack => (
                <div className="field-divider field-row-between" key={pack.id}>
                  <div className="field-stack-tight">
                    <p className="field-tabular">
                      <strong>{pack.id}</strong> · {pack.credits} crédits · <strong>{pack.price_dh} DH</strong>
                    </p>
                    <p className="field-muted field-meta-line field-tabular">
                      {plural(pack.sales_count, 'vente')}, {plural(pack.credits_sold, 'crédit livré', 'crédits livrés')}, {pack.revenue_dh} DH encaissés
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
                        Supprimer le pack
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
              <h2>Mouvements de crédits</h2>
              <p className="field-muted field-tabular">
                Achetés {ledger.totals.topup}, réservés {ledger.totals.reserve}, envoyés {ledger.totals.capture}, rendus {ledger.totals.release}, corrections {ledger.totals.adjust > 0 ? '+' : ''}{ledger.totals.adjust}. Coût des envois : {costDh} DH.
              </p>
              {ledger.recent.length === 0 ? (
                <p className="field-muted">Aucun mouvement pour l’instant.</p>
              ) : (
                ledger.recent.slice(0, 25).map(entry => (
                  <p className="field-divider field-tabular field-meta-line" key={entry.id}>
                    {time(entry.created_at)} · <strong>{entry.slug ?? ''}</strong> · {ledgerLabels[entry.entry_type] ?? entry.entry_type} · {entry.amount > 0 ? '+' : ''}{entry.amount}
                    {entry.channel ? ` · ${entry.channel}` : ''} · solde {entry.balance_after}, dont {plural(entry.reserved_after, 'réservé')} · réf. {entry.reference}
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
                <h2>Notifications à vérifier</h2>
                <select value={notifFilter} onChange={e => setNotifFilter(e.target.value)} aria-label="Filtrer par état">
                  <option value="all">Tous états</option>
                  {Object.entries(sendState).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                </select>
              </div>
              <div className="field-cc-channel-grid">
                {(['web', 'push', 'whatsapp', 'sms'] as const).map(ch => (
                  <div key={ch} className="field-cc-mini">
                    <span className="field-kpi-label">{channelNames[ch]}</span>
                    <strong className={providerClass(providers[ch])}>{channelLabel[providers[ch]]}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="field-card field-stack">
              <h3>Envois à vérifier ({filteredIntents.length})</h3>
              {filteredIntents.length === 0 ? (
                <p className="field-muted">Aucun envoi à vérifier.</p>
              ) : (
                filteredIntents.map(item => (
                  <div className="field-divider field-stack" key={item.id}>
                    <p className="field-tabular">
                      <strong>{item.slug}</strong> · {item.event_type} · {item.target_channel} · <span className="field-badge">{sendState[item.state] ?? item.state}</span>
                      {item.simulated ? ' · simulé' : ''} · {plural(item.reserved_credits, 'crédit réservé', 'crédits réservés')} · {time(item.updated_at)}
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
                            setNotice('Résultat enregistré.');
                            await load();
                          });
                        }}
                      >
                        <label>
                          Résultat vérifié
                          <select name="outcome">
                            <option value="sent">Accepté</option>
                            <option value="delivered">Livré</option>
                            <option value="failed">Refusé (rendre le crédit)</option>
                          </select>
                        </label>
                        <label>Référence fournisseur<input name="providerId" maxLength={200} /></label>
                        <button disabled={mutation.busy}>Enregistrer le résultat</button>
                      </form>
                    )}
                  </div>
                ))
              )}
            </section>

            <section className="field-card field-stack">
              <h3>Anciens envois ({filteredLegacy.length})</h3>
              {filteredLegacy.length === 0 ? (
                <p className="field-muted">Aucun ancien envoi à vérifier.</p>
              ) : (
                filteredLegacy.map(item => (
                  <div className="field-divider field-stack" key={item.id}>
                    <p className="field-tabular">
                      <strong>{item.slug}</strong> · {item.event} · <span className="field-badge">{sendState[item.state] ?? item.state}</span>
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
                            setNotice('Résultat enregistré.');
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
                        <button disabled={mutation.busy}>Enregistrer le résultat</button>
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
              <h2>Noter une intervention</h2>
              <p className="field-muted field-meta-line">La note reste définitivement dans le journal. N’y mettez jamais le téléphone d’un client.</p>
              <div className="field-form-grid">
                <label>
                  Commerce
                  <select name="shop" required>
                    <option value="">Choisir</option>
                    {data.shops.map(s => <option key={s.slug} value={s.slug}>{s.name}, {s.city}</option>)}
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
                <label>Référence (facultatif)<input name="reference" maxLength={100} /></label>
              </div>
              <label>Note<textarea name="note" rows={2} minLength={3} maxLength={500} required /></label>
              <button disabled={mutation.busy}>Enregistrer la note</button>
            </form>

            <section className="field-card field-stack">
              <div className="field-row-between">
                <h2>Journal d’administration ({filteredAudit.length})</h2>
                <select value={auditFilter} onChange={e => setAuditFilter(e.target.value)} aria-label="Filtrer le journal">
                  <option value="all">Tout</option>
                  <option value="support">Support</option>
                  <option value="state">État et modules</option>
                  <option value="billing">Packs et crédits</option>
                </select>
              </div>
              {filteredAudit.length === 0 ? (
                <p className="field-muted">Aucune entrée pour l’instant.</p>
              ) : (
                filteredAudit.map(entry => {
                  const actor = typeof entry.meta?.actor_masked === 'string' ? entry.meta.actor_masked : null;
                  return (
                    <div className="field-divider field-row-between" key={entry.id}>
                      <p className="field-tabular field-meta-line">
                        <strong>{time(entry.created_at)}</strong> · <strong>{entry.shop_name ?? entry.slug}</strong> · {statusLabel[entry.action] ?? entry.action}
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
              <h2>État du système</h2>
              <dl className="field-grid field-metrics">
                <div><dt>Base de données</dt><dd className="field-status-ok">En ligne ({systemHealth.dbLatencyMs} ms)</dd></div>
                <div><dt>Migrations appliquées</dt><dd className="field-tabular">{systemHealth.migrations}</dd></div>
                <div><dt>Tables protégées (RLS)</dt><dd className="field-tabular">{systemHealth.rlsTables}</dd></div>
                <div><dt>Serveur en ligne depuis</dt><dd className="field-tabular">{formatUptime(systemHealth.uptimeSeconds)}</dd></div>
                <div><dt>Webhooks reçus</dt><dd className="field-tabular">{systemHealth.webhookEvents}</dd></div>
                <div><dt>Secret webhook</dt><dd className={systemHealth.webhookConfigured ? 'field-status-ok' : 'field-status-warn'}>{systemHealth.webhookConfigured ? 'Configuré' : 'Absent (503)'}</dd></div>
                <div><dt>Tâches de fond</dt><dd>{systemHealth.runJobs ? 'Dans le serveur' : 'Worker séparé'}</dd></div>
                <div><dt>Mode démo</dt><dd>{systemHealth.demoMode ? 'Activé' : 'Désactivé'}</dd></div>
              </dl>
            </section>

            <div className="field-grid">
              <section className="field-card field-stack">
                <h3>Événements des tickets</h3>
                <ul className="field-cc-list">
                  <li className="field-row-between field-tabular"><span>En attente</span><strong>{systemHealth.outbox.pending}</strong></li>
                  <li className="field-row-between field-tabular"><span>En traitement</span><strong>{systemHealth.outbox.processing}</strong></li>
                  <li className="field-row-between field-tabular"><span>Distribués</span><strong>{systemHealth.outbox.dispatched}</strong></li>
                  <li className="field-row-between field-tabular"><span>Échoués</span><strong className={systemHealth.outbox.failed > 0 ? 'field-status-warn' : ''}>{systemHealth.outbox.failed}</strong></li>
                </ul>
              </section>

              <section className="field-card field-stack">
                <h3>File des notifications</h3>
                <ul className="field-cc-list">
                  <li className="field-row-between field-tabular"><span>En attente</span><strong>{systemHealth.intents.pending}</strong></li>
                  <li className="field-row-between field-tabular"><span>En cours / bloqués</span><strong>{systemHealth.intents.leased} / {systemHealth.intents.stale_leased}</strong></li>
                  <li className="field-row-between field-tabular"><span>Envoyés / livrés</span><strong>{systemHealth.intents.sent} / {systemHealth.intents.delivered}</strong></li>
                  <li className="field-row-between field-tabular"><span>À vérifier</span><strong className={systemHealth.intents.unknown > 0 ? 'field-status-warn' : ''}>{systemHealth.intents.unknown}</strong></li>
                  <li className="field-row-between field-tabular"><span>Échecs / crédits insuffisants</span><strong>{systemHealth.intents.failed} / {systemHealth.intents.no_balance}</strong></li>
                  <li className="field-row-between field-tabular"><span>Canal non activé / expirés</span><strong>{systemHealth.intents.blocked} / {systemHealth.intents.expired}</strong></li>
                </ul>
              </section>
            </div>

            <section className="field-card field-stack">
              <h3>Coût d’un envoi</h3>
              <p className="field-muted field-tabular">
                Page de suivi et notifications : gratuit. WhatsApp : {(systemHealth.unitCostWaCents / 100).toFixed(2)} DH. SMS : {(systemHealth.unitCostSmsCents / 100).toFixed(2)} DH.
              </p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
