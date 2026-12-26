import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { useMutation } from '../live';

type Data = {
  cohorts: { month: string; installed: number; active: number }[];
  sms: { sent: number; provider_cost_cents: number; pack_revenue_dh: number };
  sponsorships: { id: string; shop: string; days: number; price_dh: number; reference: string; ends_at: string }[];
};
export function AdminGrowth() {
  const [data, setData] = useState<Data | null>(null);
  const mutation = useMutation();
  const load = async () => setData(await api<Data>('/admin/growth'));
  useEffect(() => { void mutation.run(load); }, []);
  function sponsor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, fields = new FormData(form);
    void mutation.run(async () => {
      await api('/admin/sponsorships', { shop: fields.get('shop'), days: Number(fields.get('days')), priceDh: Number(fields.get('priceDh')), reference: fields.get('reference') });
      form.reset();
      await load();
    });
  }
  return <div className="field-stack">
    <form className="field-card field-form" onSubmit={sponsor}>
      <h2>Mise en avant payée hors ligne</h2>
      <div className="field-form-grid">
        <label>Identifiant du commerce<input name="shop" required /></label>
        <label>Durée (jours)<input name="days" type="number" min={1} max={366} defaultValue={30} required /></label>
        <label>Montant encaissé (DH)<input name="priceDh" type="number" min={0} required /></label>
        <label>Référence de paiement<input name="reference" required maxLength={100} /></label>
      </div>
      {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
      <div><button disabled={mutation.busy}>Activer</button></div>
      {data?.sponsorships.map(item => <p key={item.id} className="field-meta-line">{item.shop} · {item.days} j · {item.price_dh} DH · {item.reference} · jusqu’au {new Date(item.ends_at).toLocaleDateString('fr-MA')}</p>)}
    </form>
    {data && <section className="field-card field-stack">
      <h2>Cohortes et marge</h2>
      <p className="field-muted field-meta-line">Installé : commerce réel créé. Actif : au moins un ticket sur 30 jours. Démonstrations exclues.</p>
      {data.cohorts.map(row => <p key={row.month} className="field-meta-line field-tabular">{row.month} · {row.installed} installés · {row.active} actifs</p>)}
      <p className="field-meta-line field-tabular">SMS envoyés : {data.sms.sent} · Coût fournisseur enregistré : {(data.sms.provider_cost_cents / 100).toFixed(2)} DH · Packs encaissés : {data.sms.pack_revenue_dh} DH</p>
    </section>}
  </div>;
}
