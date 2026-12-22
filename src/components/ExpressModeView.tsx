import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Camera, Clock, Minimize2, UserX } from 'lucide-react';
import type { Chair, MetierPreset, Person } from '../types';

interface ExpressModeViewProps {
  shopName: string;
  preset: MetierPreset;
  chairs: Chair[];
  onSuivant: (chairId: string) => void;
  onAbsent: (chairId: string) => void;
  onOpenProof: (chairId: string, chairLabel: string, person: Person) => void;
  onExit: () => void;
}

export function ExpressModeView({
  shopName,
  preset,
  chairs,
  onSuivant,
  onAbsent,
  onOpenProof,
  onExit,
}: ExpressModeViewProps) {
  const [selectedId, setSelectedId] = useState(chairs[0]?.id ?? 'chaise1');
  const activeChair = chairs.find((c) => c.id === selectedId) ?? chairs[0];
  const current = activeChair?.queue.find((p) => p.status === 'en_cours') ?? null;
  const waiting = activeChair?.queue.filter((p) => p.status !== 'en_cours') ?? [];
  const nextUp = waiting[0] ?? null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#0c1026] text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Mode express 1 bouton"
    >
      {/* Minimal top bar */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-8 sm:py-4">
        <div className="min-w-0">
          <p className="text-xs font-bold text-[var(--azur)]">Mode express · 1 bouton</p>
          <p className="font-display truncate text-lg font-bold">{shopName}</p>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="font-display inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap"
        >
          <Minimize2 className="h-4 w-4" aria-hidden="true" /> Quitter
        </button>
      </div>

      {/* Chair switcher when multiple resources */}
      {chairs.length > 1 && (
        <div className="flex flex-wrap justify-center gap-2 px-4 pt-4">
          {chairs.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={activeChair?.id === c.id}
              onClick={() => setSelectedId(c.id)}
              className={`font-display min-h-[44px] rounded-xl px-4 text-xs font-bold transition-all whitespace-nowrap sm:text-sm ${
                activeChair?.id === c.id
                  ? 'btn-indigo-gradient text-white'
                  : 'bg-white/10 text-white/75 hover:bg-white/18'
              }`}
            >
              {c.label} · {c.barber}
            </button>
          ))}
        </div>
      )}

      {/* Center huge focal ticket */}
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-5 px-4 py-5 text-center sm:gap-6 sm:px-5 sm:py-6">
        <div className="w-full rounded-3xl border border-white/15 bg-white/8 p-6 backdrop-blur-md sm:p-10">
          <p className="text-xs font-bold tracking-wide text-white/65">
            {current ? `${preset.activeStatusLabel} · ${activeChair.label}` : 'Ressource libre'}
          </p>
          <p className="font-display mt-2.5 text-4xl font-bold leading-tight sm:mt-3 sm:text-5xl">
            {current ? current.name : 'Aucun ticket actif'}
          </p>
          {current && (
            <p className="mt-2 text-base font-semibold text-white/80">
              {current.detail ?? current.service ?? 'Ticket en cours'}
              {typeof current.since === 'number' ? ` · depuis ${current.since} min` : ''}
            </p>
          )}
          {current?.proof?.quoteAmountDh && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/12 px-4 py-1.5 text-sm font-bold text-[var(--azur)] tabular-nums">
              Devis {current.proof.quoteAmountDh} DH ·{' '}
              {current.proof.quoteStatus === 'accepte'
                ? 'Accepté'
                : current.proof.quoteStatus === 'refuse'
                  ? 'Refusé'
                  : 'En attente'}
            </p>
          )}

          <div className="mt-5 border-t border-dashed border-white/20 pt-4 text-sm font-semibold text-white/80 sm:mt-6 sm:pt-5">
            {nextUp ? (
              <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1">
                <Clock className="h-4 w-4 shrink-0 text-[var(--coral)]" aria-hidden="true" />
                <span>
                  Suivant : <strong className="text-white">{nextUp.name}</strong>
                  {nextUp.detail ? ` (${nextUp.detail})` : ''} · {waiting.length} en attente
                </span>
              </p>
            ) : (
              <span>Aucun autre ticket en attente</span>
            )}
          </div>
        </div>

        {/* Giant 1-tap action button */}
        <button
          type="button"
          onClick={() => onSuivant(activeChair.id)}
          className="btn-cta-gradient font-display flex min-h-[76px] w-full items-center justify-center gap-3 rounded-3xl px-6 text-xl font-bold text-white shadow-2xl transition-transform active:scale-[0.98] sm:min-h-[84px] sm:px-8 sm:text-3xl"
        >
          {preset.primaryActionLabel}
          <ArrowRight className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
        </button>

        {/* Quick secondary row */}
        <div className="grid w-full grid-cols-2 gap-2.5 sm:gap-3">
          <button
            type="button"
            disabled={!current && !nextUp}
            onClick={() => {
              const target = current ?? nextUp;
              if (target) onOpenProof(activeChair.id, activeChair.label, target);
            }}
            className="font-display inline-flex min-h-[54px] items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-40 whitespace-nowrap sm:gap-2 sm:px-4 sm:text-sm"
          >
            <Camera className="h-4 w-4 shrink-0 text-[var(--azur)] sm:h-5 sm:w-5" aria-hidden="true" />
            Photo / Devis
          </button>
          <button
            type="button"
            disabled={!nextUp}
            onClick={() => onAbsent(activeChair.id)}
            className="font-display inline-flex min-h-[54px] items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-[#fb7185]/18 px-3 text-xs font-semibold text-[#fda4af] transition-colors hover:bg-[#fb7185]/30 disabled:opacity-40 whitespace-nowrap sm:gap-2 sm:px-4 sm:text-sm"
          >
            <UserX className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" aria-hidden="true" />
            {preset.absentActionLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
