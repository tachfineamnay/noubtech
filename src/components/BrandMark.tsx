import { initials } from '../utils/queueLogic';

interface LogoMarkProps {
  className?: string;
  compact?: boolean;
  tone?: 'light' | 'dark';
}

/**
 * Harmonized 2027 vector double-ticket emblem in Electric Indigo, Sky Azur & Rose Coral.
 */
export function LogoMark({ className = '', compact = false, tone = 'light' }: LogoMarkProps) {
  const iconSize = compact ? 'h-8 w-8' : 'h-10 w-10';
  const textSize = compact ? 'text-lg' : 'text-[22px]';
  const primaryText = tone === 'dark' ? 'text-white' : 'text-[var(--violet-deep)]';

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
        className={`${iconSize} shrink-0 drop-shadow-[0_6px_14px_rgba(59,56,209,0.28)]`}
      >
        {/* Back coral-rose ticket */}
        <g transform="rotate(-12 18 18)">
          <rect x="4" y="8" width="26" height="17" rx="4.5" fill="url(#nb-rose)" />
          <circle cx="4" cy="16.5" r="2.6" fill={tone === 'dark' ? '#14133d' : '#f5f7fc'} />
        </g>
        {/* Front electric indigo ticket */}
        <g transform="rotate(6 22 22)">
          <rect x="8" y="14" width="27" height="18" rx="4.5" fill="url(#nb-indigo)" />
          <circle cx="8" cy="23" r="2.6" fill={tone === 'dark' ? '#14133d' : '#f5f7fc'} />
          <circle cx="35" cy="23" r="2.6" fill={tone === 'dark' ? '#14133d' : '#f5f7fc'} />
          <path
            d="M16 23h10m0 0-3.2-3.2M26 23l-3.2 3.2"
            stroke="#ffffff"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        <defs>
          <linearGradient id="nb-rose" x1="4" y1="8" x2="30" y2="25" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fb7185" />
            <stop offset="1" stopColor="#e11d48" />
          </linearGradient>
          <linearGradient id="nb-indigo" x1="8" y1="14" x2="35" y2="32" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38bdf8" />
            <stop offset="0.35" stopColor="#4f46e5" />
            <stop offset="1" stopColor="#2e2a9e" />
          </linearGradient>
        </defs>
      </svg>

      <span className={`font-display font-extrabold tracking-tight leading-none ${textSize} ${primaryText}`}>
        noubtech
        <span className={tone === 'dark' ? 'text-[#fb7185]' : 'text-[var(--coral-dark)]'}>.ma</span>
      </span>
    </span>
  );
}

interface ShopMonogramProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  ring?: boolean;
  tone?: 'light' | 'dark';
}

export function ShopMonogram({
  name,
  size = 'md',
  ring = true,
  tone = 'light',
}: ShopMonogramProps) {
  const sizeClasses =
    size === 'sm'
      ? 'h-9 w-9 text-xs'
      : size === 'lg'
        ? 'h-16 w-16 text-xl'
        : 'h-11 w-11 text-sm';

  const toneClasses =
    tone === 'dark'
      ? 'border border-white/20 bg-white/12 text-white'
      : `btn-indigo-gradient text-white ${
          ring ? 'ring-2 ring-[var(--azur)]/40 ring-offset-2 ring-offset-white' : ''
        }`;

  return (
    <span
      aria-hidden="true"
      className={`font-display flex shrink-0 items-center justify-center rounded-2xl font-bold ${sizeClasses} ${toneClasses}`}
    >
      {initials(name)}
    </span>
  );
}
