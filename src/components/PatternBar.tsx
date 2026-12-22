import { Clock3, FileLock2, PackageCheck, ShoppingBag } from 'lucide-react';
import type { NoubtechPattern } from '../types';
import { PATTERN_LIST } from '../utils/patternLogic';

interface PatternBarProps {
  activePattern: NoubtechPattern;
  onSelectPattern: (pattern: NoubtechPattern) => void;
}

const PATTERN_ICON: Record<NoubtechPattern, typeof Clock3> = {
  nouba: Clock3,
  wajed: PackageCheck,
  commande: ShoppingBag,
  resultat: FileLock2,
};

export function PatternBar({ activePattern, onSelectPattern }: PatternBarProps) {
  return (
    <section
      aria-label="Choisir le pattern Noubtech"
      className="glass-card rounded-2xl p-2 sm:p-2.5"
    >
      <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-4 lg:gap-2">
        {PATTERN_LIST.map((p) => {
          const Icon = PATTERN_ICON[p.id];
          const active = activePattern === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectPattern(p.id)}
              className={`flex min-h-[68px] flex-col items-start justify-center gap-1.5 rounded-xl px-3 py-2.5 text-left transition-all sm:min-h-[60px] sm:flex-row sm:items-center sm:gap-3 ${
                active
                  ? 'btn-indigo-gradient text-white shadow-sm'
                  : 'bg-[var(--surface-inset)]/70 text-[var(--violet-deep)] hover:bg-[var(--lavender-soft)]/80'
              }`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 sm:rounded-xl ${
                  active
                    ? 'bg-white/20 text-white'
                    : p.confidential
                      ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                      : 'bg-white text-[var(--violet)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 w-full flex-1">
                <span className="font-display block text-[13px] font-bold leading-tight sm:truncate sm:text-sm">
                  {p.label}
                </span>
                <span
                  className={`mt-0.5 block text-[11px] font-semibold leading-snug sm:truncate ${
                    active ? 'text-white/85' : 'text-[var(--muted)]'
                  }`}
                >
                  {p.tagline}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
