import { useEffect, useState, type FormEvent } from 'react';
import { formatOfferPrice, type OfferPriceType } from '../../../shared/vitrine';
import { api } from '../api';
import { useMutation } from '../live';
import { t } from '../lang';

type Zone = { city: string; district: string };
type Result = {
  slug: string; shop: string; offerId: string; title: string; category: string; priceType: OfferPriceType; priceMad: number | null; photo: string | null;
  open: boolean; sponsored: boolean; distanceKm: number | null; wait: [number, number] | null; rating: number | null; ratingCount: number | null; ratingDate: string | null; waitlist: string;
};

export function Qrib() {
  const [zones, setZones] = useState<Zone[] | null>(null);
  const [zone, setZone] = useState('');
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [located, setLocated] = useState('');
  const [found, setFound] = useState<{ results: Result[]; categories: string[]; query: string } | null>(null);
  const [sent, setSent] = useState(false);
  const [filters, setFilters] = useState({ q: '', category: '', maxKm: '', maxPrice: '', minRating: '', open: false, daba: false });
  const mutation = useMutation();
  useEffect(() => { void mutation.run(async () => setZones((await api<{ zones: Zone[] }>('/qrib/zones')).zones)); }, []);
  const selected = zones?.[Number(zone)];

  // La position n'est demandée que sur action du client ; un refus laisse la recherche par quartier.
  function locate() {
    navigator.geolocation?.getCurrentPosition(
      value => { setPosition({ lat: value.coords.latitude, lng: value.coords.longitude }); setLocated(t('Position prise en compte.')); },
      () => setLocated(t('Position refusée : la recherche se fait par quartier.')),
    );
  }
  function search(overrides: Partial<typeof filters> = {}) {
    if (!selected) return;
    const next = { ...filters, ...overrides };
    setFilters(next);
    const query = new URLSearchParams({ city: selected.city, district: selected.district, open: next.open ? '1' : '0', daba: next.daba ? '1' : '0' });
    for (const key of ['q', 'category', 'maxKm', 'maxPrice', 'minRating'] as const) if (next[key]) query.set(key, next[key]);
    if (position) { query.set('lat', String(position.lat)); query.set('lng', String(position.lng)); } else query.delete('maxKm');
    setSent(false);
    void mutation.run(async () => setFound({ ...await api<{ results: Result[]; categories: string[] }>('/qrib/search?' + query), query: next.q }));
  }
  function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void mutation.run(async () => {
      await api('/qrib/requests', { ...selected, q: found!.query || filters.category || '—', phone: String(fields.get('phone') ?? '') });
      setSent(true);
    });
  }
  const field = (key: 'q' | 'category' | 'maxKm' | 'maxPrice' | 'minRating') => ({ value: filters[key], onChange: (event: { target: { value: string } }) => setFilters({ ...filters, [key]: event.target.value }) });

  return <div className="field-stack field-narrow">
    <section className="field-card field-stack">
      <div><h1>Qrib</h1><p className="field-muted">{t('Trouvez un commerce près de chez vous.')}</p></div>
      {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
      {zones && !zones.length ? <p role="status">{t('Qrib ouvre bientôt dans votre quartier.')}</p> :
        <form className="field-form" onSubmit={event => { event.preventDefault(); search(); }}>
          <label>{t('Quartier')}<select required value={zone} onChange={event => { setZone(event.target.value); setFound(null); }}>
            <option value="">{t('Choisir')}</option>
            {zones?.map((item, index) => <option key={item.city + item.district} value={index}>{item.district} · {item.city}</option>)}
          </select></label>
          <label>{t('Que cherchez-vous ?')}<input type="search" maxLength={80} placeholder={t('Ex. coupe, pressing, caftan')} {...field('q')} /></label>
          <div className="field-row"><button type="button" className="secondary" onClick={locate}>{t('Utiliser ma position')}</button>{located && <span className="field-muted field-meta-line" role="status">{located}</span>}</div>
          <details><summary>{t('Filtres')}</summary>
            <div className="field-form-grid">
              <label>{t('Catégorie')}<select {...field('category')}><option value="">{t('Toutes')}</option>{found?.categories.map(item => <option key={item}>{item}</option>)}</select></label>
              {position && <label>{t('Distance maximale (km)')}<input type="number" min={1} max={100} {...field('maxKm')} /></label>}
              <label>{t('Prix maximal (MAD)')}<input type="number" min={0} {...field('maxPrice')} /></label>
              <label>{t('Note minimale')}<select {...field('minRating')}><option value="">{t('Toutes')}</option><option value="3">3+</option><option value="4">4+</option><option value="4.5">4,5+</option></select></label>
            </div>
            <label className="field-check"><input type="checkbox" checked={filters.open} onChange={event => setFilters({ ...filters, open: event.target.checked })} /> {t('Ouvert maintenant')}</label>
            <label className="field-check"><input type="checkbox" checked={filters.daba} onChange={event => setFilters({ ...filters, daba: event.target.checked })} /> {t('Disponible daba')}</label>
          </details>
          <div><button disabled={mutation.busy || !selected}>{t('Chercher')}</button></div>
        </form>}
    </section>

    {found?.results.map(item => <article key={item.slug} className="field-card field-stack-tight">
      {item.photo && <img className="field-offer-photo" src={item.photo} alt="" loading="lazy" />}
      <div className="field-row-between">
        <h2>{item.title}</h2>
        <span className={`field-badge${item.open ? ' field-badge-ok' : ' field-badge-muted'}`}>{item.open ? t('Ouvert') : t('Fermé')}</span>
      </div>
      <p className="field-meta-line"><strong>{item.shop}</strong>{item.sponsored && <span className="field-badge field-badge-accent">{t('Sponsorisé')}</span>}</p>
      <p className="field-offer-price field-tabular">{formatOfferPrice(item.priceType, item.priceMad)}</p>
      <p className="field-muted field-meta-line field-tabular">{[
        item.distanceKm !== null && t('{km} km', { km: item.distanceKm }),
        item.wait && t('Attente {min} à {max} min', { min: item.wait[0], max: item.wait[1] }),
        item.rating !== null && t('Google {rating}/5 ({count} avis, au {date})', { rating: item.rating, count: item.ratingCount ?? 0, date: item.ratingDate ? new Date(item.ratingDate).toLocaleDateString('fr-MA') : '—' }),
      ].filter(Boolean).join(' · ')}</p>
      <div><a className="field-button" href={`/${item.slug}?src=qrib&offer=${item.offerId}`}>{t('Voir l’offre')}</a></div>
    </article>)}

    {found && !found.results.length && <section className="field-card field-stack">
      <h2>{t('Aucun résultat')}</h2>
      {(filters.category || filters.maxKm || filters.maxPrice || filters.minRating || filters.open || filters.daba) &&
        <div><button type="button" className="secondary" onClick={() => search({ category: '', maxKm: '', maxPrice: '', minRating: '', open: false, daba: false })}>{t('Élargir la recherche')}</button></div>}
      {sent ? <p role="status">{t('Demande enregistrée, merci.')}</p> : <form className="field-form" onSubmit={request}>
        <label>{t('Laissez votre numéro, nous vous prévenons (facultatif)')}<input name="phone" type="tel" maxLength={40} autoComplete="tel" /></label>
        <div><button disabled={mutation.busy}>{t('Signaler mon besoin')}</button></div>
      </form>}
    </section>}
  </div>;
}
