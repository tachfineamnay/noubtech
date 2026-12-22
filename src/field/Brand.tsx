export function NoubtechLogo({ compact = false, light = false }: { compact?: boolean; light?: boolean }) {
  return (
    <span className={`field-brandmark${compact ? ' field-brandmark-compact' : ''}${light ? ' field-brandmark-light' : ''}`}>
      <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <g transform="rotate(-12 18 18)">
          <rect x="4" y="8" width="26" height="17" rx="4.5" fill="url(#nt-rose)" />
          <circle cx="4" cy="16.5" r="2.6" fill={light ? '#1E1B5E' : '#F4F5FB'} />
        </g>
        <g transform="rotate(6 22 22)">
          <rect x="8" y="14" width="27" height="18" rx="4.5" fill="url(#nt-indigo)" />
          <circle cx="8" cy="23" r="2.6" fill={light ? '#1E1B5E' : '#F4F5FB'} />
          <circle cx="35" cy="23" r="2.6" fill={light ? '#1E1B5E' : '#F4F5FB'} />
          <path d="M16 23h10m0 0-3.2-3.2M26 23l-3.2 3.2" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <defs>
          <linearGradient id="nt-rose" x1="4" y1="8" x2="30" y2="25" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FB7185" />
            <stop offset="1" stopColor="#F43F5E" />
          </linearGradient>
          <linearGradient id="nt-indigo" x1="8" y1="14" x2="35" y2="32" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38BDF8" />
            <stop offset="0.38" stopColor="#3B38D1" />
            <stop offset="1" stopColor="#1E1B5E" />
          </linearGradient>
        </defs>
      </svg>
      <span className="field-brandmark-text">
        noubtech<span className="field-brandmark-accent">.ma</span>
      </span>
    </span>
  );
}

export function ShopMonogram({ name, large = false }: { name: string; large?: boolean }) {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'NT';
  return (
    <span className={`field-monogram${large ? ' field-monogram-lg' : ''}`} aria-hidden="true">
      {letters}
    </span>
  );
}
