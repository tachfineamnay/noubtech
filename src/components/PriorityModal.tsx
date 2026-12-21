import { useState, useEffect } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { PRIORITY_MOTIFS } from '../utils/queueLogic';

interface PriorityModalProps {
  personName: string;
  chairLabel: string;
  motifs?: string[];
  onConfirm: (motif: string) => void;
  onClose: () => void;
}

export function PriorityModal({
  personName,
  chairLabel,
  motifs = PRIORITY_MOTIFS,
  onConfirm,
  onClose,
}: PriorityModalProps) {
  const [selected, setSelected] = useState(motifs[0] ?? PRIORITY_MOTIFS[0]);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = () => {
    const finalMotif = selected === 'Autre' ? custom.trim() : selected;
    if (!finalMotif) {
      setError('Indique un motif obligatoire (visible dans le journal du propriétaire).');
      return;
    }
    onConfirm(finalMotif);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--violet-deep)]/45 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="priority-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="smart-glass-modal animate-enter w-full max-w-md rounded-3xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--amber)]/15 bg-[var(--amber-soft)] text-[var(--amber)]">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="priority-modal-title" className="font-display text-lg font-bold text-[var(--violet-deep)]">
                Passer {personName} en priorité
              </h2>
              <p className="text-xs font-semibold text-[var(--muted)]">
                {chairLabel} · Motif enregistré dans le journal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--lavender-soft)] hover:text-[var(--violet-deep)]"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-5 text-sm font-semibold text-[var(--ink)]">Pourquoi cette priorité ?</p>
        <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Motifs de priorité">
          {[...motifs, 'Autre'].map((motif) => {
            const active = selected === motif;
            return (
              <button
                key={motif}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelected(motif);
                  setError('');
                }}
                className={`min-h-[40px] rounded-xl px-3.5 text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'btn-indigo-gradient text-white'
                    : 'glass-sub-interactive text-[var(--ink)]'
                }`}
              >
                {motif}
              </button>
            );
          })}
        </div>

        {selected === 'Autre' && (
          <label className="mt-4 block">
            <span className="mb-1.5 block text-xs font-bold text-[var(--violet-deep)]">Précise le motif</span>
            <input
              autoFocus
              value={custom}
              onChange={(e) => {
                setCustom(e.target.value);
                setError('');
              }}
              placeholder="Ex: rendez-vous confirmé par téléphone"
              className="glass-input min-h-[48px] w-full rounded-xl px-3.5 text-sm font-semibold placeholder:text-[var(--muted)]"
            />
          </label>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-[var(--red)]/15 bg-[var(--red-soft)] px-3.5 py-2.5 text-xs font-bold text-[var(--red)]">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="glass-sub-interactive font-display min-h-[46px] rounded-xl px-4 text-sm font-semibold text-[var(--muted)] hover:text-[var(--ink)] whitespace-nowrap shrink-0"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={submit}
            className="btn-cta-gradient font-display min-h-[46px] rounded-xl px-5 text-sm font-semibold text-white transition-all whitespace-nowrap shrink-0"
          >
            Confirmer la priorité
          </button>
        </div>
      </div>
    </div>
  );
}
