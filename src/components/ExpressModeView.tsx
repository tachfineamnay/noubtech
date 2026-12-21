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
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-8">
        <div className="min-w-0">
          <p className="text-xs font-bold text-[var(--azur)]">Mode express · 1 bouton</p>
          <p className="font-display truncate text-lg font-bold">{shopName}</p>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="font-display inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap"
        >
          <Minimize2 className="h-4 w-4" aria-hidden="true" /> Quitter
        </button>
      </div>

      {/* Chair switcher when multiple resources */}
      {chairs.length > 1 && (
        <div className="flex justify-center gap-2 px-5 pt-4">
          {chairs.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={activeChair?.id === c.id}
              onClick={() => setSelectedId(c.id)}
              className={`font-display min-h-[42px] rounded-xl px-4 text-sm font-bold transition-all whitespace-nowrap ${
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
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-6 px-5 py-6 text-center">
        <div className="w-full rounded-3xl border border-white/15 bg-white/8 p-7 backdrop-blur-md sm:p-10">
          <p className="text-xs font-bold tracking-wide text-white/65">
            {current ? `${preset.activeStatusLabel} · ${activeChair.label}` : 'Ressource libre'}
          </p>
          <p className="font-display mt-3 text-4xl font-bold leading-tight sm:text-5xl">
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

          <div className="mt-6 border-t border-dashed border-white/20 pt-5 text-sm font-semibold text-white/75">
            {nextUp ? (
              <span className="inline-flex items-center gap-2">
                <Clock className="h-4 w-4 text-[var(--coral)]" aria-hidden="true" />
                Suivant : <strong className="text-white">{nextUp.name}</strong>
                {nextUp.detail ? ` (${nextUp.detail})` : ''} · {waiting.length} en attente
              </span>
            ) : (
              <span>Aucun autre ticket en attente</span>
            )}
          </div>
        </div>

        {/* Giant 1-tap action button */}
        <button
          type="button"
          onClick={() => onSuivant(activeChair.id)}
          className="btn-cta-gradient font-display flex min-h-[84px] w-full items-center justify-center gap-3 rounded-3xl px-8 text-2xl font-bold text-white shadow-2xl transition-transform active:scale-[0.98] sm:text-3xl"
        >
          {preset.primaryActionLabel}
          <ArrowRight className="h-7 w-7" aria-hidden="true" />
        </button>

        {/* Quick secondary row */}
        <div className="grid w-full grid-cols-2 gap-3">
          <button
            type="button"
            disabled={!current && !nextUp}
            onClick={() => {
              const target = current ?? nextUp;
              if (target) onOpenProof(activeChair.id, activeChair.label, target);
            }}
            className="font-display inline-flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-40"
          >
            <Camera className="h-5 w-5 text-[var(--azur)]" aria-hidden="true" />
            Photo rapide / Devis
          </button>
          <button
            type="button"
            disabled={!nextUp}
            onClick={() => onAbsent(activeChair.id)}
            className="font-display inline-flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#fb7185]/18 px-4 text-sm font-semibold text-[#fda4af] transition-colors hover:bg-[#fb7185]/30 disabled:opacity-40"
          >
            <UserX className="h-5 w-5" aria-hidden="true" />
            {preset.absentActionLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
