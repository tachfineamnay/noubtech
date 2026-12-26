import { useEffect, useState } from 'react';
import { api } from '../api';
import { useMutation } from '../live';

type Report = { id: string; reason: string; created_at: string; title: string; price_mad: number | null; description: string; slug: string; shop_name: string };
export function Reports() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const mutation = useMutation();
  const load = async () => setReports((await api<{ reports: Report[] }>('/admin/reports')).reports);
  useEffect(() => { void mutation.run(load); }, []);
  const resolve = (id: string, action: 'hide' | 'dismiss') => void mutation.run(async () => {
    await api('/admin/reports/' + id, { action, reason: notes[id] });
    await load();
  });
  return <section className="field-card field-stack">
    <h2>Offres signalées</h2>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    {reports === null ? <p className="field-muted" role="status">Chargement…</p> : !reports.length && <p className="field-muted">Aucun signalement à traiter.</p>}
    {reports?.map(report => <article key={report.id} className="field-inline-form field-stack-tight">
      <strong>{report.title}{report.price_mad !== null ? ` · ${report.price_mad} MAD` : ''}</strong>
      <p className="field-muted field-meta-line">{report.shop_name} · <a href={'/' + report.slug}>voir la page</a></p>
      {report.description && <p className="field-meta-line">{report.description}</p>}
      <p>Signalement : {report.reason}</p>
      <label>Motif de la décision<input maxLength={240} value={notes[report.id] ?? ''} onChange={event => setNotes({ ...notes, [report.id]: event.target.value })} /></label>
      <div className="field-row">
        <button type="button" disabled={mutation.busy || !notes[report.id]?.trim()} onClick={() => resolve(report.id, 'hide')}>Masquer l’offre</button>
        <button type="button" className="secondary" disabled={mutation.busy || !notes[report.id]?.trim()} onClick={() => resolve(report.id, 'dismiss')}>Classer sans suite</button>
      </div>
    </article>)}
  </section>;
}
