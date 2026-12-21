import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  ListOrdered,
  QrCode,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import type {
  DemoState,
  Member,
  MemberStatus,
  Perms,
  PersonStatus,
  Reservation,
  RoleModel,
  ShopProfile,
  SmsPack,
  Tab,
  ToastNotice,
  View,
} from './types';
import {
  CLIENT_CHAIR_ID,
  ROLE_LABEL,
  advanceChairQueue,
  forcePriorityInQueue,
  getPreset,
  initials,
  loadSavedState,
  markFirstWaitingAbsent,
  pushJournal,
  roleLabel,
  saveState,
  seedState,
  shopShortSlug,
  uid,
} from './utils/queueLogic';
import { LogoMark } from './components/BrandMark';
import { OnboardingView } from './components/OnboardingView';
import { FileView } from './components/FileView';
import { EquipeView } from './components/EquipeView';
import { ClientView } from './components/ClientView';
import { AfficheView } from './components/AfficheView';

function initialViewFromUrl(): View {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'app';
  } catch {
    /* ignore */
  }
  return 'onboarding';
}

export default function App() {
  const [view, setView] = useState<View>(() => initialViewFromUrl());
  const [tab, setTab] = useState<Tab>('file');
  const [state, setState] = useState<DemoState>(() => loadSavedState() ?? seedState());
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  function notify(text: string, tone: ToastNotice['tone'] = 'success') {
    const id = Date.now();
    setToast({ id, text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 3800);
  }

  /* ------------------------------------------------ Active member & permissions */

  const owner = state.members.find((m) => m.role === 'proprietaire') ?? state.members[0];
  const previewMember = previewId ? state.members.find((m) => m.id === previewId) ?? null : null;
  const me: Member = previewMember ?? owner;
  const isOwner = me.role === 'proprietaire';
  const canTeam = isOwner || me.role === 'gerant';
  const canAct = me.role !== 'lecture';
  const visibleChairs =
    me.role === 'employe' && me.resource !== 'Toutes'
      ? state.chairs.filter((c) => c.label === me.resource)
      : state.chairs;
  const showPause = canAct && me.perms.pause;
  const showManual = me.role === 'proprietaire' || me.role === 'gerant' || me.role === 'secretaire';
  const showReservations = me.perms.reservations && me.role !== 'employe';
  const effectiveTab: Tab = tab === 'equipe' && !canTeam ? 'file' : tab;

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [effectiveTab]);

  /* ------------------------------------------------ Onboarding profile sync */

  const handleUpdateProfile = (nextProfile: ShopProfile) => {
    const prevPreset = getPreset(state.profile.metier);
    const nextPreset = getPreset(nextProfile.metier);
    const labelChanged = prevPreset.resourceLabel !== nextPreset.resourceLabel;

    setState((prev) => ({
      ...prev,
      profile: nextProfile,
      chairs: labelChanged
        ? prev.chairs.map((c, idx) => ({
            ...c,
            label: `${nextPreset.resourceLabel} ${idx + 1}`,
          }))
        : prev.chairs,
      members: labelChanged
        ? prev.members.map((m) =>
            m.role === 'employe' && m.resource.startsWith(prevPreset.resourceLabel)
              ? { ...m, resource: m.resource.replace(prevPreset.resourceLabel, nextPreset.resourceLabel) }
              : m,
          )
        : prev.members,
    }));
  };

  const enterApp = () => {
    setPreviewId(null);
    setTab('file');
    setView('app');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /* ------------------------------------------------ Queue actions */

  const handleSuivant = (chairId: string) => {
    const { next, message, tone } = advanceChairQueue(state, chairId, me);
    setState(next);
    notify(message, tone);
  };

  const handleAbsent = (chairId: string) => {
    const { next, message, tone } = markFirstWaitingAbsent(state, chairId, me);
    setState(next);
    notify(message, tone);
  };

  const handlePriorite = (chairId: string, personId: string, motif: string) => {
    const { next, message } = forcePriorityInQueue(state, chairId, personId, motif, me);
    setState(next);
    notify(message, 'warning');
  };

  const handleTogglePause = () => {
    const nextPaused = !state.paused;
    setState({
      ...state,
      paused: nextPaused,
      journal: pushJournal(
        state.journal,
        me,
        nextPaused ? 'a mis la file en pause' : 'a rouvert la file',
        'pause',
      ),
    });
    notify(nextPaused ? 'File mise en pause.' : 'File rouverte.', nextPaused ? 'warning' : 'success');
  };

  const handleAddManual = (chairId: string, name: string) => {
    const chair = state.chairs.find((c) => c.id === chairId);
    setState({
      ...state,
      chairs: state.chairs.map((c) =>
        c.id === chairId
          ? {
              ...c,
              queue: [...c.queue, { id: uid(), name, status: 'present' as PersonStatus, source: 'manuel' }],
            }
          : c,
      ),
      journal: pushJournal(
        state.journal,
        me,
        `a ajouté ${name} manuellement (${chair?.label ?? 'file'})`,
        'client',
      ),
    });
    notify(`${name} ajouté à ${chair?.label ?? 'la file'} (sans téléphone).`);
  };

  const handlePromoteReservation = (res: Reservation) => {
    const targetChair = state.chairs[0];
    setState({
      ...state,
      reservations: state.reservations.filter((r) => r.id !== res.id),
      chairs: state.chairs.map((c) =>
        c.id === targetChair.id
          ? {
              ...c,
              queue: [
                ...c.queue,
                {
                  id: res.id,
                  name: res.name,
                  status: 'present' as PersonStatus,
                  visitor: res.visitor,
                  phone: res.phone,
                  service: res.service,
                },
              ],
            }
          : c,
      ),
      visitorMode: res.id === state.visitorId ? 'daba' : state.visitorMode,
      visitorSlot: res.id === state.visitorId ? null : state.visitorSlot,
      journal: pushJournal(
        state.journal,
        me,
        `a fait entrer ${res.name} (réservation ${res.slot})`,
        'client',
      ),
    });
    notify(`${res.name} est arrivé et rejoint ${targetChair.label}.`);
  };

  const handleRechargeSms = (pack: SmsPack) => {
    setState({
      ...state,
      smsRemaining: state.smsRemaining + pack.credits,
      smsTotalPurchased: state.smsTotalPurchased + pack.credits,
      journal: pushJournal(
        state.journal,
        me,
        `a simulé une recharge de ${pack.credits} SMS (${pack.priceDh} DH)`,
        'sms',
      ),
    });
    notify(`Démo : +${pack.credits} SMS ajoutés (${pack.priceDh} DH simulés).`, 'info');
  };

  const handleResetDemo = () => {
    const fresh = seedState(state.profile);
    setPreviewId(null);
    setTab('file');
    setState(fresh);
    notify('Démo réinitialisée.', 'info');
  };

  /* ------------------------------------------------ Team actions */

  const handleInvite = (payload: {
    name: string;
    phone: string;
    role: RoleModel;
    resource: string;
    perms: Perms;
  }) => {
    const member: Member = {
      id: uid(),
      name: payload.name,
      phone: payload.phone,
      role: payload.role,
      resource: payload.resource,
      status: 'Invité',
      perms: payload.perms,
    };
    const slug = shopShortSlug(state.profile.name);
    const link = `noubtech.ma/${slug}/invite/${uid().slice(0, 6)}`;
    setState({
      ...state,
      members: [...state.members, member],
      whatsappSim: `Salam ${payload.name} ! ${state.profile.name} t’ajoute comme ${ROLE_LABEL[payload.role].toLowerCase()} sur Noubtech.ma. Ouvre ton lien unique ${link}, entre ton code w safi — bla mot de passe.`,
      journal: pushJournal(
        state.journal,
        me,
        `a invité ${payload.name} (${ROLE_LABEL[payload.role]})`,
        'equipe',
      ),
    });
    notify(`Invitation WhatsApp prête pour ${payload.name}.`);
  };

  const handleAcceptInvite = (member: Member) => {
    setState({
      ...state,
      members: state.members.map((m) =>
        m.id === member.id ? { ...m, status: 'Actif' as MemberStatus } : m,
      ),
      journal: pushJournal(state.journal, member, 'a accepté l’invitation', 'equipe'),
    });
    notify(`${member.name} est maintenant actif dans l’équipe.`);
  };

  const handleToggleSuspend = (member: Member) => {
    const suspend = member.status === 'Actif';
    setState({
      ...state,
      members: state.members.map((m) =>
        m.id === member.id
          ? { ...m, status: (suspend ? 'Suspendu' : 'Actif') as MemberStatus }
          : m,
      ),
      journal: pushJournal(
        state.journal,
        me,
        suspend ? `a suspendu ${member.name}` : `a réactivé ${member.name}`,
        'equipe',
      ),
    });
    notify(suspend ? `${member.name} suspendu, accès coupé.` : `${member.name} réactivé.`, suspend ? 'warning' : 'success');
  };

  const handleRemoveMember = (member: Member) => {
    setState({
      ...state,
      members: state.members.filter((m) => m.id !== member.id),
      journal: pushJournal(state.journal, me, `a retiré ${member.name} de l’équipe`, 'equipe'),
    });
    notify(`${member.name} retiré de l’équipe.`, 'info');
  };

  const handlePreviewAs = (member: Member) => {
    setPreviewId(member.id);
    if (member.role !== 'proprietaire' && member.role !== 'gerant') setTab('file');
    notify(`Aperçu actif : tu vois comme ${member.name} (${roleLabel(member)}).`, 'info');
  };

  /* ------------------------------------------------ Client ticket actions */

  const handleTakeTicket = (payload: {
    mode: 'daba' | 'menbe3d';
    slot: string;
    name: string;
    phone: string;
  }) => {
    const id = uid();
    const tel = payload.phone || undefined;
    if (payload.mode === 'daba') {
      setState({
        ...state,
        chairs: state.chairs.map((c) =>
          c.id === CLIENT_CHAIR_ID
            ? {
                ...c,
                queue: [
                  ...c.queue,
                  {
                    id,
                    name: payload.name,
                    status: 'en_route' as PersonStatus,
                    visitor: true,
                    phone: tel,
                    source: 'vitrine',
                  },
                ],
              }
            : c,
        ),
        visitorId: id,
        visitorMode: 'daba',
        visitorSlot: null,
        visitorName: payload.name,
        visitorRetarde: false,
        smsSent: false,
        smsVisible: false,
        visitorDone: false,
        visitorAbsent: false,
        journal: pushJournal(
          state.journal,
          { name: payload.name, role: 'lecture' },
          `a pris son tour (daba) via QR`,
          'client',
        ),
      });
      notify(`${payload.name} a pris son tour (daba).`);
    } else {
      setState({
        ...state,
        reservations: [
          ...state.reservations,
          { id, name: payload.name, slot: payload.slot, visitor: true, phone: tel },
        ],
        visitorId: id,
        visitorMode: 'menbe3d',
        visitorSlot: payload.slot,
        visitorName: payload.name,
        visitorRetarde: false,
        smsSent: false,
        smsVisible: false,
        visitorDone: false,
        visitorAbsent: false,
        journal: pushJournal(
          state.journal,
          { name: payload.name, role: 'lecture' },
          `a réservé la tranche ${payload.slot}`,
          'client',
        ),
      });
      notify(`${payload.name} a réservé : ${payload.slot}.`);
    }
  };

  const handleCancelTicket = () => {
    setState({
      ...state,
      chairs: state.chairs.map((c) => ({
        ...c,
        queue: c.queue.filter((p) => p.id !== state.visitorId),
      })),
      reservations: state.reservations.filter((r) => r.id !== state.visitorId),
      visitorId: null,
      visitorMode: null,
      visitorSlot: null,
      visitorRetarde: false,
      smsVisible: false,
    });
    notify(`${state.visitorName} a annulé son tour.`, 'info');
  };

  const handleJeSuisLa = () => {
    const existingRes = state.reservations.find((r) => r.id === state.visitorId);
    if (existingRes) {
      setState({
        ...state,
        reservations: state.reservations.filter((r) => r.id !== state.visitorId),
        chairs: state.chairs.map((c) =>
          c.id === CLIENT_CHAIR_ID
            ? {
                ...c,
                queue: [
                  ...c.queue,
                  {
                    id: state.visitorId as string,
                    name: state.visitorName,
                    status: 'present' as PersonStatus,
                    visitor: true,
                    phone: existingRes.phone,
                  },
                ],
              }
            : c,
        ),
        visitorMode: 'daba',
        visitorSlot: null,
        visitorRetarde: false,
      });
      notify(`${state.visitorName} est arrivé et rejoint la file.`);
      return;
    }

    setState({
      ...state,
      chairs: state.chairs.map((c) => ({
        ...c,
        queue: c.queue.map((p) =>
          p.id === state.visitorId ? { ...p, status: 'present' as PersonStatus, retarde: false } : p,
        ),
      })),
      visitorRetarde: false,
    });
    notify(`${state.visitorName} est marqué présent.`);
  };

  const handleJeRetarde = () => {
    setState({
      ...state,
      chairs: state.chairs.map((c) => ({
        ...c,
        queue: c.queue.map((p) =>
          p.id === state.visitorId ? { ...p, status: 'en_route' as PersonStatus, retarde: true } : p,
        ),
      })),
      visitorRetarde: true,
    });
    notify(`${state.visitorName} retarde un peu.`, 'warning');
  };

  const handleClearVisitorFlags = () => {
    setState({
      ...state,
      visitorId: null,
      visitorMode: null,
      visitorSlot: null,
      visitorDone: false,
      visitorAbsent: false,
      visitorRetarde: false,
      smsVisible: false,
    });
  };

  /* ------------------------------------------------ Onboarding View */

  if (view === 'onboarding') {
    return (
      <OnboardingView
        profile={state.profile}
        onUpdateProfile={handleUpdateProfile}
        onComplete={enterApp}
        onSkipToDemo={enterApp}
      />
    );
  }

  /* ------------------------------------------------ Main Workspace Shell */

  const navItems: { id: Tab; label: string; shortLabel: string; icon: typeof ListOrdered }[] = [
    { id: 'file', label: 'File', shortLabel: 'File', icon: ListOrdered },
    ...(canTeam
      ? [{ id: 'equipe' as Tab, label: 'Équipe', shortLabel: 'Équipe', icon: Users }]
      : []),
    { id: 'client', label: 'Page client', shortLabel: 'Client', icon: Smartphone },
    { id: 'affiche', label: 'Affiche', shortLabel: 'Affiche', icon: QrCode },
  ];

  return (
    <div className="min-h-screen bg-pattern pb-24 md:pb-10">
      {/* Floating Smart-Glass navigation dock (true 15% optical glass) */}
      <div className="no-print sticky top-0 z-40 px-3 pt-3 sm:px-6">
        <header className="glass-header mx-auto max-w-6xl rounded-2xl">
          <div className="flex h-14 items-center justify-between gap-4 px-3.5 sm:h-15 sm:px-5">
            {/* Zone 1: Brand logo / wordmark */}
            <button
              type="button"
              onClick={() => setView('onboarding')}
              title="Revenir à l’onboarding"
              className="flex items-center gap-2 text-left transition-opacity hover:opacity-80 whitespace-nowrap shrink-0"
            >
              <LogoMark compact />
            </button>

            {/* Zone 2: Clean optical desktop segmented switcher */}
            <nav
              aria-label="Navigation principale"
              className="hidden items-center gap-1 rounded-xl border border-[var(--line)]/80 bg-[var(--surface-inset)]/80 p-1 md:flex"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = effectiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    aria-pressed={active}
                    className={`font-display inline-flex min-h-[34px] items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-all duration-150 whitespace-nowrap shrink-0 ${
                      active
                        ? 'btn-indigo-gradient text-white'
                        : 'text-[var(--muted)] hover:bg-white hover:text-[var(--violet-deep)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Quiet active member identity */}
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="flex items-center gap-2.5 whitespace-nowrap">
                <span className="btn-cta-gradient font-display flex h-8 w-8 items-center justify-center rounded-xl text-[11px] font-bold text-white">
                  {initials(me.name)}
                </span>
                <div className="hidden leading-tight sm:block">
                  <p className="font-display text-xs font-bold text-[var(--violet-deep)]">{me.name}</p>
                  <p className="text-[11px] font-semibold text-[var(--muted)]">{roleLabel(me)}</p>
                </div>
                <span className="text-xs font-bold text-[var(--violet-deep)] sm:hidden">{me.name}</span>
              </div>
            </div>
          </div>

          {/* Role preview alert bar */}
          {previewMember && (
            <div className="rounded-b-2xl border-t border-[var(--amber)]/20 bg-[var(--amber-soft)]/95 px-4 py-2 text-[var(--amber)] sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-xs font-bold sm:text-sm">
                  <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Aperçu — tu vois comme {previewMember.name} · {roleLabel(previewMember)}
                </p>
                <button
                  type="button"
                  onClick={() => setPreviewId(null)}
                  className="btn-indigo-gradient font-display inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Retour propriétaire
                </button>
              </div>
            </div>
          )}
        </header>
      </div>

      {/* Main view content */}
      <main>
        {effectiveTab === 'file' && (
          <FileView
            state={state}
            me={me}
            isOwner={isOwner}
            canAct={canAct}
            showPause={showPause}
            showManual={showManual}
            showReservations={showReservations}
            visibleChairs={visibleChairs}
            onSuivant={handleSuivant}
            onAbsent={handleAbsent}
            onPriorite={handlePriorite}
            onTogglePause={handleTogglePause}
            onAddManual={handleAddManual}
            onPromoteReservation={handlePromoteReservation}
            onSimulateCall={(personName, masked) =>
              notify(`Appel simulé vers ${personName} (${masked}).`, 'info')
            }
            onRechargeSms={handleRechargeSms}
            onResetDemo={handleResetDemo}
            onGoToClient={() => setTab('client')}
          />
        )}

        {effectiveTab === 'equipe' && (
          <EquipeView
            shopName={state.profile.name}
            members={state.members}
            chairs={state.chairs}
            isOwner={isOwner}
            whatsappSim={state.whatsappSim}
            onInvite={handleInvite}
            onAcceptInvite={handleAcceptInvite}
            onToggleSuspend={handleToggleSuspend}
            onRemoveMember={handleRemoveMember}
            onPreviewAs={handlePreviewAs}
          />
        )}

        {effectiveTab === 'client' && (
          <ClientView
            state={state}
            onTakeTicket={handleTakeTicket}
            onCancelTicket={handleCancelTicket}
            onJeSuisLa={handleJeSuisLa}
            onJeRetarde={handleJeRetarde}
            onClearFlags={handleClearVisitorFlags}
            onGoToFile={() => setTab('file')}
          />
        )}

        {effectiveTab === 'affiche' && <AfficheView profile={state.profile} />}
      </main>

      {/* Floating Smart-Glass mobile bottom dock */}
      <nav
        aria-label="Onglets mobiles"
        className="no-print glass-bottom-bar fixed bottom-3 left-3 right-3 z-40 rounded-2xl p-1.5 md:hidden"
      >
        <div
          className={`mx-auto grid h-13 items-center gap-1 ${
            navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-pressed={active}
                className={`flex h-full flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition-all ${
                  active
                    ? 'btn-indigo-gradient text-white'
                    : 'text-[var(--muted)] hover:bg-[var(--surface-inset)] hover:text-[var(--violet-deep)]'
                }`}
              >
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle floating toast feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print animate-enter fixed bottom-18 left-4 right-4 z-50 mx-auto max-w-md md:bottom-6 md:left-auto md:right-6"
        >
          <div
            className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-bold shadow-xl backdrop-blur-xl ${
              toast.tone === 'success'
                ? 'glass-dark text-white'
                : toast.tone === 'warning'
                  ? 'border border-[var(--amber)]/30 bg-[var(--amber-soft)]/90 text-[var(--amber)]'
                  : toast.tone === 'danger'
                    ? 'border border-[var(--red)]/30 bg-[var(--red-soft)]/90 text-[var(--red)]'
                    : 'glass-card-strong text-[var(--violet)]'
            }`}
          >
            <span className="leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Fermer la notification"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full opacity-75 transition-opacity hover:opacity-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
