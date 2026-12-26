import { t } from '../lang';
import { useState, type FormEvent } from 'react';
import { api } from '../api';

export type Account = { id: string; phone: string };
export function Login({ onLogin }: {onLogin: (account: Account) => void}) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [requested, setRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (requested) onLogin(await api<Account>('/auth/verify', {phone, code}));
      else {
        await api('/auth/request', {phone});
        setRequested(true);
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <form className="field-card field-form field-narrow" onSubmit={submit}>
    <div>
      <h1>{t('Espace professionnel')}</h1>
      <p className="field-muted" role="status">{requested ? t('Saisissez le code à six chiffres reçu sur votre téléphone.') : t('Pas de mot de passe : vous recevez un code sur votre téléphone.')}</p>
    </div>
    <label>{t('Téléphone')}<input value={phone} onChange={event => setPhone(event.target.value)} type="tel" autoComplete="tel" autoFocus placeholder="06 00 00 00 00" required readOnly={requested || busy} /></label>
    {requested && <label>{t('Code à six chiffres')}<input className="field-otp" autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value)} /></label>}
    {error && <p role="alert" className="field-error">{error}</p>}
    <button disabled={busy}>{busy ? t('Un instant…') : requested ? t('Se connecter') : t('Recevoir un code')}</button>
    {requested && <button type="button" className="secondary" disabled={busy} onClick={() => {setRequested(false);setCode('');setError('');}}>{t('Changer le numéro ou renvoyer le code')}</button>}
  </form>;
}
