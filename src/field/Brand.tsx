export function NoubtechLogo({ compact = false, light = false }: { compact?: boolean; light?: boolean }) {
  return (
    <span className={`field-brandmark${compact ? ' field-brandmark-compact' : ''}${light ? ' field-brandmark-light' : ''}`}>
      <img
        src="/noubtech-logo.png"
        alt="Noubtech.ma"
        width={compact ? 140 : 180}
        height={compact ? 28 : 36}
        className="field-official-logo"
        referrerPolicy="no-referrer"
      />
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
