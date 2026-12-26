import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { useMutation } from '../live';
import { t } from '../lang';
import { slotLabel } from '../SlotPicker';

type Intervals = [string, string][];
type Schedule = { week?: Record<string, Intervals>; exceptions?: Record<string, Intervals> };
type Entry = { id: string; name: string; archived: boolean; schedule?: Schedule };
type Catalog = { resources: Entry[]; services: Entry[] };
const dayNames = [t('Dimanche'), t('Lundi'), t('Mardi'), t('Mercredi'), t('Jeudi'), t('Vendredi'), t('Samedi')];
const format = (intervals?: Intervals) => intervals?.map(([from, to]) => from + '-' + to).join(', ');
/** « 09:00-12:00, 14:00-18:00 » → intervalles ; « fermé » → aucun. */
function parse(text: string): Intervals {
  if (/^ferm/i.test(text)) return [];
  return text.split(',').map(part => {
    const match = /^\s*(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})\s*$/.exec(part);
    if (!match) throw new Error(t('Format attendu : 09:00-12:00, 14:00-18:00 ou fermé.'));
    return [match[1], match[2]];
  });
}

function ScheduleForm({ path, resource, onSaved }: { path: string; resource: Entry; onSaved: () => Promise<void> }) {
  const [conflicts, setConflicts] = useState<{ starts_at: string; name: string }[] | null>(null);
  const mutation = useMutation();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void mutation.run(async () => {
      const week: Record<string, Intervals> = {};
      dayNames.forEach((_, day) => { const text = String(fields.get('day' + day) ?? '').trim(); if (text) week[day] = parse(text); });
      const exceptions: Record<string, Intervals> = {};
      for (const line of String(fields.get('exceptions') ?? '').split('\n').filter(item => item.trim())) {
        const [date, ...rest] = line.trim().split(/\s+/);
        exceptions[date] = parse(rest.join(' '));
      }
      setConflicts((await api<{ conflicts: { starts_at: string; name: string }[] }>(path + '/resources/' + resource.id + '/schedule', { week, exceptions })).conflicts);
      await onSaved();
    });
  }
  return <form className="field-form field-inline-form" onSubmit={submit}>
    <p className="field-muted field-meta-line">{t('Case vide : horaires du commerce. Une pause s’écrit avec deux plages.')}</p>
    <div className="field-form-grid">
      {dayNames.map((name, day) => <label key={day}>{t(name)}
        <input name={'day' + day} placeholder="09:00-12:00, 14:00-18:00" defaultValue={resource.schedule?.week?.[day]?.length === 0 ? 'fermé' : format(resource.schedule?.week?.[day])} /></label>)}
    </div>
    <label>{t('Exceptions, une par ligne : 2027-01-11 fermé')}
      <textarea name="exceptions" rows={3} defaultValue={Object.entries(resource.schedule?.exceptions ?? {}).map(([date, intervals]) => date + ' ' + (intervals.length ? format(intervals) : 'fermé')).join('\n')} /></label>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    {conflicts && <p role="status" className={conflicts.length ? 'field-error' : 'field-muted'}>
      {conflicts.length ? t('Enregistré. Réservations hors planning, à déplacer : {list}', { list: conflicts.map(item => item.name + ' · ' + slotLabel(item.starts_at)).join(' ; ') }) : t('Planning enregistré.')}
    </p>}
    <div><button disabled={mutation.busy}>{t('Enregistrer le planning')}</button></div>
  </form>;
}

export function CatalogAdmin({ slug, refresh }: { slug: string; refresh: () => Promise<void> }) {
  const path = '/pro/' + slug;
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const mutation = useMutation();
  const load = async () => setCatalog(await api<Catalog>(path + '/catalog'));
  useEffect(() => { void mutation.run(load); }, [slug]);
  const saved = async () => { await Promise.all([load(), refresh()]); };
  const archive = (kind: 'resource' | 'service', entry: Entry) => void mutation.run(async () => {
    await api(path + '/catalog/archive', { kind, id: entry.id, archived: !entry.archived });
    await saved();
  });
  return <section className="field-card field-stack">
    <h2>{t('Plannings et archives')}</h2>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    {(['resource', 'service'] as const).map(kind => <div key={kind} className="field-stack-tight">
      <h3>{kind === 'resource' ? t('Postes et employés') : t('Prestations')}</h3>
      {(kind === 'resource' ? catalog?.resources : catalog?.services)?.map(entry => <div key={entry.id} className="field-stack-tight">
        <div className="field-row-between">
          <span className={entry.archived ? 'field-muted' : ''}>{entry.name}{entry.archived ? ' · ' + t('Archivé') : ''}</span>
          <button type="button" className="secondary" disabled={mutation.busy} onClick={() => archive(kind, entry)}>{entry.archived ? t('Réactiver') : t('Archiver')}</button>
        </div>
        {kind === 'resource' && !entry.archived && <details><summary>{t('Horaires')}</summary><ScheduleForm path={path} resource={entry} onSaved={saved} /></details>}
      </div>)}
    </div>)}
  </section>;
}
