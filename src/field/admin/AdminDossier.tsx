import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useLive, useMutation } from '../live';
import { roleNames, sendState, statusLabel, type ShopDossier } from './adminTypes';
import { plural, time } from '../types';

type Props = {
  slug: string;
  onBack: () => void;
  onChanged: (message: string) => Promise<void>;
};

export function AdminDossier({ slug, onBack, onChanged }: Props) {
  const { data, error, load } = useLive<ShopDossier>(`/admin/shops/${slug}`);
  const mutation = useMutation();
  const [notice, setNotice] = useState('');
  const [stateReason, setStateReason] = useState('');
  const [confirmAction, setConfirmAction] = useState<null | { closed?: boolean; paused?: boolean; label: string }>(null);
  const [moduleReason, setModuleReason] = useState('');
  const [modDraft, setModDraft] = useState<{ nouba: boolean; wajed: boolean; reviews: boolean } | null>(null);
  const [supportCategory, setSupportCategory] = useState<'support' | 'incident' | 'onboarding' | 'billing' | 'compliance'>('support');
  const [supportNote, setSupportNote] = useState('');
  const [supportRef, setSupportRef] = useState('');

  if (!data) {
    return (
      <section className="field-card field-stack">
        <button type="button" className="secondary" onClick={onBack}>Retour aux commerces</button>
        <p role={error ? 'alert' : 'status'}>{error || 'Chargement du dossier commerce…'} {error && <button type="button" className="secondary" onClick={()=>void load()}>Réessayer</button>}</p>
      </section>
    );
  }

  const { shop, autonomy, roles, ledger, actions, incidents } = data;
  const mods = modDraft ?? {
    nouba: shop.nouba_enabled,
    wajed: shop.wajed_enabled,
    reviews: shop.reviews_enabled,
  };
  const costDh = (ledger.totals.total_cost_cents / 100).toFixed(2);
  const isPremium = shop.plan === 'premium';

  function applyState(payload: { closed?: boolean; paused?: boolean }, label: string) {
    const clean = stateReason.trim();
    if (clean.length < 3) return;
    void mutation.run(async () => {
      setNotice('');
      await api(`/admin/shops/${shop.slug}/state`, { ...payload, reason: clean });
      setStateReason('');
      setConfirmAction(null);
      await load();
      await onChanged(`${label} enregistrée pour ${shop.name}.`);
      setNotice(`${label} enregistrée et auditée.`);
    });
  }

  function submitModules(event: FormEvent) {
    event.preventDefault();
    void mutation.run(async () => {
      setNotice('');
      await api(`/admin/shops/${shop.slug}/modules`, {
        nouba_enabled: mods.nouba,
        wajed_enabled: mods.wajed,
        reviews_enabled: mods.reviews,
        reason: moduleReason.trim(),
      });
      setModuleReason('');
      setModDraft(null);
      await load();
      await onChanged(`Modules mis à jour pour ${shop.name}.`);
      setNotice('Modules mis à jour et audités.');
    });
  }

  function submitSupport(event: FormEvent) {
    event.preventDefault();
    void mutation.run(async () => {
      setNotice('');
      await api(`/admin/shops/${shop.slug}/support`, {
        category: supportCategory,
        note: supportNote.trim(),
        reference: supportRef.trim() || undefined,
      });
      setSupportNote('');
      setSupportRef('');
      await load();
      await onChanged(`Note de support auditée pour ${shop.name}.`);
      setNotice('Note enregistrée dans le journal.');
    });
  }

  return (
    <div className="field-stack">
      <div className="field-row-between">
        <button type="button" className="secondary" onClick={onBack}>Retour aux commerces</button>
        <div className="field-row">
          <a className="field-button secondary" href={`/${shop.slug}`} target="_blank" rel="noreferrer">Page publique</a>
          <span className={shop.demo ? 'field-badge field-badge-accent' : 'field-badge'}>
            {shop.demo ? 'Démonstration' : 'Commerce réel'}
          </span>
        </div>
      </div>

      {(error || mutation.error) && <p className="field-error" role="alert">{error || mutation.error}</p>}
      {notice && <p className="field-status-ok" role="status">{notice}</p>}

      <section className="field-card field-stack">
        <div className="field-row-between">
          <div>
            <h2>{shop.name}</h2>
            <p className="field-muted field-tabular">
              {shop.city}, créé le {time(shop.created_at)}
            </p>
          </div>
          <div className="field-row">
            <span className={shop.closed ? 'field-badge field-badge-accent' : shop.paused ? 'field-badge' : 'field-badge field-cc-ok'}>
              {shop.closed ? 'Suspendu' : shop.paused ? 'En pause' : 'Ouvert'}
            </span>
            <span className="field-badge">{isPremium ? 'Premium' : 'Gratuit'}</span>
            <span className={autonomy.autonomous ? 'field-badge field-cc-ok' : 'field-badge'}>
              Autonomie {autonomy.score}/{autonomy.total}
            </span>
          </div>
        </div>

        <dl className="field-grid field-metrics">
          <div><dt>Tickets</dt><dd className="field-tabular">{shop.tickets_total}</dd></div>
          <div><dt>En 7 jours / 30 jours</dt><dd className="field-tabular">{shop.tickets_7d} / {shop.tickets_30d}</dd></div>
          <div><dt>Avis demandés / clics Google</dt><dd className="field-tabular">{shop.reviews_total} / {shop.reviews_clicks}</dd></div>
          <div><dt>Solde crédits</dt><dd className="field-tabular">{shop.sms_balance}{shop.sms_reserved ? ` dont ${plural(shop.sms_reserved, 'réservé')}` : ''}</dd></div>
          <div><dt>Coût des envois</dt><dd className="field-tabular">{costDh} DH</dd></div>
          <div><dt>Incidents ouverts</dt><dd className="field-tabular">{shop.open_incidents + shop.tickets_locked_pickup}</dd></div>
        </dl>
      </section>

      <div className="field-grid">
        <section className="field-card field-stack">
          <h3>Autonomie du commerce</h3>
          <ul className="field-cc-checklist">
            {autonomy.checks.map(check => (
              <li key={check.key} className={check.ok ? 'is-ok' : ''}>
                <span aria-hidden="true">{check.ok ? '✓' : '○'}</span>
                <span>{check.label}</span>
              </li>
            ))}
          </ul>
          <p className="field-muted field-meta-line field-tabular">
            {plural(shop.resources_count, 'poste')}, {plural(shop.services_count, 'service')}, {plural(shop.scans_total, 'scan')} du QR, {plural(shop.qr_tickets_total, 'ticket pris', 'tickets pris')} par les clients, {plural(shop.reviews_unread, 'retour privé non lu', 'retours privés non lus')}
          </p>
        </section>

        <section className="field-card field-stack">
          <h3>État et offre</h3>
          <label>
            Motif (obligatoire pour changer l’état)
            <input
              value={stateReason}
              onChange={e => setStateReason(e.target.value)}
              placeholder="Ex. : demande commerçant, vérification facturation…"
              maxLength={240}
            />
          </label>
          <div className="field-row">
            {shop.closed ? (
              <button
                type="button"
                disabled={mutation.busy || stateReason.trim().length < 3}
                onClick={() => setConfirmAction({ closed: false, label: 'Réactivation' })}
              >
                Réactiver le commerce
              </button>
            ) : (
              <button
                type="button"
                className="secondary field-danger-btn"
                disabled={mutation.busy || stateReason.trim().length < 3}
                onClick={() => setConfirmAction({ closed: true, label: 'Suspension' })}
              >
                Suspendre le commerce
              </button>
            )}
            <button
              type="button"
              className="secondary"
              disabled={mutation.busy || stateReason.trim().length < 3}
              onClick={() => setConfirmAction({ paused: !shop.paused, label: shop.paused ? 'Reprise' : 'Pause' })}
            >
              {shop.paused ? 'Lever la pause' : 'Mettre en pause'}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={mutation.busy}
              onClick={() => void mutation.run(async () => {
                const nextPlan = isPremium ? 'free' : 'premium';
                await api('/admin/plan', { shop: shop.slug, plan: nextPlan });
                await load();
                await onChanged(`Offre de ${shop.name} passée en ${nextPlan === 'premium' ? 'Premium' : 'Gratuit'}.`);
                setNotice(`Offre passée en ${nextPlan === 'premium' ? 'Premium (publicité désactivée)' : 'Gratuit'}.`);
              })}
            >
              {isPremium ? 'Passer en Gratuit' : 'Passer en Premium'}
            </button>
          </div>
          {confirmAction && (
            <div className="field-card field-confirm-box field-stack-tight" role="alertdialog" aria-label={`Confirmer ${confirmAction.label}`}>
              <p><strong>{confirmAction.label} de {shop.name}</strong>, motif : {stateReason.trim()}</p>
              <div className="field-row">
                <button
                  type="button"
                  disabled={mutation.busy}
                  onClick={() => applyState({ closed: confirmAction.closed, paused: confirmAction.paused }, confirmAction.label)}
                >
                  Confirmer
                </button>
                <button type="button" className="secondary" onClick={() => setConfirmAction(null)}>Annuler</button>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="field-grid">
        <form className="field-card field-form" onSubmit={submitModules}>
          <h3>Modules activés</h3>
          <label className="field-check">
            <input
              type="checkbox"
              checked={mods.nouba}
              onChange={e => setModDraft({ ...mods, nouba: e.target.checked })}
            />
            Nouba (file et créneaux)
          </label>
          <label className="field-check">
            <input
              type="checkbox"
              checked={mods.wajed}
              onChange={e => setModDraft({ ...mods, wajed: e.target.checked })}
            />
            Wajed (dépôts et retraits)
          </label>
          <label className="field-check">
            <input
              type="checkbox"
              checked={mods.reviews}
              onChange={e => setModDraft({ ...mods, reviews: e.target.checked })}
            />
            Avis Daba (Google et retour privé)
          </label>
          <label>
            Motif du changement
            <input
              value={moduleReason}
              onChange={e => setModuleReason(e.target.value)}
              placeholder="Ex. : activation Wajed à la demande du gérant"
              minLength={3}
              maxLength={240}
              required
            />
          </label>
          <button disabled={mutation.busy || (!mods.nouba && !mods.wajed && !mods.reviews) || moduleReason.trim().length < 3}>
            Enregistrer les modules
          </button>
        </form>

        <form className="field-card field-form" onSubmit={submitSupport}>
          <h3>Noter une intervention</h3>
          <label>
            Catégorie
            <select value={supportCategory} onChange={e => setSupportCategory(e.target.value as typeof supportCategory)}>
              <option value="support">Support</option>
              <option value="onboarding">Accompagnement</option>
              <option value="incident">Incident technique</option>
              <option value="billing">Facturation / pack</option>
              <option value="compliance">Conformité</option>
            </select>
          </label>
          <label>
            Note (jamais de téléphone client)
            <textarea
              value={supportNote}
              onChange={e => setSupportNote(e.target.value)}
              rows={3}
              minLength={3}
              maxLength={500}
              required
              placeholder="Résumé factuel de l’action ou du problème…"
            />
          </label>
          <label>
            Référence (facultatif)
            <input value={supportRef} onChange={e => setSupportRef(e.target.value)} maxLength={100} />
          </label>
          <button disabled={mutation.busy || supportNote.trim().length < 3}>Enregistrer la note</button>
        </form>
      </div>

      <div className="field-grid">
        <section className="field-card field-stack">
          <h3>Équipe</h3>
          {roles.length === 0 ? (
            <p className="field-muted">Aucun membre enregistré.</p>
          ) : (
            <ul className="field-cc-list">
              {roles.map((r, idx) => (
                <li key={`${r.role}-${idx}`} className="field-row-between field-tabular">
                  <span>{roleNames[r.role] ?? r.role} · {r.active ? 'Actif' : 'Suspendu'}</span>
                  <strong>{r.count}</strong>
                </li>
              ))}
            </ul>
          )}
          <p className="field-muted field-meta-line">
            Les numéros des membres et des clients ne sont jamais affichés ici.
          </p>
        </section>

        <section className="field-card field-stack">
          <h3>Incidents du commerce</h3>
          {incidents.intents.length === 0 && incidents.legacy.length === 0 && shop.tickets_locked_pickup === 0 ? (
            <p className="field-muted">Aucun incident ouvert.</p>
          ) : (
            <ul className="field-cc-list">
              {shop.tickets_locked_pickup > 0 && (
                <li className="field-alert-text field-tabular">{plural(shop.tickets_locked_pickup, 'retrait bloqué', 'retraits bloqués')} après 5 codes erronés</li>
              )}
              {incidents.intents.map(item => (
                <li key={item.id} className="field-tabular">
                  <strong>{item.event_type}</strong> · {item.target_channel} · {sendState[item.state] ?? item.state} {item.simulated ? '· simulé' : ''} · {time(item.updated_at)}
                </li>
              ))}
              {incidents.legacy.map(item => (
                <li key={item.id} className="field-tabular">
                  <strong>{item.event}</strong> · {sendState[item.state] ?? item.state} {item.attempt_at ? `· ${time(item.attempt_at)}` : ''}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="field-card field-stack">
        <h3>Journal récent ({actions.length})</h3>
        {actions.length === 0 ? (
          <p className="field-muted">Aucune entrée enregistrée.</p>
        ) : (
          <div className="field-cc-scroll">
            {actions.map(entry => {
              const category = typeof entry.meta?.category === 'string' ? entry.meta.category : null;
              const actor = typeof entry.meta?.actor_masked === 'string' ? entry.meta.actor_masked : null;
              return (
                <p key={entry.id} className="field-divider field-tabular field-meta-line">
                  <strong>{time(entry.created_at)}</strong> · {statusLabel[entry.action] ?? entry.action}
                  {category ? ` [${category}]` : ''}
                  {actor ? ` · par ${actor}` : ''}
                </p>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
