import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, ImagePlus, Sparkles, X } from 'lucide-react';
import type { Person, ProofStage, QuoteStatus, TicketProof } from '../types';
import { getSampleProofPhoto } from '../utils/sampleMedia';

interface ProofModalProps {
  person: Person;
  chairLabel: string;
  metierName: string;
  codeBadge?: string;
  onSave: (proof: TicketProof) => void;
  onClose: () => void;
}

const STAGES: { id: ProofStage; label: string }[] = [
  { id: 'depose', label: 'Déposé' },
  { id: 'diagnostic', label: 'Diagnostic' },
  { id: 'pret', label: 'Prêt' },
];

export function ProofModal({
  person,
  chairLabel,
  metierName,
  codeBadge,
  onSave,
  onClose,
}: ProofModalProps) {
  const sample = getSampleProofPhoto(metierName);
  const existing = person.proof;
  const [photoUrl, setPhotoUrl] = useState(existing?.photoUrl ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [quoteText, setQuoteText] = useState(
    existing?.quoteAmountDh ? String(existing.quoteAmountDh) : '',
  );
  const [stage, setStage] = useState<ProofStage>(existing?.stage ?? 'depose');
  const [quoteStatus, setQuoteStatus] = useState<QuoteStatus>(existing?.quoteStatus ?? 'aucun');
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Sélectionne une image (JPG, PNG ou WebP).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Image trop lourde (max 2 Mo en démo locale).');
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const applySample = () => {
    setError('');
    setPhotoUrl(sample.url);
    if (!note.trim()) setNote(sample.defaultNote);
    if (!quoteText.trim()) setQuoteText(String(sample.defaultQuoteDh));
  };

  const handleSubmit = () => {
    const cleanAmount = quoteText.trim() ? Number(quoteText.replace(',', '.')) : 0;
    if (quoteText.trim() && (Number.isNaN(cleanAmount) || cleanAmount <= 0)) {
      setError('Indique un montant de devis valide en DH.');
      return;
    }
    const nextQuoteStatus: QuoteStatus =
      cleanAmount > 0
        ? quoteStatus === 'accepte' || quoteStatus === 'refuse'
          ? quoteStatus
          : 'en_attente'
        : 'aucun';
    onSave({
      photoUrl: photoUrl || undefined,
      note: note.trim() || undefined,
      quoteAmountDh: cleanAmount > 0 ? Math.round(cleanAmount) : undefined,
      quoteStatus: nextQuoteStatus,
      stage,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[var(--violet-deep)]/45 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-card-strong animate-enter max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:max-h-[90vh] sm:rounded-3xl sm:p-6">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--line-strong)] sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--violet)]">
              {codeBadge && (
                <span className="tabular-nums rounded-md bg-[var(--violet-deep)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {codeBadge}
                </span>
              )}
              <span>Reçu photo & devis · {chairLabel}</span>
            </p>
            <h2 id="proof-modal-title" className="font-display mt-0.5 text-xl font-bold text-[var(--violet-deep)]">
              Dossier de {person.name}
            </h2>
            {person.detail && (
              <p className="text-xs font-semibold text-[var(--muted)]">{person.detail}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-inset)] text-[var(--muted)] transition-colors hover:bg-[var(--lavender-soft)] hover:text-[var(--violet-deep)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Stage selector */}
        <div className="mt-5">
          <p className="mb-2 text-xs font-bold text-[var(--violet-deep)]">Étape de prise en charge</p>
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[var(--surface-inset)] p-1">
            {STAGES.map((st) => (
              <button
                key={st.id}
                type="button"
                aria-pressed={stage === st.id}
                onClick={() => setStage(st.id)}
                className={`font-display min-h-[44px] rounded-xl text-xs font-bold transition-all sm:min-h-[38px] ${
                  stage === st.id
                    ? 'btn-indigo-gradient text-white'
                    : 'text-[var(--muted)] hover:bg-white hover:text-[var(--violet-deep)]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {/* Photo upload + 1-click sample */}
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--violet-deep)]">Photo d’état à l’entrée</span>
            <button
              type="button"
              onClick={applySample}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--lavender-soft)] px-3 text-xs font-bold text-[var(--violet)] transition-colors hover:bg-[var(--lavender)] whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> Photo exemple 1 clic
            </button>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
          />

          {photoUrl ? (
            <div className="relative overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-inset)]">
              <img
                src={photoUrl}
                alt="Preuve d’état à l’entrée"
                className="h-44 w-full object-cover"
              />
              <div className="flex items-center justify-between gap-2 bg-white/95 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-[var(--success)]">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Photo jointe au ticket
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="font-bold text-[var(--violet)] hover:underline"
                  >
                    Remplacer
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    className="font-bold text-[var(--red)] hover:underline"
                  >
                    Retirer
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex min-h-[120px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--line-strong)] bg-[var(--surface-inset)]/60 p-4 text-center transition-colors hover:border-[var(--violet)] hover:bg-[var(--lavender-soft)]/50"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-[var(--violet)] shadow-sm">
                <Camera className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-bold text-[var(--violet-deep)]">
                Prendre une photo ou choisir un fichier
              </span>
              <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--muted)]">
                <ImagePlus className="h-3 w-3" aria-hidden="true" /> Écran, rayures ou bon d’état (max 2 Mo)
              </span>
            </button>
          )}
        </div>

        {/* Note & Quote */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-bold text-[var(--violet-deep)]">Note constatée</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={sample.defaultNote}
              className="glass-input min-h-[46px] w-full rounded-xl px-3.5 text-base font-semibold placeholder:text-[var(--muted)] sm:text-sm"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 flex items-center justify-between text-xs font-bold text-[var(--violet-deep)]">
              <span>Devis à valider sur WhatsApp (DH)</span>
              {quoteStatus === 'accepte' && (
                <span className="text-[var(--success)]">Accepté par le client</span>
              )}
              {quoteStatus === 'refuse' && (
                <span className="text-[var(--red)]">Refusé par le client</span>
              )}
              {quoteStatus === 'en_attente' && (
                <span className="text-[var(--amber)]">En attente d’accord</span>
              )}
            </span>
            <input
              value={quoteText}
              onChange={(e) => {
                setQuoteText(e.target.value.replace(/[^\d.,]/g, ''));
                if (error) setError('');
                if (quoteStatus !== 'en_attente') setQuoteStatus('en_attente');
              }}
              inputMode="numeric"
              placeholder={`Ex: ${sample.defaultQuoteDh}`}
              className="glass-input tabular-nums min-h-[46px] w-full rounded-xl px-3.5 text-base font-bold placeholder:text-[var(--muted)]"
            />
          </label>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-[var(--red-soft)] px-3.5 py-2.5 text-xs font-bold text-[var(--red)]">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="font-display min-h-[46px] rounded-xl bg-[var(--surface-inset)] px-5 text-sm font-semibold text-[var(--muted)] transition-colors hover:bg-[var(--lavender-soft)] whitespace-nowrap"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="btn-cta-gradient font-display inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white whitespace-nowrap"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            Enregistrer & envoyer
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
