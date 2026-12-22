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
  MessageLang,
  NotificationChannel,
  NoubtechPattern,
  PaymentMethod,
  Perms,
  PersonStatus,
  Reservation,
  RoleModel,
  ShopProfile,
  SmsPack,
  Tab,
  TicketProof,
  ToastNotice,
  View,
  WajedStage,
} from './types';
import {
  CLIENT_CHAIR_ID,
  ROLE_LABEL,
  STORAGE_KEY,
  advanceChairQueue,
  claimFlashOffer,
  confirmPendingTransaction,
  createFlashOfferFromCancellation,
  createPaymentTransaction,
  forcePriorityInQueue,
  getPreset,
  initials,
  loadSavedState,
  markFirstWaitingAbsent,
  pushJournal,
  respondToQuote,
  roleLabel,
  saveState,
  seedState,
  shopShortSlug,
  submitReview,
  switchMetierState,
  uid,
  updateTicketProof,
} from './utils/queueLogic';
import { LogoMark } from './components/BrandMark';
import { OnboardingView } from './components/OnboardingView';
import { FileView } from './components/FileView';
import { EquipeView } from './components/EquipeView';
import { ClientView } from './components/ClientView';
import { AfficheView } from './components/AfficheView';
import { TvDisplayView } from './components/TvDisplayView';
import { WajedClientView } from './components/WajedClientView';
import {
  PATTERN_META,
  advanceWajedStage,
  createWajedItem,
  isBoardPattern,
  remindWajedItem,
  respondToWajedQuote,
  seedWajedItems,
  updateWajedProof,
} from './utils/patternLogic';

function initialTvFromUrl(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('tv') === '1';
  } catch {
    return false;
  }
}

const TV_SYNC_CHANNEL = 'noubtech_tv_sync';

function initialViewFromUrl(): View {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || params.get('tv') === '1') return 'app';
  } catch {
    /* ignore */
  }
  return 'onboarding';
}

export default function App() {
  const [view, setView] = useState<View>(() => initialViewFromUrl());
  const [tab, setTab] = useState<Tab>('file');
  const [tvMode, setTvMode] = useState<boolean>(() => initialTvFromUrl());
  const [state, setState] = useState<DemoState>(() => loadSavedState() ?? seedState());
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const isRemoteSyncRef = useRef(false);
  const bcRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    saveState(state);
    if (isRemoteSyncRef.current) {
      isRemoteSyncRef.current = false;
      return;
    }
    try {
      bcRef.current?.postMessage({ type: 'state', payload: state });
    } catch {
      /* ignore BroadcastChannel errors */
    }
  }, [state]);

  // Real-time multi-tab synchronization so a dedicated TV tab (?tv=1) updates instantly
  useEffect(() => {
    const applyRemote = () => {
      const latest = loadSavedState();
      if (!latest) return;
      isRemoteSyncRef.current = true;
      setState(latest);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) applyRemote();
    };
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(TV_SYNC_CHANNEL);
        bcRef.current = channel;
        channel.onmessage = (event) => {
          if (event.data?.type === 'state' && event.data?.payload) {
            isRemoteSyncRef.current = true;
            setState(event.data.payload as DemoState);
          }
        };
      }
    } catch {
      /* ignore unavailable BroadcastChannel */
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      channel?.close();
      bcRef.current = null;
    };
  }, []);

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
    const metierChanged = prevPreset.name !== nextPreset.name;

    if (metierChanged) {
      const nextState = switchMetierState(state, nextPreset.name);
      const keepCustomName =
        nextProfile.name.trim() && nextProfile.name !== prevPreset.defaultShopName;
      const keepCustomQuartier =
        nextProfile.quartier.trim() && nextProfile.quartier !== prevPreset.defaultQuartier;
      setState({
        ...nextState,
        profile: {
          ...nextState.profile,
          ...nextProfile,
          name: keepCustomName ? nextProfile.name : nextPreset.defaultShopName,
          quartier: keepCustomQuartier ? nextProfile.quartier : nextPreset.defaultQuartier,
        },
      });
      return;
    }

    setState((prev) => ({
      ...prev,
      profile: nextProfile,
    }));
  };

  const handleSwitchMetier = (metierName: string) => {
    if (metierName === state.profile.metier) return;
    const preset = getPreset(metierName);
    setPreviewId(null);
    setState((prev) => switchMetierState(prev, metierName));
    notify(`Scénario chargé : ${preset.defaultShopName} (${preset.shortName}).`, 'info');
  };

  const nowTime = () =>
    new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  const handleSwitchPattern = (pattern: NoubtechPattern) => {
    if (pattern === state.pattern) return;
    const meta = PATTERN_META[pattern];
    setState((prev) => ({
      ...prev,
      pattern,
      visitorWajedId: null,
      wajedItems: isBoardPattern(pattern)
        ? seedWajedItems(pattern, prev.profile.metier)
        : prev.wajedItems,
    }));
    notify(`Mode ${meta.label} activé — « ${meta.tagline} ».`, 'info');
  };

  const handleCreateWajed = (payload: {
    name: string;
    detail?: string;
    phone?: string;
    quoteAmountDh?: number;
    photoUrl?: string;
    note?: string;
    visitor?: boolean;
  }) => {
    const actor = payload.visitor ? { ...me, name: payload.name } : me;
    const { next, notice } = createWajedItem(state, payload, actor, nowTime());
    setState(next);
    notify(notice, 'success');
  };

  const handleAdvanceWajed = (itemId: string, targetStage?: WajedStage) => {
    const { next, notice, tone } = advanceWajedStage(state, itemId, targetStage, me, nowTime());
    setState(next);
    notify(notice, tone);
  };

  const handleRemindWajed = (itemId: string) => {
    const { next, notice } = remindWajedItem(state, itemId, me, nowTime());
    setState(next);
    notify(notice, 'info');
  };

  const handleSaveWajedProof = (itemId: string, proof: TicketProof) => {
    const { next, notice } = updateWajedProof(state, itemId, proof, me, nowTime());
    setState(next);
    notify(notice, 'success');
  };

  const handleRespondWajedQuote = (itemId: string, accepted: boolean) => {
    const { next, notice, tone } = respondToWajedQuote(state, itemId, accepted, nowTime());
    setState(next);
    notify(notice, tone);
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
    const finishedVisitor = !state.visitorDone && next.visitorDone;
    setState(finishedVisitor ? { ...next, visitorReviewSubmitted: false } : next);
    notify(
      finishedVisitor
        ? `${message} Demande d’avis Google envoyée.`
        : message,
      tone,
    );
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

  const handleAddManual = (chairId: string, name: string, detail?: string) => {
    const chair = state.chairs.find((c) => c.id === chairId);
    const cleanDetail = detail?.trim() || undefined;
    setState({
      ...state,
      chairs: state.chairs.map((c) =>
        c.id === chairId
          ? {
              ...c,
              queue: [
                ...c.queue,
                {
                  id: uid(),
                  name,
                  detail: cleanDetail,
                  status: 'present' as PersonStatus,
                  source: 'manuel',
                },
              ],
            }
          : c,
      ),
      journal: pushJournal(
        state.journal,
        me,
        `a ajouté ${name}${cleanDetail ? ` (${cleanDetail})` : ''} manuellement (${chair?.label ?? 'file'})`,
        'client',
      ),
    });
    notify(`${name} ajouté à ${chair?.label ?? 'la file'}.`);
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
                  detail: res.detail,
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

  const handleRechargeSms = (pack: SmsPack, method: PaymentMethod = 'carte') => {
    const { next, message } = createPaymentTransaction(
      state,
      `Pack ${pack.label}`,
      pack.priceDh,
      method,
      me,
      pack.credits,
    );
    setState(next);
    notify(message, method === 'carte' ? 'success' : 'info');
  };

  const handleConfirmTx = (txId: string) => {
    const { next, message } = confirmPendingTransaction(state, txId, me);
    setState(next);
    notify(message, 'success');
  };

  const handleSaveProof = (chairId: string, personId: string, proof: TicketProof) => {
    const { next, message } = updateTicketProof(state, chairId, personId, proof, me);
    setState(next);
    notify(message, 'success');
  };

  const handleRespondQuote = (personId: string, accepted: boolean) => {
    const { next, message, tone } = respondToQuote(state, personId, accepted);
    setState(next);
    notify(message, tone);
  };

  const handleSetNotifChannel = (notifChannel: NotificationChannel) => {
    setState((prev) => ({ ...prev, notifChannel }));
    notify(
      notifChannel === 'whatsapp'
        ? 'Canal principal : WhatsApp interactif.'
        : 'Canal principal : SMS classique.',
      'info',
    );
  };

  const handleSetMessageLang = (messageLang: MessageLang) => {
    setState((prev) => ({ ...prev, messageLang }));
  };

  const handleClaimFlashOffer = (offerId: string, claimerName: string, claimerId: string | null) => {
    const { next, message } = claimFlashOffer(state, offerId, claimerName, claimerId);
    setState(next);
    notify(message, 'success');
  };

  const handleSubmitReview = (author: string, rating: number, comment: string) => {
    const { next, routedToGoogle, message } = submitReview(state, author, rating, comment);
    setState(next);
    notify(message, routedToGoogle ? 'success' : 'warning');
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
    detail?: string;
    depositAmountDh?: number;
    depositMethod?: PaymentMethod;
  }) => {
    const id = uid();
    const tel = payload.phone || undefined;
    const cleanDetail = payload.detail?.trim() || undefined;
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
                    detail: cleanDetail,
                    status: 'en_route' as PersonStatus,
                    visitor: true,
                    phone: tel,
                    source: 'vitrine',
                    clientConfirmed: false,
                  },
                ],
              }
            : c,
        ),
        visitorId: id,
        visitorMode: 'daba',
        visitorSlot: null,
        visitorName: payload.name,
        visitorDetail: cleanDetail ?? '',
        visitorRetarde: false,
        visitorConfirmed: false,
        visitorReviewSubmitted: false,
        smsSent: false,
        smsVisible: false,
        visitorDone: false,
        visitorAbsent: false,
        journal: pushJournal(
          state.journal,
          { name: payload.name, role: 'lecture' },
          `a pris un ticket${cleanDetail ? ` (${cleanDetail})` : ''} via QR`,
          'client',
        ),
      });
      notify(`${payload.name} a rejoint la file.`);
    } else {
      let depositRef: string | undefined;
      let nextState = state;
      if (payload.depositAmountDh && payload.depositMethod) {
        const payRes = createPaymentTransaction(
          state,
          `Acompte ${payload.name} (${payload.slot})`,
          payload.depositAmountDh,
          payload.depositMethod,
          { ...me, name: payload.name, role: 'lecture' },
        );
        nextState = payRes.next;
        depositRef = payRes.tx.reference;
      }
      setState({
        ...nextState,
        reservations: [
          ...nextState.reservations,
          {
            id,
            name: payload.name,
            slot: payload.slot,
            detail: cleanDetail,
            visitor: true,
            phone: tel,
            depositPaidDh: payload.depositAmountDh,
            depositMethod: payload.depositMethod,
            depositRef,
          },
        ],
        visitorId: id,
        visitorMode: 'menbe3d',
        visitorSlot: payload.slot,
        visitorName: payload.name,
        visitorDetail: cleanDetail ?? '',
        visitorRetarde: false,
        visitorConfirmed: false,
        visitorReviewSubmitted: false,
        smsSent: false,
        smsVisible: false,
        visitorDone: false,
        visitorAbsent: false,
        journal: pushJournal(
          nextState.journal,
          { name: payload.name, role: 'lecture' },
          `a réservé la tranche ${payload.slot}${cleanDetail ? ` (${cleanDetail})` : ''}${depositRef ? ` · acompte ${payload.depositAmountDh} DH` : ''}`,
          'client',
        ),
      });
      notify(
        depositRef
          ? `${payload.name} a réservé avec acompte (${depositRef}).`
          : `${payload.name} a réservé : ${payload.slot}.`,
      );
    }
  };

  const handleCancelTicket = () => {
    const existingRes = state.reservations.find((r) => r.id === state.visitorId);
    const canceledName = state.visitorName || existingRes?.name || 'Client';
    const canceledSlot = existingRes?.slot ?? 'Place immédiate';
    const canceledDetail = existingRes?.detail ?? (state.visitorDetail || undefined);

    const remainingChairs = state.chairs.map((c) => ({
      ...c,
      queue: c.queue.filter((p) => p.id !== state.visitorId),
    }));
    const { offer, journal } = createFlashOfferFromCancellation(
      { ...state, chairs: remainingChairs },
      CLIENT_CHAIR_ID,
      canceledName,
      canceledSlot,
      canceledDetail,
    );

    setState({
      ...state,
      chairs: remainingChairs,
      reservations: state.reservations.filter((r) => r.id !== state.visitorId),
      visitorId: null,
      visitorMode: null,
      visitorSlot: null,
      visitorRetarde: false,
      visitorConfirmed: false,
      smsVisible: false,
      flashOffer: offer,
      journal,
    });
    notify(
      offer?.targetName
        ? `${canceledName} a annulé · créneau proposé en flash à ${offer.targetName} !`
        : `${canceledName} a annulé · offre flash ouverte à la file.`,
      'info',
    );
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
                    detail: existingRes.detail ?? (state.visitorDetail || undefined),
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
          p.id === state.visitorId
            ? { ...p, status: 'present' as PersonStatus, retarde: false, clientConfirmed: true }
            : p,
        ),
      })),
      visitorRetarde: false,
      visitorConfirmed: true,
    });
    notify(`${state.visitorName} a confirmé sa venue.`);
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
      visitorConfirmed: false,
      visitorReviewSubmitted: false,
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
    <div className="min-h-screen bg-pattern pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10">
      {/* Floating Smart-Glass navigation dock (static on mobile to keep sticky chrome <15%, sticky on md+) */}
      <div className="no-print px-3 pt-2.5 sm:px-6 md:sticky md:top-0 md:z-40 md:pt-3">
        <header className="glass-header mx-auto max-w-6xl rounded-2xl">
          <div className="flex min-h-[54px] items-center justify-between gap-3 px-3 sm:h-15 sm:gap-4 sm:px-5">
            {/* Zone 1: Brand logo / wordmark */}
            <button
              type="button"
              onClick={() => setView('onboarding')}
              title="Revenir à l’onboarding"
              className="flex min-h-[44px] items-center gap-2 text-left transition-opacity hover:opacity-80 whitespace-nowrap shrink-0"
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
            onConfirmTx={handleConfirmTx}
            onSaveProof={handleSaveProof}
            onSetNotifChannel={handleSetNotifChannel}
            onSetMessageLang={handleSetMessageLang}
            onClaimFlashOffer={handleClaimFlashOffer}
            onResetDemo={handleResetDemo}
            onSwitchMetier={handleSwitchMetier}
            onSwitchPattern={handleSwitchPattern}
            onCreateWajed={handleCreateWajed}
            onAdvanceWajed={handleAdvanceWajed}
            onRemindWajed={handleRemindWajed}
            onSaveWajedProof={handleSaveWajedProof}
            onOpenTv={() => setTvMode(true)}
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

        {effectiveTab === 'client' &&
          (isBoardPattern(state.pattern) ? (
            <WajedClientView
              state={state}
              onCreateWajed={handleCreateWajed}
              onRespondQuote={handleRespondWajedQuote}
              onSubmitReview={handleSubmitReview}
              onGoToFile={() => setTab('file')}
            />
          ) : (
            <ClientView
              state={state}
              onTakeTicket={handleTakeTicket}
              onCancelTicket={handleCancelTicket}
              onJeSuisLa={handleJeSuisLa}
              onJeRetarde={handleJeRetarde}
              onRespondQuote={handleRespondQuote}
              onClaimFlashOffer={handleClaimFlashOffer}
              onSubmitReview={handleSubmitReview}
              onClearFlags={handleClearVisitorFlags}
              onGoToFile={() => setTab('file')}
            />
          ))}

        {effectiveTab === 'affiche' && <AfficheView profile={state.profile} />}
      </main>

      {/* Floating Smart-Glass mobile bottom dock */}
      <nav
        aria-label="Onglets mobiles"
        className="no-print glass-bottom-bar fixed bottom-2 left-2.5 right-2.5 z-40 rounded-2xl p-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] md:hidden"
      >
        <div
          className={`mx-auto grid h-12 items-center gap-1 ${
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
                className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition-all ${
                  active
                    ? 'btn-indigo-gradient text-white'
                    : 'text-[var(--muted)] hover:bg-[var(--surface-inset)] hover:text-[var(--violet-deep)]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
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
          className="no-print pointer-events-none animate-enter fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 right-3 z-50 mx-auto max-w-md md:bottom-6 md:left-auto md:right-6"
        >
          <div
            className={`pointer-events-auto flex items-center justify-between gap-2.5 rounded-2xl px-4 py-2.5 text-xs font-bold shadow-xl backdrop-blur-xl sm:py-3 sm:text-sm ${
              toast.tone === 'success'
                ? 'glass-dark text-white'
                : toast.tone === 'warning'
                  ? 'border border-[var(--amber)]/30 bg-[var(--amber-soft)]/95 text-[var(--amber)]'
                  : toast.tone === 'danger'
                    ? 'border border-[var(--red)]/30 bg-[var(--red-soft)]/95 text-[var(--red)]'
                    : 'glass-card-strong text-[var(--violet)]'
            }`}
          >
            <span className="leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Fermer la notification"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl opacity-75 transition-opacity hover:opacity-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {tvMode && (
        <TvDisplayView
          state={state}
          exitLabel={initialTvFromUrl() ? 'Tableau de bord' : 'Quitter'}
          onExit={() => setTvMode(false)}
        />
      )}
    </div>
  );
}
