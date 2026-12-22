import { useState } from 'react';

type DemoTab = 'nouba' | 'wajed' | 'avis';
type DemoQueueStatus = 'route' | 'present' | 'called' | 'active' | 'done';
type DemoWajedStatus = 'deposited' | 'active' | 'soon' | 'ready' | 'picked_up';

type DemoTicket = {
  id: number;
  name: string;
  service: string;
  minutes: number;
  status: DemoQueueStatus;
};

const initialQueue: DemoTicket[] = [
  { id: 1, name: 'Amine', service: 'Coupe', minutes: 25, status: 'active' },
  { id: 2, name: 'Sara', service: 'Barbe', minutes: 15, status: 'present' },
  { id: 3, name: 'Karim', service: 'Coupe et barbe', minutes: 35, status: 'route' },
];

const queueStatusLabel: Record<DemoQueueStatus, string> = {
  route: 'En route',
  present: 'Présent',
  called: 'Appelé',
  active: 'En cours',
  done: 'Terminé',
};

const wajedStatusLabel: Record<DemoWajedStatus, string> = {
  deposited: 'Déposé',
  active: 'En cours',
  soon: 'Bientôt prêt',
  ready: 'Véhicule prêt',
  picked_up: 'Récupéré',
};

function NoubaSandbox() {
  const [queue, setQueue] = useState<DemoTicket[]>(initialQueue);
  const [nextName, setNextName] = useState('');
  const [counter, setCounter] = useState(4);

  const open = queue.filter((t) => t.status !== 'done');
  const active = open.find((t) => t.status === 'active');
  const called = open.find((t) => t.status === 'called');
  const nextPresent = open.find((t) => t.status === 'present');
  const waitingCount = open.filter((t) => t.status !== 'active').length;
  const estLow = Math.max(0, Math.round(open.slice(0, -1).reduce((sum, t) => sum + t.minutes, 0) * 0.8));
  const estHigh = Math.max(estLow, Math.round(open.slice(0, -1).reduce((sum, t) => sum + t.minutes, 0) * 1.25));

  function addVisitor() {
    const label = nextName.trim() || `Client ${counter}`;
    setQueue((rows) => [...rows, { id: counter, name: label, service: 'Coupe', minutes: 25, status: 'present' }]);
    setCounter((n) => n + 1);
    setNextName('');
  }

  function advance() {
    if (active) {
      setQueue((rows) => rows.map((t) => (t.id === active.id ? { ...t, status: 'done' } : t)));
      return;
    }
    if (called) {
      setQueue((rows) => rows.map((t) => (t.id === called.id ? { ...t, status: 'active' } : t)));
      return;
    }
    if (nextPresent) {
      setQueue((rows) => rows.map((t) => (t.id === nextPresent.id ? { ...t, status: 'called' } : t)));
    }
  }

  function togglePresence(id: number) {
    setQueue((rows) =>
      rows.map((t) => {
        if (t.id !== id) return t;
        if (t.status === 'route') return { ...t, status: 'present' };
        if (t.status === 'present') return { ...t, status: 'route' };
        return t;
      }),
    );
  }

  const primaryCta = active
    ? `Terminer ${active.name}`
    : called
      ? `Démarrer ${called.name}`
      : nextPresent
        ? `Appeler ${nextPresent.name}`
        : 'Aucun présent à appeler';

  return (
    <div className="field-stack">
      <div className="field-demo-summary">
        <p className="field-tabular">
          <strong>{waitingCount}</strong> en attente · Estimation nouveau client :{' '}
          <strong>{waitingCount ? `${estLow} à ${estHigh} min` : 'Passage immédiat'}</strong>
        </p>
        <div className="field-row">
          <button type="button" disabled={!active && !called && !nextPresent} onClick={advance}>
            {primaryCta}
          </button>
          <button type="button" className="secondary" onClick={() => { setQueue(initialQueue); setCounter(4); }}>
            Réinitialiser
          </button>
        </div>
      </div>

      <div className="field-stack-tight">
        {open.length === 0 && <p className="field-muted">La file de simulation est vide. Ajoutez un visiteur ci-dessous.</p>}
        {open.map((ticket, index) => (
          <div className="field-divider field-row-between" key={ticket.id}>
            <div className="field-stack-tight">
              <div className="field-status-line">
                <strong className="field-tabular">#{index + 1} · {ticket.name}</strong>
                <span className="field-badge">{queueStatusLabel[ticket.status]}</span>
              </div>
              <span className="field-muted field-meta-line field-tabular">{ticket.service} · {ticket.minutes} min</span>
            </div>
            {(ticket.status === 'route' || ticket.status === 'present') && (
              <button type="button" className="secondary" onClick={() => togglePresence(ticket.id)}>
                {ticket.status === 'route' ? 'Marquer présent' : 'Passer en route'}
              </button>
            )}
          </div>
        ))}
      </div>

      <form
        className="field-demo-add"
        onSubmit={(event) => {
          event.preventDefault();
          addVisitor();
        }}
      >
        <label htmlFor="demo-nouba-name" className="field-sr-only">Prénom du visiteur de simulation</label>
        <input
          id="demo-nouba-name"
          placeholder="Ajouter un prénom (simulation)"
          maxLength={24}
          value={nextName}
          onChange={(event) => setNextName(event.target.value)}
        />
        <button type="submit" className="secondary">Prendre un tour (Daba)</button>
      </form>
    </div>
  );
}

function WajedSandbox() {
  const [status, setStatus] = useState<DemoWajedStatus>('deposited');
  const [pickupCode, setPickupCode] = useState('482915');
  const [inputCode, setInputCode] = useState('');
  const [message, setMessage] = useState('');

  function setStep(next: DemoWajedStatus) {
    setStatus(next);
    setMessage('');
    if (next === 'ready') {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      setPickupCode(code);
      setInputCode('');
    }
  }

  function verifyCode() {
    if (inputCode.trim() === pickupCode) {
      setStatus('picked_up');
      setMessage('Code validé : dépôt remis au client et code invalidé.');
    } else {
      setMessage('Code incorrect. Le dépôt reste protégé.');
    }
  }

  return (
    <div className="field-stack">
      <div className="field-row-between">
        <div className="field-stack-tight">
          <div className="field-status-line">
            <strong>Lavage complet · Plaque démo</strong>
            <span className="field-badge">{wajedStatusLabel[status]}</span>
          </div>
          <p className="field-muted field-meta-line">Suivi client et validation de retrait sur le même ticket.</p>
        </div>
        <button type="button" className="secondary" onClick={() => { setStatus('deposited'); setMessage(''); setInputCode(''); }}>
          Recommencer
        </button>
      </div>

      <div className="field-row">
        {status === 'deposited' && <button type="button" onClick={() => setStep('active')}>Démarrer le lavage</button>}
        {status === 'active' && <button type="button" onClick={() => setStep('soon')}>Marquer bientôt prêt</button>}
        {(status === 'active' || status === 'soon') && <button type="button" onClick={() => setStep('ready')}>Notifier : Véhicule prêt</button>}
      </div>

      {status === 'ready' && (
        <div className="field-inline-form field-stack">
          <p className="field-meta-line">
            Code privé affiché côté client : <strong className="field-tabular field-demo-code">{pickupCode}</strong>
          </p>
          <form
            className="field-demo-add"
            onSubmit={(event) => {
              event.preventDefault();
              verifyCode();
            }}
          >
            <label htmlFor="demo-wajed-code" className="field-sr-only">Code de retrait</label>
            <input
              id="demo-wajed-code"
              inputMode="numeric"
              maxLength={6}
              placeholder="Saisir les 6 chiffres"
              value={inputCode}
              onChange={(event) => setInputCode(event.target.value)}
            />
            <button type="submit">Valider le retrait</button>
          </form>
        </div>
      )}

      {message && (
        <p role="status" className={status === 'picked_up' ? 'field-status-ok' : 'field-error'}>
          {message}
        </p>
      )}
    </div>
  );
}

function AvisSandbox() {
  const [choice, setChoice] = useState<'none' | 'google' | 'private' | 'sent'>('none');
  const [note, setNote] = useState('');

  return (
    <div className="field-stack">
      <div className="field-stack-tight">
        <h3>Kif jatak l’expérience ?</h3>
        <p className="field-muted field-meta-line">
          Présentation neutre : les deux choix ont exactement la même place, sans filtre de note ni incitation.
        </p>
      </div>

      <div className="field-review-options">
        <button type="button" onClick={() => setChoice('google')}>
          Donner mon avis sur Google
        </button>
        <button type="button" className="secondary" onClick={() => setChoice('private')}>
          Signaler un problème au commerce
        </button>
      </div>

      {choice === 'google' && (
        <p role="status" className="field-inline-form field-meta-line">
          Simulation : le client est redirigé vers votre fiche Google officielle (clic mesuré, avis jamais présumé publié).
        </p>
      )}

      {choice === 'private' && (
        <form
          className="field-inline-form field-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim()) setChoice('sent');
          }}
        >
          <label>
            Votre retour privé (simulation)
            <textarea
              required
              maxLength={240}
              placeholder="Ex. Un peu d’attente au comptoir"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="field-row">
            <button type="submit">Envoyer au commerce</button>
            <button type="button" className="secondary" onClick={() => setChoice('none')}>Fermer</button>
          </div>
        </form>
      )}

      {choice === 'sent' && (
        <p role="status" className="field-status-ok">
          Simulation : retour transmis au responsable du commerce. Le lien Google reste toujours accessible.
        </p>
      )}
    </div>
  );
}

export function InteractiveDemos() {
  const [active, setActive] = useState<DemoTab>('nouba');
  return (
    <div className="field-card field-stack">
      <div className="field-row-between">
        <div>
          <p className="field-kicker">Simulation locale interactive</p>
          <h2 id="demos-heading">Testez les 3 modules sans compte</h2>
        </div>
        <p className="field-muted field-meta-line">Aucune donnée réelle n’est envoyée.</p>
      </div>

      <div className="field-tabs" role="tablist" aria-label="Choisir une démonstration">
        <button type="button" role="tab" aria-selected={active === 'nouba'} className={active === 'nouba' ? '' : 'secondary'} onClick={() => setActive('nouba')}>
          Nouba · File
        </button>
        <button type="button" role="tab" aria-selected={active === 'wajed'} className={active === 'wajed' ? '' : 'secondary'} onClick={() => setActive('wajed')}>
          Wajed · Dépôt
        </button>
        <button type="button" role="tab" aria-selected={active === 'avis'} className={active === 'avis' ? '' : 'secondary'} onClick={() => setActive('avis')}>
          Avis Daba · Avis
        </button>
      </div>

      <div role="tabpanel" className="field-demo-panel">
        {active === 'nouba' && <NoubaSandbox />}
        {active === 'wajed' && <WajedSandbox />}
        {active === 'avis' && <AvisSandbox />}
      </div>
    </div>
  );
}
