import { useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Eye,
  MessageCircle,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Chair, Member, Perms, RoleModel } from '../types';
import {
  ROLE_LABEL,
  ROLE_SUMMARY,
  defaultPerms,
  initials,
  normalizeMoroccanPhone,
  validateMemberInvite,
} from '../utils/queueLogic';

interface EquipeViewProps {
  shopName: string;
  members: Member[];
  chairs: Chair[];
  isOwner: boolean;
  whatsappSim: string | null;
  onInvite: (payload: {
    name: string;
    phone: string;
    role: RoleModel;
    resource: string;
    perms: Perms;
  }) => void;
  onAcceptInvite: (member: Member) => void;
  onToggleSuspend: (member: Member) => void;
  onRemoveMember: (member: Member) => void;
  onPreviewAs: (member: Member) => void;
}

export function EquipeView({
  shopName,
  members,
  chairs,
  isOwner,
  whatsappSim,
  onInvite,
  onAcceptInvite,
  onToggleSuspend,
  onRemoveMember,
  onPreviewAs,
}: EquipeViewProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [showMatrix, setShowMatrix] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<RoleModel>('secretaire');
  const [newResource, setNewResource] = useState('Toutes');
  const [newPerms, setNewPerms] = useState<Perms>(() => defaultPerms('secretaire'));
  const [personalizeOpen, setPersonalizeOpen] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [copiedWa, setCopiedWa] = useState(false);

  const resourceOptions = ['Toutes', ...chairs.map((c) => c.label)];

  const chooseRole = (r: RoleModel) => {
    setNewRole(r);
    setNewPerms(defaultPerms(r));
    setNewResource(r === 'employe' ? chairs[1]?.label ?? chairs[0]?.label ?? 'Toutes' : 'Toutes');
  };

  const submitInvite = () => {
    const err = validateMemberInvite(newName, newPhone);
    if (err) {
      setTeamError(err);
      return;
    }
    setTeamError('');
    onInvite({
      name: newName.trim(),
      phone: newPhone.trim(),
      role: newRole,
      resource: newResource,
      perms: newPerms,
    });
    setNewName('');
    setNewPhone('');
    setShowAdd(false);
    setPersonalizeOpen(false);
  };

  const copyWhatsApp = async () => {
    if (!whatsappSim) return;
    try {
      await navigator.clipboard.writeText(whatsappSim);
    } catch {
      /* fallback ignored in sandbox */
    }
    setCopiedWa(true);
    window.setTimeout(() => setCopiedWa(false), 2000);
  };

  const permSwitch = (label: string, hint: string, key: keyof Perms) => {
    const on = newPerms[key];
    return (
      <div key={key} className="flex items-center justify-between gap-4 py-3">
        <div>
          <p className="text-sm font-bold text-[var(--violet)]">{label}</p>
          <p className="text-xs font-semibold text-[var(--muted)]">{hint}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          onClick={() => setNewPerms({ ...newPerms, [key]: !on })}
          className="inline-flex min-h-[44px] min-w-[48px] shrink-0 items-center justify-end"
        >
          <span
            className={`relative block h-7 w-12 rounded-full transition-colors ${
              on ? 'bg-[var(--violet)]' : 'bg-[var(--line-strong)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-1 left-0 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                on ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </span>
        </button>
      </div>
    );
  };

  const statusText = (m: Member) => {
    if (m.status === 'Actif') {
      return (
        <span className="rounded-md bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--success)] whitespace-nowrap shrink-0">
          Actif
        </span>
      );
    }
    if (m.status === 'Suspendu') {
      return (
        <span className="rounded-md bg-[var(--surface-inset)] px-2 py-0.5 text-[11px] font-bold text-[var(--muted)] whitespace-nowrap shrink-0">
          Suspendu
        </span>
      );
    }
    return (
      <span className="rounded-md bg-[var(--amber-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--amber)] whitespace-nowrap shrink-0">
        {m.status}
      </span>
    );
  };

  return (
    <div className="animate-enter mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold text-[var(--muted)]">
            {shopName} · Propriétaire + 2 utilisateurs gratuits
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--violet-deep)] sm:text-[30px]">
            Équipe & permissions
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowMatrix(!showMatrix)}
            aria-expanded={showMatrix}
            className="glass-sub-interactive font-display inline-flex min-h-[44px] sm:min-h-[42px] items-center gap-2 rounded-xl px-4 text-sm font-semibold text-[var(--violet-deep)] whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Comparer les rôles
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(!showAdd)}
            className="btn-cta-gradient font-display inline-flex min-h-[44px] sm:min-h-[42px] items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white transition-all whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Ajouter un utilisateur
          </button>
        </div>
      </div>

      {/* Collapsible role matrix */}
      {showMatrix && (
        <section
          aria-label="Comparatif des rôles"
          className="glass-card-strong animate-enter mt-5 overflow-x-auto rounded-3xl p-5"
        >
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--line)] text-xs font-bold text-[var(--muted)]">
                <th className="py-2.5 pr-4">Fonctionnalité</th>
                <th className="px-3 py-2.5">Propriétaire</th>
                <th className="px-3 py-2.5">Gérant</th>
                <th className="px-3 py-2.5">Secrétaire</th>
                <th className="px-3 py-2.5">Employé</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-xs font-semibold">
              {[
                ['File, toutes ressources', 'Oui', 'Oui', 'Oui', 'Non'],
                ['File, sa ressource', 'Oui', 'Oui', 'Oui', 'Oui'],
                ['Numéros clients', 'Visibles', 'Visibles', 'Masqués', 'Non'],
                ['Pause & fermeture', 'Oui', 'Oui', 'Oui', 'Non'],
                ['Priorité forcée', 'Oui', 'Oui', 'Motif requis', 'Non'],
                ['Packs SMS & journal complet', 'Oui', 'Non', 'Non', 'Non'],
              ].map((row) => (
                <tr key={row[0]}>
                  <td className="py-2.5 pr-4 font-bold text-[var(--violet)]">{row[0]}</td>
                  <td className="px-3 py-2.5 text-[var(--success)]">{row[1]}</td>
                  <td className="px-3 py-2.5">{row[2]}</td>
                  <td className="px-3 py-2.5">{row[3]}</td>
                  <td className="px-3 py-2.5 text-[var(--muted)]">{row[4]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Add User panel */}
      {showAdd && (
        <section
          aria-label="Ajouter un utilisateur"
          className="glass-card-strong animate-enter mt-5 rounded-3xl p-4 sm:p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--violet)]">
                Nouvelle invitation WhatsApp
              </h2>
              <p className="text-xs font-semibold text-[var(--muted)]">
                Lien unique lié au numéro, valable 24h · Zéro mot de passe.
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block min-w-0">
              <span className="mb-1.5 block text-sm font-bold text-[var(--violet-deep)]">Nom</span>
              <input
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setTeamError('');
                }}
                placeholder="Ex: Amina"
                className="glass-input min-h-[48px] w-full rounded-xl px-4 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)]"
              />
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 block text-sm font-bold text-[var(--violet-deep)]">Numéro WhatsApp</span>
              <input
                value={newPhone}
                onChange={(e) => {
                  setNewPhone(e.target.value);
                  setTeamError('');
                }}
                placeholder="06 XX XX XX XX"
                inputMode="tel"
                className="glass-input tabular-nums min-h-[48px] w-full rounded-xl px-4 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)]"
              />
              {newPhone.replace(/\D/g, '').length >= 9 && (
                <span className="tabular-nums mt-1 block text-[11px] font-semibold text-[var(--muted)]">
                  Normalisé : {normalizeMoroccanPhone(newPhone)}
                </span>
              )}
            </label>
          </div>

          <div className="mt-5">
            <p className="text-sm font-bold text-[var(--violet)]">Modèle de rôle</p>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label="Modèle de rôle">
              {(['gerant', 'secretaire', 'employe', 'lecture'] as RoleModel[]).map((r) => {
                const active = newRole === r;
                return (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={active}
                    onClick={() => chooseRole(r)}
                    className={`rounded-2xl p-3 text-left transition-all ${
                      active
                        ? 'bg-[var(--violet)] text-white shadow-sm ring-2 ring-[var(--coral)]/60'
                        : 'bg-[var(--page)] text-[var(--ink)] ring-1 ring-[var(--line)] hover:bg-[var(--lavender-soft)]'
                    }`}
                  >
                    <p className="font-display text-sm font-bold">{ROLE_LABEL[r]}</p>
                    <p className={`mt-0.5 text-[11px] font-semibold leading-snug ${active ? 'text-white/75' : 'text-[var(--muted)]'}`}>
                      {ROLE_SUMMARY[r]}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5">
            <p className="text-sm font-bold text-[var(--violet)]">Périmètre / Ressource</p>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Ressource">
              {resourceOptions.map((res) => (
                <button
                  key={res}
                  type="button"
                  aria-pressed={newResource === res}
                  onClick={() => setNewResource(res)}
                  className={`min-h-[44px] sm:min-h-[40px] rounded-xl px-4 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    newResource === res
                      ? 'bg-[var(--violet)] text-white'
                      : 'bg-[var(--lavender-soft)] text-[var(--violet)] hover:bg-[var(--lavender)]'
                  }`}
                >
                  {res}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 rounded-2xl bg-[var(--page)] px-4 ring-1 ring-[var(--line)]">
            <button
              type="button"
              onClick={() => setPersonalizeOpen(!personalizeOpen)}
              aria-expanded={personalizeOpen}
              className="font-display flex min-h-[48px] w-full items-center justify-between text-sm font-bold text-[var(--violet)]"
            >
              Personnaliser les droits fins
              <ChevronDown
                className={`h-4 w-4 transition-transform ${personalizeOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {personalizeOpen && (
              <div className="divide-y divide-[var(--line)] border-t border-[var(--line)] pb-1">
                {permSwitch('Voir les numéros clients', 'Sinon les numéros restent masqués', 'voirNumeros')}
                {permSwitch('Pause et fermeture', 'Mettre la file globale en pause', 'pause')}
                {permSwitch('Réservations', 'Gérer les tranches Men be3d', 'reservations')}
                {permSwitch('Priorité forcée', 'Toujours avec motif journalisé', 'priorite')}
              </div>
            )}
          </div>

          {teamError && (
            <p role="alert" className="mt-4 rounded-xl bg-[var(--red-soft)] px-4 py-3 text-sm font-bold text-[var(--red)]">
              {teamError}
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setShowAdd(false);
                setTeamError('');
              }}
              className="font-display min-h-[48px] rounded-xl bg-[var(--page)] px-5 text-sm font-semibold text-[var(--muted)] ring-1 ring-[var(--line)] transition-colors hover:bg-[var(--lavender-soft)] whitespace-nowrap"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={submitInvite}
              className="font-display inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--success)] px-6 text-sm font-semibold text-white transition-colors hover:brightness-95 whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              Inviter par WhatsApp
            </button>
          </div>
        </section>
      )}

      {/* Simulated WhatsApp invitation preview */}
      {whatsappSim && (
        <div
          role="status"
          className="glass-dark animate-enter mt-5 flex flex-col gap-3 rounded-3xl p-5 text-white sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-xs font-bold text-[var(--coral)]">
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Message WhatsApp d’invitation (simulation)
            </p>
            <p className="mt-2 rounded-2xl bg-white/10 px-4 py-3 text-sm font-semibold leading-relaxed [overflow-wrap:anywhere]">
              {whatsappSim}
            </p>
          </div>
          <button
            type="button"
            onClick={copyWhatsApp}
            className="font-display inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-xs font-bold text-[var(--violet)] transition-colors hover:bg-[var(--lavender)] whitespace-nowrap"
          >
            {copiedWa ? <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copiedWa ? 'Copié' : 'Copier'}
          </button>
        </div>
      )}

      {/* Bento Team cards grid */}
      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {members.map((m) => {
          const isMemberOwner = m.role === 'proprietaire';
          const activePerms: string[] = [];
          if (m.perms.voirNumeros) activePerms.push('Numéros visibles');
          if (m.perms.pause) activePerms.push('Pause');
          if (m.perms.reservations) activePerms.push('Réservations');
          if (m.perms.priorite) activePerms.push('Priorité');

          return (
            <li
              key={m.id}
              className={`flex min-w-0 flex-col rounded-3xl p-4 sm:p-5 ${
                isMemberOwner ? 'glass-dark text-white' : 'glass-card'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <span
                  className={`font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-base font-bold text-white ${
                    isMemberOwner
                      ? 'border border-white/25 bg-white/15'
                      : 'bg-[var(--violet)] ring-2 ring-[var(--coral)]/60 ring-offset-2 ring-offset-white/60'
                  }`}
                >
                  {initials(m.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2
                      className={`font-display truncate text-lg font-bold ${
                        isMemberOwner ? 'text-white' : 'text-[var(--violet)]'
                      }`}
                    >
                      {m.name}
                    </h2>
                    {statusText(m)}
                  </div>
                  <p className={`text-xs font-semibold ${isMemberOwner ? 'text-white/75' : 'text-[var(--muted)]'}`}>
                    {ROLE_LABEL[m.role]} · {m.resource === 'Toutes' ? 'Toutes ressources' : m.resource}
                  </p>
                  {m.phone && (
                    <p className={`tabular-nums mt-0.5 text-xs font-semibold ${isMemberOwner ? 'text-white/70' : 'text-[var(--muted)]'}`}>
                      {m.phone}
                    </p>
                  )}
                </div>
              </div>

              <p className={`mt-3 text-xs font-semibold ${isMemberOwner ? 'text-white/70' : 'text-[var(--muted)]'}`}>
                Droits :{' '}
                <span className={isMemberOwner ? 'text-white' : 'text-[var(--ink)]'}>
                  {activePerms.length > 0 ? activePerms.join(' · ') : 'Sa ressource uniquement (Suivant / Absent)'}
                </span>
              </p>

              <div
                className={`mt-4 flex flex-wrap gap-2 border-t pt-3.5 ${
                  isMemberOwner ? 'border-white/15' : 'border-[var(--line)]/70'
                }`}
              >
                {isOwner && !isMemberOwner && m.status === 'Actif' && (
                  <button
                    type="button"
                    onClick={() => onPreviewAs(m)}
                    className="btn-indigo-gradient font-display inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-white transition-all whitespace-nowrap shrink-0"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Voir comme
                  </button>
                )}
                {(m.status === 'Invité' || m.status === 'Invitée') && (
                  <button
                    type="button"
                    onClick={() => onAcceptInvite(m)}
                    className="font-display inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--success)] px-3.5 text-xs font-semibold text-white transition-colors hover:brightness-95 whitespace-nowrap shrink-0"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" /> Simuler l’acceptation
                  </button>
                )}
                {isOwner && !isMemberOwner && (m.status === 'Actif' || m.status === 'Suspendu') && (
                  <button
                    type="button"
                    onClick={() => onToggleSuspend(m)}
                    className={`font-display inline-flex min-h-[44px] sm:min-h-[40px] items-center rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      m.status === 'Actif'
                        ? 'bg-[var(--amber-soft)] text-[var(--amber)] hover:bg-[var(--amber)] hover:text-white'
                        : 'bg-[var(--success-soft)] text-[var(--success)] hover:bg-[var(--success)] hover:text-white'
                    }`}
                  >
                    {m.status === 'Actif' ? 'Suspendre' : 'Réactiver'}
                  </button>
                )}
                {isOwner && !isMemberOwner && (
                  <button
                    type="button"
                    onClick={() => onRemoveMember(m)}
                    aria-label={`Retirer ${m.name}`}
                    className="font-display sm:ml-auto inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-1 rounded-xl bg-[var(--red-soft)] px-3 text-xs font-semibold text-[var(--red)] transition-colors hover:bg-[var(--red)] hover:text-white whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Retirer
                  </button>
                )}
                {isMemberOwner && (
                  <span className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-white/80">
                    <Users className="h-3.5 w-3.5 text-[var(--coral)]" aria-hidden="true" /> Propriétaire principal
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
