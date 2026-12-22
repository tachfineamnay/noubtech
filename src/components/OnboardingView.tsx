import { useState, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Car,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Glasses,
  GraduationCap,
  MessageCircle,
  Plane,
  QrCode,
  ShieldCheck,
  Shirt,
  Smartphone,
  Sparkles,
  Stethoscope,
  Trophy,
  UtensilsCrossed,
} from 'lucide-react';
import type { ShopProfile } from '../types';
import {
  QR_URL,
  TIER_A_PRESETS,
  TIER_B_PRESETS,
  getPreset,
  shopShortSlug,
} from '../utils/queueLogic';
import { LogoMark, ShopMonogram } from './BrandMark';

const METIER_ICON: Record<string, typeof Smartphone> = {
  'Réparation téléphone': Smartphone,
  'Lavage auto & detailing': Car,
  'Restaurant & brunch': UtensilsCrossed,
  'Opticien en chaîne': Glasses,
  'Clinique vétérinaire': Stethoscope,
  'Auto-école': GraduationCap,
  'Padel & foot à 5': Trophy,
  'Location auto aéroport': Plane,
  'Pressing premium': Shirt,
  'Banques & agences': Building2,
};

interface OnboardingViewProps {
  profile: ShopProfile;
  onUpdateProfile: (next: ShopProfile) => void;
  onComplete: () => void;
  onSkipToDemo: () => void;
}

export function OnboardingView({
  profile,
  onUpdateProfile,
  onComplete,
  onSkipToDemo,
}: OnboardingViewProps) {
  const [step, setStep] = useState(1);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('4826');
  const [copied, setCopied] = useState(false);
  const [formError, setFormError] = useState('');
  const linkRef = useRef<HTMLInputElement>(null);

  const preset = getPreset(profile.metier);
  const [showOtherSectors, setShowOtherSectors] = useState(preset.tier === 'B');
  const slug = shopShortSlug(profile.name);
  const shopUrl = `noubtech.ma/${slug}`;

  const selectMetier = (name: string) => {
    const p = getPreset(name);
    onUpdateProfile({
      ...profile,
      metier: p.name,
      duree: p.duree,
      heureDebut: p.heureDebut,
      heureFin: p.heureFin,
      tranche: p.tranche,
      services: p.services.slice(0, 2),
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`https://${shopUrl}`);
    } catch {
      if (linkRef.current) {
        linkRef.current.select();
        document.execCommand('copy');
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const handleSendCode = () => {
    if (!profile.name.trim()) {
      setFormError('Écris le nom de ton commerce.');
      return;
    }
    if (profile.whatsapp.replace(/\D/g, '').length < 9) {
      setFormError('Écris un numéro WhatsApp marocain complet.');
      return;
    }
    setFormError('');
    setCodeSent(true);
  };

  const handleConfirmCode = () => {
    if (code.trim().length < 4) {
      setFormError('Entre les 4 chiffres du code de confirmation.');
      return;
    }
    setFormError('');
    setStep(3);
  };

  const stepsMeta = [
    { num: 1, label: 'Métier' },
    { num: 2, label: 'Commerce' },
    { num: 3, label: 'Réglages' },
    { num: 4, label: 'En ligne' },
  ];

  const chipClass = (selected: boolean) =>
    `min-h-[44px] rounded-xl px-4 text-sm font-semibold transition-all duration-150 whitespace-nowrap shrink-0 ${
      selected
        ? 'btn-indigo-gradient text-white'
        : 'glass-sub-interactive text-[var(--violet-deep)]'
    }`;

  return (
    <div className="min-h-screen bg-pattern overflow-x-clip">
      {/* Floating Smart-Glass step-dock header */}
      <div className="px-3 pt-2.5 sm:px-6 md:sticky md:top-0 md:z-30 md:pt-3">
        <header className="glass-header mx-auto max-w-6xl rounded-2xl">
          <div className="flex min-h-[54px] items-center justify-between gap-3 px-3.5 sm:h-15 sm:gap-4 sm:px-5">
            <LogoMark compact />
            <div className="hidden items-center gap-1 rounded-xl border border-[var(--line)]/80 bg-[var(--surface-inset)]/80 p-1 text-xs font-semibold text-[var(--muted)] sm:flex">
              {stepsMeta.map((s) => (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => setStep(s.num)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 transition-all whitespace-nowrap shrink-0 ${
                    step === s.num
                      ? 'bg-white text-[var(--violet-deep)] shadow-[0_1px_2px_rgba(17,19,43,0.06)]'
                      : step > s.num
                        ? 'text-[var(--success)] hover:bg-white/70'
                        : 'text-[var(--muted)] hover:bg-white/70 hover:text-[var(--violet-deep)]'
                  }`}
                >
                  <span
                    className={`font-display flex h-5.5 w-5.5 items-center justify-center rounded-full text-[11px] font-bold ${
                      step === s.num
                        ? 'btn-indigo-gradient text-white'
                        : step > s.num
                          ? 'bg-[var(--success-soft)] text-[var(--success)]'
                          : 'bg-[var(--line)] text-[var(--muted)]'
                    }`}
                  >
                    {step > s.num ? <Check className="h-3 w-3" aria-hidden="true" /> : s.num}
                  </span>
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onSkipToDemo}
              className="glass-sub-interactive font-display min-h-[44px] rounded-xl px-3.5 text-sm font-semibold text-[var(--violet-deep)] whitespace-nowrap shrink-0"
            >
              Ouvrir la démo
            </button>
          </div>
        </header>
      </div>

      <main className="mx-auto grid max-w-6xl items-start gap-6 px-3.5 py-5 sm:gap-8 sm:px-6 sm:py-8 lg:grid-cols-12 lg:py-12">
        {/* Left interactive wizard */}
        <section className="animate-enter min-w-0 lg:col-span-7">
          {/* Mobile step bar */}
          <div className="mb-6 flex items-center justify-between sm:hidden">
            <span className="text-xs font-bold text-[var(--muted)]">
              Étape {step} sur 4 · {stepsMeta[step - 1].label}
            </span>
            <div className="flex gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((n) => (
                <span
                  key={n}
                  className={`h-2 rounded-full transition-all ${
                    n === step ? 'w-7 bg-[var(--coral)]' : n < step ? 'w-2 bg-[var(--success)]' : 'w-2 bg-[var(--line)]'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="glass-card-strong rounded-3xl p-6 sm:p-8">
            {step === 1 && (
              <div>
                <p className="text-xs font-bold text-[var(--violet)]">
                  Zéro abonnement · 20 SMS offerts
                </p>
                <h1 className="font-display mt-1.5 text-3xl font-bold leading-tight text-[var(--violet-deep)] sm:text-4xl [text-wrap:balance]">
                  Ta file en ligne en 3 minutes
                </h1>
                <p className="mt-2 max-w-xl text-sm font-semibold text-[var(--muted)] sm:text-base">
                  Choisis ton activité. On configure automatiquement les créneaux, les durées et ton affiche QR.
                </p>

                <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3" role="group" aria-label="Activité principale">
                  {TIER_A_PRESETS.map((m) => {
                    const active = profile.metier === m.name;
                    const Icon = METIER_ICON[m.name] ?? Sparkles;
                    return (
                      <button
                        key={m.name}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectMetier(m.name)}
                        className={`flex min-h-[116px] flex-col items-start justify-between rounded-2xl p-4 text-left transition-all duration-150 ${
                          active
                            ? 'glass-dark text-white ring-2 ring-[var(--azur)]/50'
                            : 'glass-sub-interactive text-[var(--ink)] hover:-translate-y-0.5'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                              active
                                ? 'border border-white/20 bg-white/12 text-[var(--azur)]'
                                : 'bg-[var(--lavender-soft)] text-[var(--violet)]'
                            }`}
                          >
                            <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                          </span>
                          <span
                            className={`text-[11px] font-bold tabular-nums ${
                              active ? 'text-white/75' : 'text-[var(--muted)]'
                            }`}
                          >
                            ~{m.duree} min
                          </span>
                        </div>
                        <div className="mt-3">
                          <span className="font-display block text-sm font-bold leading-tight">{m.shortName}</span>
                          <span
                            className={`mt-1 block text-[11px] font-semibold leading-snug ${
                              active ? 'text-white/75' : 'text-[var(--muted)]'
                            }`}
                          >
                            {m.tierNote}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Subtle collapsible disclosure for secondary verticals */}
                <div className="mt-4">
                  <button
                    type="button"
                    aria-expanded={showOtherSectors}
                    onClick={() => setShowOtherSectors((v) => !v)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold text-[var(--muted)] transition-colors hover:bg-[var(--lavender-soft)] hover:text-[var(--violet-deep)]"
                  >
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${showOtherSectors ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                    Autres activités (phase suivante)
                  </button>

                  {showOtherSectors && (
                    <div
                      className="animate-enter mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                      role="group"
                      aria-label="Autres activités"
                    >
                      {TIER_B_PRESETS.map((m) => {
                        const active = profile.metier === m.name;
                        const Icon = METIER_ICON[m.name] ?? Sparkles;
                        return (
                          <button
                            key={m.name}
                            type="button"
                            aria-pressed={active}
                            onClick={() => selectMetier(m.name)}
                            className={`flex min-h-[82px] flex-col items-start justify-between rounded-2xl p-3 text-left transition-all duration-150 ${
                              active
                                ? 'glass-dark text-white ring-2 ring-[var(--azur)]/50'
                                : 'border border-[var(--line)] bg-[var(--surface-inset)]/75 text-[var(--ink)] hover:bg-white'
                            }`}
                          >
                            <Icon
                              className={`h-4 w-4 ${active ? 'text-[var(--azur)]' : 'text-[var(--muted)]'}`}
                              aria-hidden="true"
                            />
                            <div className="mt-2">
                              <span className="font-display block text-xs font-bold leading-tight">
                                {m.shortName}
                              </span>
                              <span
                                className={`mt-0.5 block text-[10px] font-semibold leading-tight ${
                                  active ? 'text-white/70' : 'text-[var(--muted)]'
                                }`}
                              >
                                {m.resourceLabel}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
                    <Sparkles className="h-4 w-4 shrink-0 text-[var(--coral-dark)]" aria-hidden="true" />
                    Modèle prêt : {preset.workflowHint}
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="btn-cta-gradient font-display inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl px-7 text-base font-semibold text-white transition-all whitespace-nowrap shrink-0"
                  >
                    Continuer <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-[var(--muted)] transition-colors hover:bg-[var(--lavender-soft)] hover:text-[var(--violet)]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour
                </button>
                <h1 className="font-display text-3xl font-bold leading-tight text-[var(--violet)] sm:text-4xl">
                  Ton commerce
                </h1>
                <p className="mt-2 text-sm font-semibold text-[var(--muted)]">
                  Pas d’email, pas de mot de passe. Ton numéro WhatsApp suffit.
                </p>

                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="mb-1.5 block text-sm font-bold text-[var(--violet-deep)]">Nom du commerce</span>
                    <input
                      value={profile.name}
                      onChange={(e) => {
                        setFormError('');
                        onUpdateProfile({ ...profile, name: e.target.value });
                      }}
                      placeholder={`Ex: ${preset.defaultShopName}`}
                      className="glass-input min-h-[52px] w-full rounded-2xl px-4 text-base font-semibold placeholder:text-[var(--muted)]"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-bold text-[var(--violet-deep)]">Ville / Quartier</span>
                    <input
                      value={profile.quartier}
                      onChange={(e) => onUpdateProfile({ ...profile, quartier: e.target.value })}
                      placeholder={`Ex: ${preset.defaultQuartier}`}
                      className="glass-input min-h-[52px] w-full rounded-2xl px-4 text-base font-semibold placeholder:text-[var(--muted)]"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-bold text-[var(--violet-deep)]">Numéro WhatsApp</span>
                    <input
                      value={profile.whatsapp}
                      onChange={(e) => {
                        setFormError('');
                        onUpdateProfile({ ...profile, whatsapp: e.target.value });
                      }}
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="06 XX XX XX XX"
                      className="glass-input tabular-nums min-h-[52px] w-full rounded-2xl px-4 text-base font-semibold placeholder:text-[var(--muted)]"
                    />
                  </label>
                </div>

                {formError && (
                  <p role="alert" className="mt-4 rounded-xl bg-[var(--red-soft)] px-4 py-3 text-sm font-bold text-[var(--red)]">
                    {formError}
                  </p>
                )}

                {!codeSent ? (
                  <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="flex items-center gap-2 text-xs font-semibold text-[var(--success)]">
                      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      20 SMS offerts à la création
                    </p>
                    <button
                      type="button"
                      onClick={handleSendCode}
                      className="btn-cta-gradient font-display inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl px-7 text-base font-semibold text-white transition-all whitespace-nowrap shrink-0"
                    >
                      <MessageCircle className="h-5 w-5" aria-hidden="true" /> Recevoir mon code
                    </button>
                  </div>
                ) : (
                  <div className="animate-enter mt-6 rounded-2xl bg-[var(--lavender-soft)] p-5 ring-1 ring-[var(--line)]">
                    <p className="flex items-center gap-2 text-sm font-bold text-[var(--violet)]">
                      <MessageCircle className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                      Code envoyé sur WhatsApp (prérempli en démo)
                    </p>
                    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                      <label className="block flex-1">
                        <span className="mb-1.5 block text-xs font-bold text-[var(--muted)]">
                          Code de confirmation à 4 chiffres
                        </span>
                        <input
                          value={code}
                          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          inputMode="numeric"
                          aria-label="Code de confirmation à 4 chiffres"
                          className="font-display tabular-nums min-h-[54px] w-full rounded-2xl bg-white px-4 text-center text-2xl font-bold tracking-[0.5em] text-[var(--violet)] ring-1 ring-[var(--line-strong)]"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleConfirmCode}
                        className="btn-cta-gradient font-display inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl px-7 text-base font-semibold text-white transition-all whitespace-nowrap shrink-0"
                      >
                        Confirmer <Check className="h-5 w-5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <div>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-[var(--muted)] transition-colors hover:bg-[var(--lavender-soft)] hover:text-[var(--violet)]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour
                </button>
                <h1 className="font-display text-3xl font-bold leading-tight text-[var(--violet)] sm:text-4xl">
                  On a prérempli pour toi
                </h1>
                <p className="mt-2 text-sm font-semibold text-[var(--muted)]">
                  Ajuste si besoin, tout reste modifiable ensuite.
                </p>

                <div className="mt-6 space-y-6 divide-y divide-[var(--line)]">
                  <div className="pt-1">
                    <p className="text-sm font-bold text-[var(--violet)]">Durée moyenne d’un client</p>
                    <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Durée moyenne">
                      {[15, 20, 25, 30, 40].map((d) => (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={profile.duree === d}
                          onClick={() => onUpdateProfile({ ...profile, duree: d })}
                          className={`${chipClass(profile.duree === d)} tabular-nums`}
                        >
                          {d} min
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-5">
                    <p className="text-sm font-bold text-[var(--violet)]">Horaires d’ouverture</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <div className="flex flex-wrap gap-2" role="group" aria-label="Heure d'ouverture">
                        {['8h', '9h', '10h', '11h'].map((h) => (
                          <button
                            key={h}
                            type="button"
                            aria-pressed={profile.heureDebut === h}
                            onClick={() => onUpdateProfile({ ...profile, heureDebut: h })}
                            className={`${chipClass(profile.heureDebut === h)} tabular-nums`}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                      <span className="px-1 text-sm font-bold text-[var(--muted)]">à</span>
                      <div className="flex flex-wrap gap-2" role="group" aria-label="Heure de fermeture">
                        {['18h', '19h', '20h', '21h', '22h'].map((h) => (
                          <button
                            key={h}
                            type="button"
                            aria-pressed={profile.heureFin === h}
                            onClick={() => onUpdateProfile({ ...profile, heureFin: h })}
                            className={`${chipClass(profile.heureFin === h)} tabular-nums`}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-5">
                    <p className="text-sm font-bold text-[var(--violet)]">Tranches de réservation</p>
                    <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Tranches horaires">
                      {['30 minutes', '1 heure', '2 heures'].map((t) => (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={profile.tranche === t}
                          onClick={() => onUpdateProfile({ ...profile, tranche: t })}
                          className={chipClass(profile.tranche === t)}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-5">
                    <p className="text-sm font-bold text-[var(--violet)]">Services proposés</p>
                    <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Services">
                      {preset.services.map((s) => {
                        const on = profile.services.includes(s);
                        return (
                          <button
                            key={s}
                            type="button"
                            aria-pressed={on}
                            onClick={() =>
                              onUpdateProfile({
                                ...profile,
                                services: on
                                  ? profile.services.length > 1
                                    ? profile.services.filter((x) => x !== s)
                                    : profile.services
                                  : [...profile.services, s],
                              })
                            }
                            className={chipClass(on)}
                          >
                            {s}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3 text-xs font-semibold text-[var(--muted)]">
                    <ShopMonogram name={profile.name} size="sm" />
                    <span>Logo optionnel · Monogramme automatique</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="btn-cta-gradient font-display inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl px-7 text-base font-semibold text-white transition-all whitespace-nowrap shrink-0"
                  >
                    C’est bon <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {step === 4 && (
              <div>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-[var(--muted)] transition-colors hover:bg-[var(--lavender-soft)] hover:text-[var(--violet)]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour
                </button>
                <p className="text-xs font-bold text-[var(--success)]">Prêt à accueillir tes premiers clients</p>
                <h1 className="font-display mt-1 text-3xl font-bold leading-tight text-[var(--violet)] sm:text-4xl">
                  Tu es en ligne !
                </h1>
                <p className="mt-2 text-sm font-semibold text-[var(--muted)]">
                  {profile.name || preset.defaultShopName} · {preset.shortName} · {profile.quartier}
                </p>

                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    ref={linkRef}
                    readOnly
                    value={shopUrl}
                    aria-label="Lien public de ta file"
                    className="font-display min-h-[54px] min-w-0 flex-1 rounded-2xl bg-[var(--page)] px-4 text-base font-semibold text-[var(--violet)] ring-1 ring-[var(--line)]"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="font-display inline-flex min-h-[54px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[var(--violet)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--violet-soft)] whitespace-nowrap"
                  >
                    {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                    {copied ? 'Copié !' : 'Copier le lien'}
                  </button>
                </div>

                <div className="mt-6 rounded-2xl bg-[var(--lavender-soft)] p-4">
                  <p className="text-xs font-bold text-[var(--violet)]">Test guidé recommandé</p>
                  <p className="mt-1 text-sm font-semibold text-[var(--muted)]">
                    Entre dans ton commerce, prends un ticket test dans l’onglet Page client, puis clique sur Suivant dans File pour voir l’alerte SMS partir en direct.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onComplete}
                  className="btn-cta-gradient font-display mt-6 flex min-h-[58px] w-full items-center justify-center gap-2 rounded-2xl px-6 text-base font-semibold text-white transition-all"
                >
                  Entrer dans mon commerce <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <p className="mt-5 text-center text-sm font-semibold text-[var(--muted)] lg:text-left">
            Tu veux tester directement le tableau de bord ?{' '}
            <button
              type="button"
              onClick={onSkipToDemo}
              className="font-bold text-[var(--violet)] underline underline-offset-4 hover:text-[var(--coral-dark)]"
            >
              Entrer directement dans la démo
            </button>
          </p>
        </section>

        {/* Right Bento glass preview column */}
        <aside className="grid min-w-0 gap-4 lg:col-span-5" aria-label="Aperçu en direct de ton commerce">
          {/* Bento Tile 1: Dark frosted notched ticket preview */}
          <div className="glass-card rounded-3xl p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-bold text-[var(--muted)]">Aperçu en direct</p>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--success)]">
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                Ticket mobile
              </span>
            </div>

            <div className="ticket-surface glass-dark mt-3.5 rounded-2xl p-5 text-white">
              <span className="ticket-notch-left" aria-hidden="true" />
              <span className="ticket-notch-right" aria-hidden="true" />
              <div className="flex items-center gap-3">
                <ShopMonogram name={profile.name || preset.defaultShopName} size="md" tone="dark" />
                <div className="min-w-0">
                  <p className="font-display truncate text-lg font-bold leading-tight">
                    {profile.name || preset.defaultShopName}
                  </p>
                  <p className="truncate text-xs font-semibold text-white/75">
                    {preset.shortName} · {profile.quartier || preset.defaultQuartier}
                  </p>
                </div>
              </div>

              <div className="my-4 border-t border-dashed border-white/25" aria-hidden="true" />

              <p className="font-display text-xl font-bold leading-tight">
                {preset.headlineFr}
              </p>
              <p className="mt-1.5 text-xs font-semibold text-white/75">
                {preset.clientSub}
              </p>

              <div className="mt-3.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[var(--azur)]">
                {preset.workflowSteps.map((ws, i) => (
                  <span key={ws} className="inline-flex items-center gap-1.5">
                    <span className="rounded-lg bg-white/10 px-2 py-0.5 text-white/90">{ws}</span>
                    {i < preset.workflowSteps.length - 1 && (
                      <ArrowRight className="h-3 w-3 text-white/45" aria-hidden="true" />
                    )}
                  </span>
                ))}
              </div>

              {preset.seedQueue1[0]?.detail && (
                <div className="mt-3.5 rounded-xl border border-white/10 bg-white/8 px-3 py-2 text-xs font-semibold text-white/85">
                  Ex. ticket : <span className="text-white">{preset.seedQueue1[0].detail}</span>
                </div>
              )}

              <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-white/80 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[var(--coral)]" aria-hidden="true" />
                  ~{profile.duree} min / {preset.resourceLabel.toLowerCase()}
                </span>
                <span>
                  {profile.heureDebut} – {profile.heureFin}
                </span>
              </div>
            </div>
          </div>

          {/* Bento Row 2: 2-up mini glass tiles */}
          <div className="grid min-w-0 grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
            <div className="glass-card flex min-w-0 flex-col justify-between rounded-3xl p-4">
              <div className="mx-auto h-24 w-24 rounded-2xl bg-white p-2 shadow-sm ring-1 ring-[var(--line)]">
                <img
                  src={QR_URL}
                  alt={`QR code ${profile.name || preset.defaultShopName}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="mt-3 min-w-0 text-center">
                <p className="font-display truncate text-xs font-bold text-[var(--violet)]">
                  noubtech<span className="text-[var(--coral-dark)]">.ma/{slug}</span>
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-[var(--muted)]">
                  Affiche A4 prête
                </p>
              </div>
            </div>

            <div className="glass-card flex min-w-0 flex-col justify-between rounded-3xl p-4.5">
              <div className="min-w-0">
                <p className="font-display text-sm font-extrabold tracking-tight text-[var(--violet-deep)]">
                  noubtech<span className="text-[var(--coral-dark)]">.ma</span>
                </p>
                <p className="mt-2.5 text-xs font-semibold text-[var(--muted)]">
                  Services inclus
                </p>
                <ul className="mt-1.5 space-y-1 text-xs font-bold text-[var(--violet-deep)]">
                  {profile.services.slice(0, 3).map((s) => (
                    <li key={s} className="truncate">· {s}</li>
                  ))}
                </ul>
              </div>
              <p className="mt-3 text-[11px] font-semibold text-[var(--success)] tabular-nums">
                Tranches {profile.tranche}
              </p>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
