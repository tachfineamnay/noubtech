import { useEffect, useState } from 'react';
import { ApiError, api } from '../api';
import { useMutation } from '../live';

type Data = {
  zones: { city: string; district: string; shops: number; active: number; premium: number; open: boolean }[];
  threshold: { active: number; premium: number };
  requests: { id: string; city: string; district: string; query: string; phone: string | null; created_at: string }[];
};
export function AdminQrib() {
  const [data, setData] = useState<Data | null>(null);
  const [pending, setPending] = useState('');
  const mutation = useMutation();
  const load = async () => setData(await api<Data>('/admin/qrib'));
  useEffect(() => { void mutation.run(load); }, []);
  const set = (city: string, district: string, open: boolean, force = false) => void mutation.run(async () => {
    try {
      await api('/admin/qrib/zones', { city, district, open, force });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'LOW_DENSITY') setPending(city + '|' + district);
      throw error;
    }
    setPending('');
    await load();
  });
  return <div className="field-stack">
    <section className="field-card field-stack">
      <h2>Zones Qrib</h2>
      {data && <p className="field-muted">Seuil conseillé : {data.threshold.active} commerces actifs, ou {data.threshold.premium} premium très actifs.</p>}
      {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
      {data && !data.zones.length && <p className="field-muted">Aucun commerce visible dans Qrib.</p>}
      {data?.zones.map(zone => <div key={zone.city + zone.district} className="field-row-between">
        <span>{zone.district} · {zone.city} — {zone.shops} inscrits, {zone.active} actifs, {zone.premium} premium très actifs</span>
        {zone.open ? <button type="button" className="secondary" disabled={mutation.busy} onClick={() => set(zone.city, zone.district, false)}>Fermer la zone</button>
          : pending === zone.city + '|' + zone.district ? <button type="button" disabled={mutation.busy} onClick={() => set(zone.city, zone.district, true, true)}>Ouvrir malgré tout</button>
          : <button type="button" disabled={mutation.busy} onClick={() => set(zone.city, zone.district, true)}>Ouvrir la zone</button>}
      </div>)}
    </section>
    <section className="field-card field-stack">
      <h2>Demandes sans résultat</h2>
      {data && !data.requests.length && <p className="field-muted">Aucune demande.</p>}
      {data?.requests.map(item => <p key={item.id} className="field-meta-line"><strong>{item.query}</strong> · {item.district}, {item.city} · {new Date(item.created_at).toLocaleDateString('fr-MA')}{item.phone && <> · <a href={'tel:' + item.phone}>{item.phone}</a></>}</p>)}
    </section>
  </div>;
}
