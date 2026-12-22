import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellOff,
  Check,
  Clock,
  FileLock2,
  Link2,
  Maximize2,
  Minimize2,
  PauseCircle,
  Speech,
  Tv,
  VolumeX,
  X,
} from 'lucide-react';
import type { DemoState } from '../types';
import {
  PATTERN_META,
  buildWajedTvSnapshot,
  getPublicWajedLabel,
  isBoardPattern,
} from '../utils/patternLogic';
import {
  QR_URL,
  buildTvDisplaySnapshot,
  computeTvPairingCode,
  formatTvAnnouncement,
  getPreset,
  shopShortSlug,
} from '../utils/queueLogic';
import { ShopMonogram } from './BrandMark';

interface TvDisplayViewProps {
  state: DemoState;
  exitLabel?: string;
  onExit: () => void;
}

/** Play a soft two-tone Web Audio waiting-room chime ("ding-dong") with zero external assets. */
function playSoftChime(ctxRef: React.MutableRefObject<AudioContext | null>) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!ctxRef.current) ctxRef.current = new AudioCtx();
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 659.25, start: 0, dur: 0.42 }, // E5
      { freq: 523.25, start: 0.22, dur: 0.65 }, // C5
    ];

    notes.forEach(({ freq, start, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.16, now + start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.04);
    });
  } catch {
    /* ignore audio errors in locked/headless browsers */
  }
}

function speakAnnouncement(text: string) {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'fr-FR';
    utterance.rate = 0.96;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  } catch {
    /* ignore speech synthesis errors */
  }
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function TvDisplayView({ state, exitLabel = 'Quitter', onExit }: TvDisplayViewProps) {
  const preset = getPreset(state.profile.metier);
  const patternMeta = PATTERN_META[state.pattern];
  const boardMode = isBoardPattern(state.pattern);
  const slug = shopShortSlug(state.profile.name);
  const pairingCode = useMemo(() => computeTvPairingCode(state.profile.name), [state.profile.name]);
  const avgMin = state.profile.duree || preset.duree;

  const noubaSnap = useMemo(
    () => buildTvDisplaySnapshot(state.chairs, avgMin, 5),
    [state.chairs, avgMin],
  );
  const wajedSnap = useMemo(() => buildWajedTvSnapshot(state.wajedItems), [state.wajedItems]);

  const [now, setNow] = useState(() => new Date());
  const [soundOn, setSoundOn] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [flashedKeys, setFlashedKeys] = useState<string[]>([]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const prevIdsRef = useRef<Set<string> | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const handleFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFs);
    return () => document.removeEventListener('fullscreenchange', handleFs);
  }, []);

  // Unified flash + chime + optional voice detection for both Nouba and Wajed/Commande/Résultat
  const activeKeySet = useMemo(() => {
    if (boardMode) {
      return new Set(wajedSnap.readyItems.map((i) => `w:${i.id}`));
    }
    return new Set(noubaSnap.activeCalls.map((c) => `n:${c.chairId}:${c.person.id}`));
  }, [boardMode, noubaSnap.activeCalls, wajedSnap.readyItems]);

  const activeSignature = boardMode
    ? `board:${state.pattern}:${wajedSnap.readySignature}`
    : `nouba:${noubaSnap.callSignature}`;

  useEffect(() => {
    if (prevIdsRef.current === null) {
      prevIdsRef.current = activeKeySet;
      return;
    }

    const newlyAdded = Array.from(activeKeySet).filter((k) => !prevIdsRef.current?.has(k));
    prevIdsRef.current = activeKeySet;

    if (newlyAdded.length > 0) {
      setFlashedKeys(newlyAdded);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => setFlashedKeys([]), 2800);

      if (soundOn) playSoftChime(audioCtxRef);
      if (voiceOn) {
        if (boardMode) {
          const freshItems = wajedSnap.readyItems.filter((i) => newlyAdded.includes(`w:${i.id}`));
          const spoken = freshItems
            .map((i) =>
              state.pattern === 'resultat'
                ? `Dossier ${i.code}, disponible à l’accueil`
                : `${i.code}, ${i.name}, prêt à récupérer`,
            )
            .join('. ');
          if (spoken) speakAnnouncement(spoken);
        } else {
          const freshCalls = noubaSnap.activeCalls.filter((c) =>
            newlyAdded.includes(`n:${c.chairId}:${c.person.id}`),
          );
          const spoken = freshCalls
            .map((c) =>
              formatTvAnnouncement(c, state.messageLang === 'darija' ? 'darija' : 'francais'),
            )
            .join('. ');
          if (spoken) speakAnnouncement(spoken);
        }
      }
    }
  }, [
    activeSignature,
    activeKeySet,
    boardMode,
    soundOn,
    voiceOn,
    state.pattern,
    state.messageLang,
    noubaSnap.activeCalls,
    wajedSnap.readyItems,
  ]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    if (next) playSoftChime(audioCtxRef);
  };

  const handleToggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    if (next) {
      if (boardMode && wajedSnap.readyItems[0]) {
        const i = wajedSnap.readyItems[0];
        speakAnnouncement(
          state.pattern === 'resultat'
            ? `Dossier ${i.code}, disponible à l’accueil`
            : `${i.code}, ${i.name}, prêt à récupérer`,
        );
      } else if (!boardMode && noubaSnap.activeCalls[0]) {
        speakAnnouncement(
          formatTvAnnouncement(
            noubaSnap.activeCalls[0],
            state.messageLang === 'darija' ? 'darija' : 'francais',
          ),
        );
      }
    }
  };

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      /* ignore fullscreen restrictions */
    }
  };

  const handleCopyTvLink = async () => {
    const tvUrl = `${window.location.origin}/?tv=1`;
    try {
      await navigator.clipboard.writeText(tvUrl);
    } catch {
      /* ignore clipboard error */
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  };

  const callGridClass =
    noubaSnap.activeCalls.length <= 1
      ? 'grid-cols-1'
      : noubaSnap.activeCalls.length === 2
        ? 'grid-cols-1 xl:grid-cols-2'
        : 'grid-cols-1 md:grid-cols-2';

  const readyGridClass =
    wajedSnap.readyItems.length <= 1
      ? 'grid-cols-1'
      : 'grid-cols-1 sm:grid-cols-2';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-x-hidden overflow-y-auto bg-[#070b1e] text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Écran TV salle d’attente"
      style={{
        backgroundImage:
          'radial-gradient(60% 48% at 15% 18%, rgba(79, 70, 229, 0.28) 0%, transparent 65%), radial-gradient(50% 45% at 88% 82%, rgba(251, 113, 133, 0.16) 0%, transparent 65%)',
      }}
    >
      {/* Top Waiting-Room Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 px-4 py-3 sm:px-8 sm:py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <ShopMonogram name={state.profile.name} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Tv className="h-3.5 w-3.5 shrink-0 text-[var(--azur)]" aria-hidden="true" />
              <span className="truncate text-xs font-bold tracking-wide text-[var(--azur)]">
                Écran TV · {patternMeta.label} · {preset.shortName}
              </span>
            </div>
            <h1 className="font-display truncate text-lg font-bold leading-tight sm:text-2xl">
              {state.profile.name}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div
            className="tabular-nums font-display inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/6 px-2.5 text-sm font-bold text-white sm:mr-1 sm:min-h-[40px] sm:gap-2 sm:px-3.5 sm:text-lg"
            aria-label="Heure actuelle"
          >
            <Clock className="h-3.5 w-3.5 text-[var(--azur)] sm:h-4 sm:w-4" aria-hidden="true" />
            {formatClock(now)}
          </div>

          <button
            type="button"
            onClick={handleToggleSound}
            aria-pressed={soundOn}
            aria-label={soundOn ? 'Couper le carillon' : 'Activer le carillon'}
            title={soundOn ? 'Couper le carillon' : 'Activer le carillon'}
            className={`font-display inline-flex min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-all whitespace-nowrap sm:min-h-[40px] ${
              soundOn
                ? 'border-[var(--azur)]/50 bg-[var(--azur)]/20 text-[var(--azur)]'
                : 'border-white/15 bg-white/8 text-white/80 hover:bg-white/15'
            }`}
          >
            {soundOn ? <Bell className="h-4 w-4" aria-hidden="true" /> : <BellOff className="h-4 w-4" aria-hidden="true" />}
            <span className="hidden sm:inline">{soundOn ? 'Carillon ON' : 'Son'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleVoice}
            aria-pressed={voiceOn}
            aria-label={voiceOn ? 'Couper l’annonce vocale' : 'Activer l’annonce vocale'}
            title={voiceOn ? 'Couper l’annonce vocale' : 'Activer l’annonce vocale'}
            className={`font-display inline-flex min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-all whitespace-nowrap sm:min-h-[40px] ${
              voiceOn
                ? 'border-[var(--coral)]/50 bg-[var(--coral)]/20 text-[#fda4af]'
                : 'border-white/15 bg-white/8 text-white/80 hover:bg-white/15'
            }`}
          >
            {voiceOn ? <Speech className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
            <span className="hidden sm:inline">{voiceOn ? 'Voix ON' : 'Voix'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyTvLink}
            aria-label="Copier le lien TV"
            className="font-display inline-flex min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 text-xs font-semibold text-white/90 transition-colors hover:bg-white/15 whitespace-nowrap sm:min-h-[40px]"
          >
            {copiedLink ? (
              <>
                <Check className="h-4 w-4 text-[#6ee7b7]" aria-hidden="true" />
                <span className="hidden sm:inline">Lien TV copié</span>
              </>
            ) : (
              <>
                <Link2 className="h-4 w-4 text-[var(--azur)]" aria-hidden="true" />
                <span className="hidden sm:inline">Lien TV</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? 'Quitter le plein écran' : 'Passer en plein écran'}
            className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-white/15 bg-white/8 text-white/90 transition-colors hover:bg-white/15 sm:h-[40px] sm:w-[40px]"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={onExit}
            className="font-display inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/12 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/22 whitespace-nowrap sm:min-h-[40px]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            {exitLabel}
          </button>
        </div>
      </header>

      {/* Pause banner */}
      {state.paused && (
        <div
          role="status"
          className="mx-4 mt-4 flex items-center justify-center gap-2.5 rounded-2xl border border-[#fbbf24]/40 bg-[#fbbf24]/15 px-5 py-3 text-sm font-bold text-[#fde68a] sm:mx-8 sm:text-base"
        >
          <PauseCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          Activité momentanément en pause — reprise très bientôt
        </div>
      )}

      {/* Main 16:9 Split Grid — Adapts cleanly between Nouba and Wajed / Commande / Résultat */}
      {boardMode ? (
        <main className="grid w-full min-w-0 flex-1 gap-5 px-4 py-4 sm:px-8 lg:grid-cols-[1.55fr_0.95fr] lg:items-stretch lg:py-5">
          {/* LEFT — "Prêts à récupérer" giant pickup codes */}
          <section className="flex min-w-0 flex-col" aria-label={patternMeta.tvReadyTitle}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#6ee7b7] sm:text-sm">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#6ee7b7] shadow-[0_0_12px_#6ee7b7]" />
                {patternMeta.tvReadyTitle}
              </h2>
              {patternMeta.confidential && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#fbbf24]/15 px-2.5 py-1 text-[11px] font-bold text-[#fde68a]">
                  <FileLock2 className="h-3.5 w-3.5" aria-hidden="true" /> Codes confidentiels
                </span>
              )}
            </div>

            {wajedSnap.readyItems.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-[2rem] border border-dashed border-white/20 bg-white/5 px-6 py-12 text-center">
                <Tv className="h-12 w-12 text-white/30" aria-hidden="true" />
                <p className="font-display mt-4 text-2xl font-bold text-white/85 sm:text-3xl">
                  Aucun retrait prêt pour le moment
                </p>
                <p className="mt-2 max-w-md text-sm font-semibold text-white/55 sm:text-base">
                  Les codes prêts s’affichent ici automatiquement avec alerte visuelle et carillon.
                </p>
              </div>
            ) : (
              <div className={`grid min-w-0 flex-1 gap-4 sm:gap-5 ${readyGridClass}`}>
                {wajedSnap.readyItems.map((item) => {
                  const isFlashed = flashedKeys.includes(`w:${item.id}`);
                  const label = getPublicWajedLabel(item, state.pattern);
                  return (
                    <article
                      key={item.id}
                      className={`flex min-w-0 flex-col justify-between rounded-[1.75rem] border p-6 backdrop-blur-md transition-all duration-500 sm:rounded-[2rem] sm:p-8 ${
                        isFlashed
                          ? 'border-[var(--coral)] bg-gradient-to-br from-[#fb7185]/35 via-[#064e3b]/60 to-[#0f172a] shadow-[0_0_52px_rgba(251,113,133,0.45)] ring-4 ring-[var(--coral)]/65'
                          : 'border-[#6ee7b7]/35 bg-gradient-to-br from-[#10b981]/20 via-white/10 to-white/[0.03] shadow-2xl'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#10b981] px-3 py-1 text-xs font-bold text-[#052e16] sm:text-sm">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {patternMeta.stageLabels.pret}
                        </span>
                        {item.readyAt && (
                          <span className="tabular-nums text-xs font-semibold text-white/70 sm:text-sm">
                            {item.readyAt}
                          </span>
                        )}
                      </div>

                      <div className="my-5 sm:my-7">
                        <p className="font-display tabular-nums text-5xl font-bold leading-none tracking-tight text-white sm:text-6xl xl:text-7xl">
                          {item.code}
                        </p>
                        {!label.isConfidential && (
                          <p className="font-display mt-3 truncate text-2xl font-bold text-[#a7f3d0] sm:text-3xl">
                            {label.primary}
                          </p>
                        )}
                        <p className="mt-1.5 truncate text-sm font-semibold text-white/75 sm:text-lg">
                          {label.secondary}
                        </p>
                      </div>

                      <div className="flex items-center justify-between border-t border-white/12 pt-4">
                        <span
                          className={`inline-flex items-center gap-2 text-xs font-bold sm:text-sm ${
                            isFlashed ? 'text-[#fecdd3]' : 'text-[#6ee7b7]'
                          }`}
                        >
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                              isFlashed ? 'bg-[#fb7185] animate-ping' : 'bg-[#6ee7b7]'
                            }`}
                          />
                          {isFlashed ? 'Nouveau prêt — merci de vous présenter' : 'Disponible au comptoir'}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* RIGHT — "En préparation" / "En cours" codes */}
          <section
            className="flex min-w-0 flex-col rounded-[1.75rem] border border-white/12 bg-white/[0.06] p-5 backdrop-blur-md sm:rounded-[2rem] sm:p-6"
            aria-label={patternMeta.tvPreparingTitle}
          >
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-white/10 pb-4">
              <h2 className="font-display text-lg font-bold text-white sm:text-xl">
                {patternMeta.tvPreparingTitle}
              </h2>
              <span className="tabular-nums rounded-xl bg-[var(--violet)]/35 px-3 py-1 text-xs font-bold text-[#c7d2fe] sm:text-sm">
                {wajedSnap.preparingItems.length} en cours
              </span>
            </div>

            {wajedSnap.preparingItems.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <p className="font-display text-xl font-bold text-white/75">Tout est prêt</p>
                <p className="mt-1.5 text-sm font-semibold text-white/50">
                  Aucun dossier en préparation.
                </p>
              </div>
            ) : (
              <ul className="flex flex-1 flex-col gap-3">
                {wajedSnap.preparingItems.slice(0, 5).map((item) => {
                  const label = getPublicWajedLabel(item, state.pattern);
                  return (
                    <li
                      key={item.id}
                      className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3.5"
                    >
                      <span className="font-display tabular-nums inline-flex shrink-0 items-center justify-center rounded-xl bg-white/12 px-3 py-2 text-base font-bold text-white sm:text-lg">
                        {item.code}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-lg font-bold text-white sm:text-xl">
                          {label.isConfidential ? 'Dossier confidentiel' : label.primary}
                        </p>
                        <p className="truncate text-xs font-semibold text-white/60 sm:text-sm">
                          {patternMeta.stageLabels[item.stage]}
                        </p>
                      </div>
                      <span className="shrink-0 tabular-nums text-xs font-bold text-[var(--azur)] sm:text-sm">
                        {item.etaLabel ?? 'En cours'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </main>
      ) : (
        <main className="grid w-full min-w-0 flex-1 gap-5 px-4 py-4 sm:px-8 lg:grid-cols-[1.55fr_0.95fr] lg:items-stretch lg:py-5">
          {/* LEFT — Giant "C'est le tour de" Called Panel */}
          <section className="flex min-w-0 flex-col" aria-label="Clients appelés maintenant">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[var(--azur)] sm:text-sm">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--coral)] shadow-[0_0_12px_#fb7185]" />
                C’est le tour de
              </h2>
              <span className="shrink-0 text-xs font-bold text-white/60 sm:text-sm">
                {preset.activeStatusLabel}
              </span>
            </div>

            {noubaSnap.activeCalls.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-[2rem] border border-dashed border-white/20 bg-white/5 px-6 py-12 text-center">
                <Tv className="h-12 w-12 text-white/30" aria-hidden="true" />
                <p className="font-display mt-4 text-2xl font-bold text-white/85 sm:text-3xl">
                  En attente du prochain appel
                </p>
                <p className="mt-2 max-w-md text-sm font-semibold text-white/55 sm:text-base">
                  Scannez le QR code en bas de l’écran pour prendre votre place depuis votre téléphone.
                </p>
              </div>
            ) : (
              <div className={`grid min-w-0 flex-1 gap-4 sm:gap-5 ${callGridClass}`}>
                {noubaSnap.activeCalls.map((call) => {
                  const isFlashed = flashedKeys.includes(`n:${call.chairId}:${call.person.id}`);
                  return (
                    <article
                      key={`${call.chairId}-${call.person.id}`}
                      className={`flex min-w-0 flex-col justify-between rounded-[1.75rem] border p-5 backdrop-blur-md transition-all duration-500 sm:rounded-[2rem] sm:p-7 ${
                        isFlashed
                          ? 'border-[var(--coral)] bg-gradient-to-br from-[#fb7185]/30 via-[#312e81]/60 to-[#0f172a] shadow-[0_0_48px_rgba(251,113,133,0.42)] ring-4 ring-[var(--coral)]/60'
                          : 'border-white/15 bg-gradient-to-br from-white/12 via-white/6 to-white/[0.03] shadow-2xl'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="font-display inline-flex shrink-0 items-center rounded-2xl bg-[var(--coral-dark)] px-4 py-2 text-2xl font-bold text-white shadow-lg tabular-nums sm:px-5 sm:text-3xl">
                          #{call.ticketNumber}
                        </span>
                        <span className="min-w-0 rounded-xl border border-white/15 bg-white/10 px-3.5 py-1.5 text-right font-display text-sm font-bold text-[var(--azur)] sm:px-4 sm:text-lg">
                          <span className="block truncate">{call.chairLabel}</span>
                          {call.barber ? (
                            <span className="block truncate text-xs font-semibold text-white/65">{call.barber}</span>
                          ) : null}
                        </span>
                      </div>

                      <div className="my-5 sm:my-7">
                        <p className="font-display break-words text-4xl font-bold leading-[1.05] tracking-tight text-white sm:text-6xl xl:text-7xl">
                          {call.person.name}
                        </p>
                        {(call.person.detail || call.person.service) && (
                          <p className="mt-2.5 text-base font-semibold text-white/80 sm:text-xl">
                            {call.person.detail ?? call.person.service}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-4">
                        <span
                          className={`inline-flex items-center gap-2 text-sm font-bold sm:text-base ${
                            isFlashed ? 'text-[#fecdd3]' : 'text-[#6ee7b7]'
                          }`}
                        >
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                              isFlashed ? 'bg-[#fb7185] animate-ping' : 'bg-[#6ee7b7]'
                            }`}
                          />
                          {isFlashed ? 'Nouvel appel — merci de vous présenter' : 'Prise en charge en cours'}
                        </span>
                        {typeof call.person.since === 'number' && (
                          <span className="shrink-0 tabular-nums text-xs font-semibold text-white/60 sm:text-sm">
                            depuis {call.person.since} min
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* RIGHT — "À suivre" Upcoming Queue */}
          <section
            className="flex min-w-0 flex-col rounded-[1.75rem] border border-white/12 bg-white/[0.06] p-5 backdrop-blur-md sm:rounded-[2rem] sm:p-6"
            aria-label="Prochains clients en attente"
          >
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-white/10 pb-4">
              <h2 className="font-display text-lg font-bold text-white sm:text-xl">
                À suivre
              </h2>
              <span className="tabular-nums rounded-xl bg-[var(--violet)]/35 px-3 py-1 text-xs font-bold text-[#c7d2fe] sm:text-sm">
                {noubaSnap.totalWaiting} en attente
              </span>
            </div>

            {noubaSnap.upcoming.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <p className="font-display text-xl font-bold text-white/75">File libre</p>
                <p className="mt-1.5 text-sm font-semibold text-white/50">
                  Aucune autre attente pour le moment.
                </p>
              </div>
            ) : (
              <ol className="flex flex-1 flex-col gap-3">
                {noubaSnap.upcoming.map((item, idx) => (
                  <li
                    key={`${item.chairId}-${item.person.id}`}
                    className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-4 transition-colors"
                  >
                    <span className="font-display tabular-nums flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/12 text-lg font-bold text-white">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-xl font-bold text-white sm:text-2xl">
                        {item.person.name}
                      </p>
                      <p className="truncate text-xs font-semibold text-white/65 sm:text-sm">
                        {item.chairLabel}
                        {item.person.detail ? ` · ${item.person.detail}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="tabular-nums font-display text-sm font-bold text-[var(--azur)] sm:text-base">
                        ~{item.estimateLabel}
                      </p>
                      <p
                        className={`text-[11px] font-bold ${
                          item.person.status === 'present' ? 'text-[#6ee7b7]' : 'text-white/55'
                        }`}
                      >
                        {item.person.status === 'present' ? 'Présent' : 'En route'}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </main>
      )}

      {/* Bottom Ticker + Scannable QR Strip */}
      <footer className="border-t border-white/10 bg-[#050816]/85 px-4 py-3 backdrop-blur-md sm:px-8 sm:py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="shrink-0 rounded-xl bg-white p-1.5 shadow-md">
              <img
                src={QR_URL}
                alt={`QR code ${state.profile.name}`}
                className="h-12 w-12 rounded-lg object-contain sm:h-14 sm:w-14"
              />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-white sm:text-lg">
                Suivez votre {boardMode ? 'retrait' : 'tour'} sur votre téléphone
              </p>
              <p className="text-xs font-semibold text-white/65 sm:text-sm">
                Scannez le code · <span className="text-[var(--azur)]">noubtech.ma/{slug}</span> · Sans application
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-white/60 sm:text-sm">
            <span className="hidden max-w-sm truncate lg:inline">{patternMeta.tagline}</span>
            <span
              className="tabular-nums rounded-lg border border-white/12 bg-white/8 px-3 py-1.5 font-display text-xs font-bold text-white/85"
              title="Code d’appairage TV (pour future synchro cloud multi-appareils)"
            >
              Code TV · {pairingCode}
            </span>
          </div>
        </div>
      </footer>
    </div>,
    document.body,
  );
}
