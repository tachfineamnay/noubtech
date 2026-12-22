import { useState } from 'react';
import { Check, Copy, MapPin, Printer, QrCode } from 'lucide-react';
import type { PosterLanguage, PosterPlacement, ShopProfile } from '../types';
import { QR_URL, getPreset, shopShortSlug } from '../utils/queueLogic';
import { LogoMark, ShopMonogram } from './BrandMark';

interface AfficheViewProps {
  profile: ShopProfile;
}

const PLACEMENT_META: Record<PosterPlacement, { label: string; hint: string }> = {
  vitrine: { label: 'Vitrine', hint: 'Pour le passant qui voit du monde à l’intérieur' },
  comptoir: { label: 'Comptoir', hint: 'Pour le client qui arrive et demande ch7al ba9i' },
  miroir: { label: 'Miroir / Salle', hint: 'Pour le client assis ou la prochaine visite' },
};

export function AfficheView({ profile }: AfficheViewProps) {
  const [placement, setPlacement] = useState<PosterPlacement>('vitrine');
  const [lang, setLang] = useState<PosterLanguage>('darija');
  const [copied, setCopied] = useState(false);

  const preset = getPreset(profile.metier);
  const slug = shopShortSlug(profile.name);
  const fullUrl = `noubtech.ma/${slug}?src=${placement}`;
  const shortDisplay = `noubtech.ma/${slug}`;

  const placementLabels: Record<PosterPlacement, string> = {
    vitrine: preset.posterPlacements[1] || 'Vitrine',
    comptoir: preset.posterPlacements[0] || 'Comptoir',
    miroir: preset.posterPlacements[2] || 'Salle',
  };

  const copyText =
    lang === 'darija'
      ? {
          headline: preset.headlineDarija,
          sub1: preset.clientSub,
          sub2: `${preset.modeNowLabel} · ${preset.modeLaterLabel}`,
          cta: 'Scan b telephonek, bla application',
        }
      : lang === 'francais'
        ? {
            headline: preset.headlineFr,
            sub1: preset.clientSub,
            sub2: `${preset.modeNowLabel} ou ${preset.modeLaterLabel.toLowerCase()}`,
            cta: 'Scannez avec votre téléphone, sans application',
          }
        : {
            headline: preset.headlineDarija,
            sub1: preset.headlineFr,
            sub2: preset.clientSub,
            cta: 'Scan b telephonek · Sans application',
          };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`https://${fullUrl}`);
    } catch {
      /* ignore clipboard error in sandbox */
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="animate-enter mx-auto max-w-6xl px-3.5 py-5 sm:px-6 sm:py-6">
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* A4 Printable Poster preview inside a soft porcelain mat frame on screen */}
        <div className="min-w-0 lg:col-span-7">
          <div className="glass-card mx-auto w-full max-w-[488px] rounded-[2rem] p-3.5 sm:p-6 print:border-0 print:bg-transparent print:p-0 print:shadow-none">
            <div className="print-poster-only mx-auto flex w-full max-w-[440px] flex-col items-center rounded-2xl bg-white px-4 py-6 text-center shadow-poster ring-1 ring-[var(--line)] sm:aspect-[1/1.414] sm:px-7 sm:py-8">
              <LogoMark />

              <div className="mt-4 sm:mt-5">
                <ShopMonogram name={profile.name} size="lg" />
              </div>

              <p className="font-display mt-3 max-w-full break-words text-2xl font-bold leading-tight text-[var(--violet-deep)] sm:text-4xl">
                {profile.name}
              </p>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                {preset.shortName} · {profile.quartier} · {profile.heureDebut} – {profile.heureFin}
              </p>

              <div className="mt-3.5 h-1.5 w-16 rounded-full bg-gradient-to-r from-[#38bdf8] via-[#4f46e5] to-[#f43f5e]" aria-hidden="true" />

              <p className="font-display mt-4 max-w-full text-[clamp(1.45rem,6vw,2.45rem)] font-bold uppercase leading-[1.06] tracking-tight text-[var(--violet)] [text-wrap:balance] sm:mt-5">
                {copyText.headline}
              </p>
              <p className="mt-2.5 text-sm font-bold text-[var(--coral-dark)] sm:text-base">
                {copyText.sub1}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--muted)] sm:text-sm">
                {copyText.sub2}
              </p>

              <div className="mt-4 w-full max-w-[180px] rounded-2xl bg-white p-2 ring-1 ring-[var(--line)] sm:mt-5 sm:max-w-[215px] sm:flex-1">
                <img
                  src={QR_URL}
                  alt={`QR code ${profile.name} — Noubtech.ma`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>

              <p className="mt-4 text-sm font-bold text-[var(--ink)]">{copyText.cta}</p>
              <p className="font-display mb-4 mt-1 max-w-full break-all text-lg font-bold leading-tight text-[var(--violet)] sm:mb-5 sm:text-2xl sm:leading-none">
                noubtech<span className="text-[var(--coral-dark)]">.ma/{slug}</span>
              </p>

              <div className="mt-auto flex w-full items-center justify-between gap-2 rounded-xl bg-[var(--violet-deep)] px-3.5 py-2.5 text-[11px] font-semibold text-white sm:px-4">
                <span className="truncate">
                  Propulsé par <strong className="font-bold">Noubtech<span className="text-[var(--coral)]">.ma</span></strong>
                </span>
                <span className="shrink-0 uppercase tracking-wider text-white/70">{placementLabels[placement]}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Print & Customization Bento stack */}
        <aside className="no-print grid min-w-0 gap-4 lg:col-span-5" aria-label="Personnaliser l'affiche">
          <div className="glass-card min-w-0 rounded-3xl p-5 sm:p-6">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--coral-dark)]">
              <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
              Kit physique A4 · {preset.shortName}
            </div>
            <h1 className="font-display mt-1 text-2xl font-bold text-[var(--violet-deep)]">
              Affiche QR vitrine
            </h1>
            <p className="mt-1.5 text-sm font-semibold text-[var(--muted)]">
              Chaque emplacement trace l’origine du scan ({preset.posterPlacements.join(', ').toLowerCase()}) vers la même file.
            </p>
          </div>

          {/* Bento tile: Placement */}
          <div className="glass-card min-w-0 rounded-3xl p-4 sm:p-5">
            <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--violet-deep)]">
              <MapPin className="h-4 w-4 shrink-0 text-[var(--coral-dark)]" aria-hidden="true" />
              Emplacement de l’affiche
            </p>
            <div className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-2" role="group" aria-label="Emplacement QR">
              {(['comptoir', 'vitrine', 'miroir'] as PosterPlacement[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={placement === p}
                  onClick={() => setPlacement(p)}
                  className={`font-display min-h-[44px] truncate rounded-xl px-1.5 text-[11px] font-bold transition-all sm:px-2 sm:text-xs ${
                    placement === p
                      ? 'btn-indigo-gradient text-white'
                      : 'glass-sub-interactive text-[var(--violet-deep)]'
                  }`}
                >
                  {placementLabels[p]}
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-xs font-semibold text-[var(--muted)]">
              {PLACEMENT_META[placement].hint}
            </p>
          </div>

          {/* Bento tile: Language */}
          <div className="glass-card min-w-0 rounded-3xl p-4 sm:p-5">
            <p className="text-sm font-bold text-[var(--violet)]">Langue du texte</p>
            <div className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-2" role="group" aria-label="Langue de l'affiche">
              {(
                [
                  { id: 'darija', label: 'Darija' },
                  { id: 'bilingue', label: 'Bilingue' },
                  { id: 'francais', label: 'Français' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={lang === item.id}
                  onClick={() => setLang(item.id)}
                  className={`font-display min-h-[44px] rounded-xl px-2 text-xs font-bold transition-all ${
                    lang === item.id
                      ? 'btn-indigo-gradient text-white'
                      : 'glass-sub-interactive text-[var(--violet-deep)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bento tile: Tracked link & Print action */}
          <div className="glass-dark min-w-0 rounded-3xl p-4 text-white sm:p-5">
            <p className="text-xs font-bold text-white/75">Lien court tracé</p>
            <div className="mt-2 flex min-w-0 gap-2">
              <code className="min-w-0 flex-1 truncate rounded-xl border border-white/15 bg-white/10 px-3 py-3 text-xs font-bold text-white sm:px-3.5">
                {fullUrl}
              </code>
              <button
                type="button"
                onClick={handleCopy}
                aria-label="Copier le lien tracé"
                className="font-display inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-bold text-[var(--violet)] transition-colors hover:bg-[var(--lavender)]"
              >
                {copied ? <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {copied ? 'Copié' : 'Copier'}
              </button>
            </div>
            <p className="mt-1.5 truncate text-[11px] font-semibold text-white/65">
              Imprimé sous le QR : {shortDisplay}
            </p>

            <button
              type="button"
              onClick={() => window.print()}
              className="btn-cta-gradient font-display mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold text-white transition-all"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Imprimer l’affiche A4
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
