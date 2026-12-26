import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { useMutation } from '../live';
import { t } from '../lang';

type Place = { state: 'waiting' | 'notified' | 'left'; position: number; token?: string };

/** Nouba digitale : la place du client reste retrouvable sur son téléphone. */
export function WaitlistJoin({ slug, offerId, kind }: { slug: string; offerId: string; kind: 'restock' | 'precommande' }) {
  const key = `noubtech:waitlist:${slug}:${offerId}`;
  const [value, setValue] = useState(() => localStorage.getItem(key));
  const [place, setPlace] = useState<Place | null>(null);
  const mutation = useMutation();
  const base = '/public/' + slug;
  useEffect(() => {
    if (value) void api<Place>(base + '/waitlist/' + value).then(setPlace).catch(() => { localStorage.removeItem(key); setValue(null); });
  }, [value]);
  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void mutation.run(async () => {
      const result = await api<Place>(`${base}/offers/${offerId}/waitlist`, { name: fields.get('name'), phone: fields.get('phone'), consent: fields.has('consent') });
      localStorage.setItem(key, result.token!);
      setValue(result.token!);
      setPlace(result);
    });
  }
  const forget = () => { localStorage.removeItem(key); setValue(null); setPlace(null); };

  if (value && place) return <div className="field-inline-form field-stack-tight" role="status">
    <strong>{place.state === 'waiting' ? t('Vous êtes en position {position}.', { position: place.position })
      : place.state === 'notified' ? t('C’est votre tour, contactez le commerce.') : t('Vous avez quitté la liste.')}</strong>
    <div className="field-row">{place.state === 'waiting'
      ? <button type="button" className="secondary" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await api(base + '/waitlist/' + value + '/leave', {}); forget(); })}>{t('Quitter la liste')}</button>
      : <button type="button" className="secondary" onClick={forget}>{t('Se réinscrire')}</button>}</div>
  </div>;
  return <form className="field-form field-inline-form" onSubmit={join}>
    <strong>{kind === 'restock' ? t('Prévenez-moi au retour en stock') : t('Précommander')}</strong>
    <label>{t('Nom')}<input name="name" required maxLength={60} autoComplete="name" /></label>
    <label>{t('Téléphone')}<input name="phone" type="tel" required maxLength={40} autoComplete="tel" /></label>
    <label className="field-check"><input type="checkbox" name="consent" /> {t('Prévenez-moi par SMS')}</label>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    <div><button disabled={mutation.busy}>{t('Rejoindre la liste')}</button></div>
  </form>;
}
