import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Camera,
  Check,
  Clock,
  FileLock2,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { NoubtechPattern, WajedItem, WajedStage } from '../types';
import {
  PATTERN_META,
  WAJED_STAGES,
  filterWajedItems,
  getNextWajedStage,
} from '../utils/patternLogic';
import { getSampleProofPhoto } from '../utils/sampleMedia';

interface WajedBoardProps {
  pattern: 'wajed' | 'commande' | 'resultat';
  metierName: string;
  items: WajedItem[];
  canAct: boolean;
  showManual: boolean;
  onCreateItem: (payload: {
    name: string;
    detail?: string;
    phone?: string;
    quoteAmountDh?: number;
    photoUrl?: string;
    note?: string;
  }) => void;
  onAdvanceStage: (itemId: string, targetStage?: WajedStage) => void;
  onRemindItem: (itemId: string) => void;
  onOpenProof: (item: WajedItem) => void;
}

const COLUMN_TONE: Record<
  WajedStage,
  { headerDot: string; badge: string; actionBtn: string; emptyHint: string }
> = {
  depose: {
    headerDot: 'bg-[var(--violet)]',
    badge: 'bg-[var(--lavender-soft)] text-[var(--violet)]',
    actionBtn: 'bg-[var(--lavender-soft)] text-[var(--violet)] hover:bg-[var(--violet)] hover:text-white',
    emptyHint: 'Aucun ticket à démarrer.',
  },
  en_cours: {
    headerDot: 'bg-[var(--blue)]',
    badge: 'bg-[#e0f2fe] text-[#0369a1]',
    actionBtn: 'btn-cta-gradient text-white',
    emptyHint: 'Rien en cours pour le moment.',
  },
  pret: {
    headerDot: 'bg-[var(--success)]',
    badge: 'bg-[var(--success-soft)] text-[var(--success)]',
    actionBtn: 'bg-[var(--success)] text-white hover:opacity-90',
    emptyHint: 'Aucun ticket en attente de retrait.',
  },
  recupere: {
    headerDot: 'bg-[var(--muted)]',
    badge: 'bg-[var(--surface-inset)] text-[var(--muted)]',
    actionBtn: '',
    emptyHint: 'Les retraits terminés apparaissent ici.',
  },
};

export function WajedBoard({
  pattern,
  metierName,
  items,
  canAct,
  showManual,
  onCreateItem,
  onAdvanceStage,
  onRemindItem,
  onOpenProof,
}: WajedBoardProps) {
  const meta = PATTERN_META[pattern];
  const sample = getSampleProofPhoto(metierName);

  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [detail, setDetail] = useState('');
  const [phone, setPhone] = useState('');
  const [quoteText, setQuoteText] = useState('');
  const [sampleAttached, setSampleAttached] = useState(false);
  const [formError, setFormError] = useState('');

  const filtered = useMemo(() => filterWajedItems(items, search), [items, search]);

  const byStage = useMemo(() => {
    const map: Record<WajedStage, WajedItem[]> = {
      depose: [],
      en_cours: [],
      pret: [],
      recupere: [],
    };
    filtered.forEach((item) => {
      map[item.stage].push(item);
    });
    return map;
  }, [filtered]);

  const handleSubmit = () => {
    if (name.trim().length < 2) {
      setFormError('Indique au moins 2 lettres pour le nom ou les initiales.');
      return;
    }
    const cleanQuote = quoteText.trim() ? Number(quoteText.replace(',', '.')) : 0;
    if (quoteText.trim() && (Number.isNaN(cleanQuote) || cleanQuote <= 0)) {
      setFormError('Montant de devis invalide.');
      return;
    }
    setFormError('');
    onCreateItem({
      name: name.trim(),
      detail: detail.trim() || undefined,
      phone: phone.trim() || undefined,
      quoteAmountDh: meta.supportsProof && cleanQuote > 0 ? Math.round(cleanQuote) : undefined,
      photoUrl: meta.supportsProof && sampleAttached ? sample.url : undefined,
      note: meta.supportsProof && sampleAttached ? sample.defaultNote : undefined,
    });
    setName('');
    setDetail('');
    setPhone('');
    setQuoteText('');
    setSampleAttached(false);
  };

  return (
    <div className="space-y-4">
      {/* Privacy banner for Résultat prêt */}
      {meta.confidential && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[var(--amber)]/30 bg-[var(--amber-soft)]/80 px-4 py-3 text-xs font-semibold text-[var(--amber)] sm:text-sm">
          <FileLock2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Mode confidentiel actif :</strong> seuls le code retrait (ex.{' '}
            <span className="tabular-nums font-bold">R-301</span>) et le statut « Résultat disponible »
            apparaissent sur l’Écran TV et dans les messages client.
          </span>
        </div>
      )}

      {/* Quick intake bar + instant search */}
      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        {showManual && canAct && (
          <section
            aria-label={meta.actionLabels.addTitle}
            className="glass-card min-w-0 rounded-3xl p-4 sm:p-5"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--violet-deep)]">
                  {meta.actionLabels.addTitle}
                </h2>
                <p className="text-xs font-semibold text-[var(--muted)]">
                  Code court généré automatiquement ({meta.prefix}-…)
                </p>
              </div>
              {meta.supportsProof && (
                <button
                  type="button"
                  onClick={() => {
                    setSampleAttached((v) => !v);
                    if (!quoteText && !sampleAttached) {
                      setQuoteText(String(sample.defaultQuoteDh));
                    }
                  }}
                  aria-pressed={sampleAttached}
                  className={`inline-flex min-h-[42px] sm:min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap ${
                    sampleAttached
                      ? 'bg-[var(--success-soft)] text-[var(--success)]'
                      : 'bg-[var(--lavender-soft)] text-[var(--violet)] hover:bg-[var(--lavender)]'
                  }`}
                >
                  {sampleAttached ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" /> Photo exemple jointe
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Photo exemple 1 clic
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-12">
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder={meta.actionLabels.addPlaceholderName}
                aria-label="Nom du client"
                className="glass-input min-h-[46px] sm:min-h-[42px] min-w-0 rounded-xl px-3.5 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)] xl:col-span-3"
              />
              <input
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                placeholder={meta.actionLabels.addPlaceholderDetail}
                aria-label="Objet ou référence"
                className="glass-input min-h-[46px] sm:min-h-[42px] min-w-0 rounded-xl px-3.5 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)] xl:col-span-4"
              />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="06 XX XX XX XX"
                inputMode="tel"
                aria-label="Téléphone client"
                className="glass-input tabular-nums min-h-[46px] sm:min-h-[42px] min-w-0 rounded-xl px-3.5 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)] xl:col-span-3"
              />
              {meta.supportsProof ? (
                <input
                  value={quoteText}
                  onChange={(e) => setQuoteText(e.target.value.replace(/[^\d.,]/g, ''))}
                  inputMode="numeric"
                  placeholder="Devis DH"
                  aria-label="Montant devis en dirhams"
                  className="glass-input tabular-nums min-h-[46px] sm:min-h-[42px] min-w-0 rounded-xl px-3 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)] xl:col-span-2"
                />
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  className="btn-indigo-gradient font-display inline-flex min-h-[46px] sm:min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-white whitespace-nowrap xl:col-span-2"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Créer
                </button>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              {formError ? (
                <p role="alert" className="text-xs font-bold text-[var(--red)]">
                  {formError}
                </p>
              ) : (
                <p className="text-[11px] font-semibold text-[var(--muted)]">
                  {meta.confidential
                    ? 'Le libellé interne n’apparaît jamais côté client ni sur la TV.'
                    : 'Le client reçoit son code court et valide le devis en 1 clic sur WhatsApp.'}
                </p>
              )}
              {meta.supportsProof && (
                <button
                  type="button"
                  onClick={handleSubmit}
                  className="btn-indigo-gradient font-display inline-flex min-h-[46px] sm:min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {meta.actionLabels.addButton}
                </button>
              )}
            </div>
          </section>
        )}

        {/* Instant code / client search */}
        <section
          aria-label="Rechercher un ticket"
          className={`glass-card flex min-w-0 flex-col justify-between rounded-3xl p-4 sm:p-5 ${
            !showManual || !canAct ? 'lg:col-span-2' : ''
          }`}
        >
          <div>
            <h2 className="font-display text-base font-bold text-[var(--violet-deep)]">
              Retrouver un code ou client
            </h2>
            <p className="mt-0.5 text-xs font-semibold text-[var(--muted)]">
              Filtre instantané dans les 4 colonnes
            </p>
          </div>
          <div className="relative mt-3">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Ex: ${meta.prefix}-101 ou prénom…`}
              aria-label="Rechercher par code ou prénom"
              className="glass-input min-h-[46px] sm:min-h-[44px] w-full min-w-0 rounded-xl pl-10 pr-11 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Effacer la recherche"
                className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-inset)] hover:text-[var(--violet-deep)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="mt-2 text-xs font-semibold text-[var(--muted)] tabular-nums">
            {filtered.length} ticket(s) affiché(s) sur {items.length}
          </p>
        </section>
      </div>

      {/* 4-Column Wajed / Commande / Résultat Status Board */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        {WAJED_STAGES.map((stage) => {
          const list = byStage[stage];
          const tone = COLUMN_TONE[stage];
          const nextActionLabel =
            stage === 'depose'
              ? meta.actionLabels.start
              : stage === 'en_cours'
                ? meta.actionLabels.ready
                : meta.actionLabels.pickup;

          return (
            <section
              key={stage}
              aria-label={`Colonne ${meta.stageLabels[stage]}`}
              className="glass-card flex min-w-0 flex-col rounded-3xl p-3.5 sm:p-4"
            >
              <header className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone.headerDot}`} />
                  <h3 className="font-display truncate text-sm font-bold text-[var(--violet-deep)]">
                    {meta.stageLabels[stage]}
                  </h3>
                </div>
                <span
                  className={`tabular-nums rounded-lg px-2 py-0.5 text-xs font-bold ${tone.badge}`}
                >
                  {list.length}
                </span>
              </header>

              {list.length === 0 ? (
                <div className="flex min-h-[120px] flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-inset)]/45 px-3 py-6 text-center">
                  <p className="text-xs font-semibold text-[var(--muted)]">{tone.emptyHint}</p>
                </div>
              ) : (
                <ul className="flex flex-1 flex-col gap-2.5">
                  {list.map((item) => {
                    const nextStage = getNextWajedStage(item.stage);
                    const isReady = item.stage === 'pret';
                    const isPicked = item.stage === 'recupere';

                    return (
                      <li
                        key={item.id}
                        className={`rounded-2xl border p-3 transition-all ${
                          isReady
                            ? 'border-[var(--success)]/35 bg-[var(--success-soft)]/35'
                            : isPicked
                              ? 'border-[var(--line)] bg-[var(--surface-inset)]/50 opacity-85'
                              : 'border-[var(--line)] bg-white/85'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`font-display tabular-nums inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-bold ${
                              isReady
                                ? 'bg-[var(--success)] text-white'
                                : 'bg-[var(--violet-deep)] text-white'
                            }`}
                          >
                            {item.code}
                          </span>
                          <span className="tabular-nums inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--muted)]">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {isPicked
                              ? item.pickedUpAt ?? item.createdAt
                              : isReady && item.readyAt
                                ? `Prêt ${item.readyAt}`
                                : item.createdAt}
                          </span>
                        </div>

                        <p className="mt-2 truncate font-display text-sm font-bold text-[var(--violet-deep)]">
                          {item.name}
                          {item.visitor && (
                            <span className="ml-1.5 text-[10px] font-bold text-[var(--coral-dark)]">
                              · démo
                            </span>
                          )}
                        </p>
                        {item.detail && (
                          <p className="mt-0.5 line-clamp-2 text-xs font-semibold text-[var(--muted)]">
                            {item.detail}
                          </p>
                        )}
                        {item.phone && (
                          <p className="mt-1 tabular-nums text-[11px] font-semibold text-[var(--muted)]">
                            {item.phone}
                          </p>
                        )}

                        {/* Badges: proof photo, quote status, waiting pickup alert */}
                        {(item.proof?.photoUrl ||
                          item.proof?.quoteAmountDh ||
                          (isReady && (item.readyWaitMin ?? 0) >= 30) ||
                          item.remindersCount > 0) && (
                          <div className="mt-2 flex flex-wrap items-center gap-1">
                            {item.proof?.photoUrl && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--lavender-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--violet)]">
                                <Camera className="h-2.5 w-2.5" aria-hidden="true" /> Photo
                              </span>
                            )}
                            {item.proof?.quoteAmountDh && (
                              <span
                                className={`tabular-nums rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                  item.proof.quoteStatus === 'accepte'
                                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                                    : item.proof.quoteStatus === 'refuse'
                                      ? 'bg-[var(--red-soft)] text-[var(--red)]'
                                      : 'bg-[var(--amber-soft)] text-[var(--amber)]'
                                }`}
                              >
                                {item.proof.quoteAmountDh} DH ·{' '}
                                {item.proof.quoteStatus === 'accepte'
                                  ? 'OK'
                                  : item.proof.quoteStatus === 'refuse'
                                    ? 'Refusé'
                                    : 'En att.'}
                              </span>
                            )}
                            {isReady && (item.readyWaitMin ?? 0) >= 30 && (
                              <span className="tabular-nums rounded-md bg-[var(--amber-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--amber)]">
                                +{item.readyWaitMin} min
                              </span>
                            )}
                            {item.remindersCount > 0 && (
                              <span className="tabular-nums rounded-md bg-[var(--surface-inset)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--violet-deep)]">
                                {item.remindersCount} relance(s)
                              </span>
                            )}
                          </div>
                        )}

                        {/* Row actions */}
                        {canAct && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {nextStage && (
                              <button
                                type="button"
                                onClick={() => onAdvanceStage(item.id, nextStage)}
                                className={`font-display inline-flex min-h-[44px] sm:min-h-[36px] flex-1 items-center justify-center gap-1 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap ${tone.actionBtn}`}
                              >
                                {nextActionLabel}
                                <ArrowRight className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                            {isReady && (
                              <button
                                type="button"
                                onClick={() => onRemindItem(item.id)}
                                aria-label={`Relancer ${item.code}`}
                                title="Envoyer un rappel WhatsApp / SMS"
                                className="inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1 rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-3 text-[11px] font-bold text-[var(--amber)] transition-colors hover:bg-[var(--amber)] hover:text-white whitespace-nowrap"
                              >
                                <Bell className="h-3 w-3" aria-hidden="true" />
                                Relancer
                              </button>
                            )}
                            {meta.supportsProof && !isPicked && (
                              <button
                                type="button"
                                onClick={() => onOpenProof(item)}
                                aria-label={`Dossier photo et devis ${item.code}`}
                                className="inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1 rounded-xl border border-[var(--line)] bg-white px-3 text-[11px] font-bold text-[var(--violet-deep)] transition-colors hover:border-[var(--violet)] hover:text-[var(--violet)] whitespace-nowrap"
                              >
                                <Camera className="h-3 w-3" aria-hidden="true" />
                                Dossier
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
