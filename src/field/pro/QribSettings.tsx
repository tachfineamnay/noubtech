import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useMutation } from '../live';
import { t } from '../lang';
import type { Settings } from '../types';

export function QribSettings({ slug, settings, refresh }: { slug: string; settings: Settings; refresh: () => Promise<void> }) {
  const [coords, setCoords] = useState({ lat: settings.lat?.toString() ?? '', lng: settings.lng?.toString() ?? '' });
  const [saved, setSaved] = useState(false);
  const mutation = useMutation();
  const number = (value: FormDataEntryValue | null) => value ? Number(value) : null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const rating = number(fields.get('google_rating')), count = number(fields.get('google_rating_count'));
    void mutation.run(async () => {
      setSaved(false);
      await api(`/pro/${slug}/settings`, {
        district: fields.get('district'), lat: number(coords.lat), lng: number(coords.lng), qrib_visible: fields.has('qrib_visible'),
        // La date de la note ne change que si la note change.
        ...(rating !== settings.google_rating || count !== settings.google_rating_count ? { google_rating: rating, google_rating_count: count } : {}),
      });
      await refresh();
      setSaved(true);
    });
  }
  return <form className="field-card field-form" onSubmit={submit}>
    <h2>{t('Qrib : être trouvé à proximité')}</h2>
    <p className="field-muted field-meta-line">{t('Votre commerce apparaît quand Noubtech ouvre votre quartier. Aucun numéro de client n’y est montré.')}</p>
    <label className="field-check"><input type="checkbox" name="qrib_visible" defaultChecked={settings.qrib_visible} /> {t('Apparaître dans Qrib')}</label>
    <div className="field-form-grid">
      <label>{t('Quartier')}<input name="district" maxLength={80} defaultValue={settings.district} /></label>
      <label>{t('Latitude')}<input type="number" step="any" min={-90} max={90} value={coords.lat} onChange={event => setCoords({ ...coords, lat: event.target.value })} /></label>
      <label>{t('Longitude')}<input type="number" step="any" min={-180} max={180} value={coords.lng} onChange={event => setCoords({ ...coords, lng: event.target.value })} /></label>
      <label>{t('Note Google')}<input name="google_rating" type="number" step="0.1" min={0} max={5} defaultValue={settings.google_rating ?? ''} /></label>
      <label>{t('Nombre d’avis Google')}<input name="google_rating_count" type="number" min={0} defaultValue={settings.google_rating_count ?? ''} /></label>
    </div>
    <div><button type="button" className="secondary" onClick={() => navigator.geolocation?.getCurrentPosition(value => setCoords({ lat: value.coords.latitude.toFixed(5), lng: value.coords.longitude.toFixed(5) }))}>{t('Je suis dans mon commerce')}</button></div>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    {saved && <p role="status">{t('Enregistré.')}</p>}
    <div><button disabled={mutation.busy}>{t('Enregistrer')}</button></div>
  </form>;
}
