import { useState } from 'react';
import type { Slot } from './types';
import { api } from './api';
import { useMutation } from './live';
import { t } from './lang';

export const slotLabel = (value: string) => new Date(value).toLocaleString('fr-MA', { timeZone: 'Africa/Casablanca', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Choix d’un créneau libre : propose à un client, ou déplace une réservation. */
export function SlotPicker({ slotsPath, postPath, open, submit, onDone }: {
  slotsPath: string; postPath: string; open: string; submit: string; onDone?: () => unknown;
}) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [value, setValue] = useState('');
  const mutation = useMutation();
  return <div className="field-stack-tight">
    {!slots ? <div><button type="button" className="secondary" disabled={mutation.busy}
      onClick={() => void mutation.run(async () => setSlots((await api<{ slots: Slot[] }>(slotsPath)).slots))}>{open}</button></div>
      : <form className="field-row" onSubmit={event => { event.preventDefault(); void mutation.run(async () => { await api(postPath, { slot: value }); setSlots(null); setValue(''); await onDone?.(); }); }}>
        <label>{t('Nouveau créneau')}<select required value={value} onChange={event => setValue(event.target.value)}>
          <option value="">{slots.length ? t('Choisir') : t('Aucun créneau libre')}</option>
          {[...new Set(slots.map(slot => slot.starts_at))].map(start => <option key={start} value={start}>{slotLabel(start)}</option>)}
        </select></label>
        <button disabled={mutation.busy || !value}>{submit}</button>
        <button type="button" className="secondary" onClick={() => setSlots(null)}>{t('Fermer')}</button>
      </form>}
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
  </div>;
}
