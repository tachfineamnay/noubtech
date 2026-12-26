import { useState } from 'react';
import { api } from '../api';
import { useMutation } from '../live';
import { t } from '../lang';

type Entry = { id: string; name: string; phone?: string; phone_masked: string; consent: boolean };
type Result = { notified: number; sms: number; manual: { name: string; whatsapp?: string }[] };

export function WaitlistPanel({ path }: { path: string }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [count, setCount] = useState(1);
  const [result, setResult] = useState<Result | null>(null);
  const mutation = useMutation();
  const load = async () => setEntries((await api<{ entries: Entry[] }>(path + '/waitlist')).entries);
  return <details onToggle={event => { if (event.currentTarget.open) void mutation.run(load); }}>
    <summary>{t('Liste d’attente')}</summary>
    <div className="field-stack-tight">
      {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
      {entries && !entries.length && <p className="field-muted field-meta-line">{t('Personne en attente.')}</p>}
      {entries?.map((entry, index) => <p key={entry.id} className="field-meta-line">{index + 1}. {entry.name} · <bdi>{entry.phone ?? entry.phone_masked}</bdi></p>)}
      {!!entries?.length && <form className="field-row" onSubmit={event => {
        event.preventDefault();
        void mutation.run(async () => { setResult(await api<Result>(path + '/waitlist/notify', { count })); await load(); });
      }}>
        <label>{t('Nombre à prévenir')}<input type="number" min={1} max={50} value={count} onChange={event => setCount(Number(event.target.value))} /></label>
        <button disabled={mutation.busy}>{t('Prévenir les suivants')}</button>
      </form>}
      {result && <div role="status" className="field-stack-tight">
        <p className="field-meta-line">{t('{count} prévenus, dont {sms} par SMS.', { count: result.notified, sms: result.sms })}</p>
        {result.manual.map((item, index) => item.whatsapp
          ? <a key={index} className="field-button secondary" href={item.whatsapp}>{t('WhatsApp à {name}', { name: item.name })}</a>
          : <p key={index} className="field-meta-line">{t('À prévenir de vive voix : {name}', { name: item.name })}</p>)}
      </div>}
    </div>
  </details>;
}
