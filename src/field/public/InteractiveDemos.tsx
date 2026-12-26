import { useState } from 'react';
import { t } from '../lang';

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
    const label = nextName.trim() || t('Client {n}', { n: counter });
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
    ? t('Terminer {name}', { name: active.name })
    : called
      ? t('Démarrer {name}', { name: called.name })
      : nextPresent
        ? t('Appeler {name}', { name: nextPresent.name })
        : t('Aucun présent à appeler');

  return (
    <div className="field-stack">
      <div className="field-demo-summary">
        <p className="field-tabular">
          <strong>{waitingCount}</strong>{' '}{t('en attente. Pour un nouveau client :')}{' '}
          <strong>{waitingCount ? t('{low} à {high} min', { low: estLow, high: estHigh }) : t('Passage immédiat')}</strong>
        </p>
        <div className="field-row">
          <button type="button" disabled={!active && !called && !nextPresent} onClick={advance}>
            {primaryCta}
          </button>
          <button type="button" className="secondary" onClick={() => { setQueue(initialQueue); setCounter(4); }}>
            {t('Réinitialiser')}
          </button>
        </div>
      </div>

      <div className="field-stack-tight">
        {open.length === 0 && <p className="field-muted">{t('La file est vide. Ajoutez un client ci-dessous.')}</p>}
        {open.map((ticket, index) => (
          <div className="field-divider field-row-between" key={ticket.id}>
            <div className="field-stack-tight">
              <div className="field-status-line">
                <strong className="field-tabular">{index + 1}. {ticket.name}</strong>
                <span className="field-badge">{t(queueStatusLabel[ticket.status])}</span>
              </div>
              <span className="field-muted field-meta-line field-tabular">{t(ticket.service)} ({ticket.minutes} min)</span>
            </div>
            {(ticket.status === 'route' || ticket.status === 'present') && (
              <button type="button" className="secondary" onClick={() => togglePresence(ticket.id)}>
                {ticket.status === 'route' ? t('Marquer présent') : t('Passer en route')}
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
        <label htmlFor="demo-nouba-name" className="field-sr-only">{t('Prénom du visiteur de simulation')}</label>
        <input
          id="demo-nouba-name"
          placeholder={t('Prénom d’un client')}
          maxLength={24}
          value={nextName}
          onChange={(event) => setNextName(event.target.value)}
        />
        <button type="submit" className="secondary">{t('Ajouter à la file')}</button>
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
      setMessage(t('Code valide. Le véhicule est remis et le code ne marche plus.'));
    } else {
      setMessage(t('Code incorrect. Le véhicule n’est pas remis.'));
    }
  }

  return (
    <div className="field-stack">
      <div className="field-row-between">
        <div className="field-stack-tight">
          <div className="field-status-line">
            <strong>{t('Lavage complet, 12345 A 6')}</strong>
            <span className="field-badge">{t(wajedStatusLabel[status])}</span>
          </div>
          <p className="field-muted field-meta-line">{t('Avancez les étapes, puis saisissez le code du client pour remettre le véhicule.')}</p>
        </div>
        <button type="button" className="secondary" onClick={() => { setStatus('deposited'); setMessage(''); setInputCode(''); }}>
          {t('Recommencer')}
        </button>
      </div>

      <div className="field-row">
        {status === 'deposited' && <button type="button" onClick={() => setStep('active')}>{t('Démarrer le lavage')}</button>}
        {status === 'active' && <button type="button" onClick={() => setStep('soon')}>{t('Marquer bientôt prêt')}</button>}
        {(status === 'active' || status === 'soon') && <button type="button" onClick={() => setStep('ready')}>{t('Véhicule prêt')}</button>}
      </div>

      {status === 'ready' && (
        <div className="field-inline-form field-stack">
          <p className="field-meta-line">
            {t('Code affiché sur le téléphone du client :')}{' '}<strong className="field-tabular field-demo-code">{pickupCode}</strong>
          </p>
          <form
            className="field-demo-add"
            onSubmit={(event) => {
              event.preventDefault();
              verifyCode();
            }}
          >
            <label htmlFor="demo-wajed-code" className="field-sr-only">{t('Code de retrait')}</label>
            <input
              id="demo-wajed-code"
              inputMode="numeric"
              maxLength={6}
              placeholder={t('Saisir les 6 chiffres')}
              value={inputCode}
              onChange={(event) => setInputCode(event.target.value)}
            />
            <button type="submit">{t('Valider le retrait')}</button>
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
        <h3>{t('Kif jatak l’expérience ?')}</h3>
        <p className="field-muted field-meta-line">
          {t('Les deux choix ont la même place, quelle que soit la satisfaction du client.')}
        </p>
      </div>

      <div className="field-review-options">
        <button type="button" onClick={() => setChoice('google')}>
          {t('Donner mon avis sur Google')}
        </button>
        <button type="button" className="secondary" onClick={() => setChoice('private')}>
          {t('Signaler un problème au commerce')}
        </button>
      </div>

      {choice === 'google' && (
        <p role="status" className="field-inline-form field-meta-line">
          {t('Dans l’application, ce bouton ouvre votre fiche Google.')}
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
            {t('Votre retour privé')}
            <textarea
              required
              maxLength={240}
              placeholder={t('Ex. Un peu d’attente au comptoir')}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <div className="field-row">
            <button type="submit">{t('Envoyer au commerce')}</button>
            <button type="button" className="secondary" onClick={() => setChoice('none')}>{t('Fermer')}</button>
          </div>
        </form>
      )}

      {choice === 'sent' && (
        <p role="status" className="field-status-ok">
          {t('Le responsable du commerce reçoit ce message. Le lien Google reste accessible.')}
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
          <h2 id="demos-heading">{t('Essayez les trois modules')}</h2>
          <p className="field-muted">{t('Sans compte. Rien de ce que vous tapez ici n’est envoyé.')}</p>
        </div>
      </div>

      <div className="field-tabs" role="group" aria-label={t('Choisir une démonstration')}>
        <button type="button" aria-pressed={active === 'nouba'} className={active === 'nouba' ? '' : 'secondary'} onClick={() => setActive('nouba')}>
          {t('File d’attente')}
        </button>
        <button type="button" aria-pressed={active === 'wajed'} className={active === 'wajed' ? '' : 'secondary'} onClick={() => setActive('wajed')}>
          {t('Dépôt')}
        </button>
        <button type="button" aria-pressed={active === 'avis'} className={active === 'avis' ? '' : 'secondary'} onClick={() => setActive('avis')}>
          {t('Avis Google')}
        </button>
      </div>

      <div className="field-demo-panel">
        {active === 'nouba' && <NoubaSandbox />}
        {active === 'wajed' && <WajedSandbox />}
        {active === 'avis' && <AvisSandbox />}
      </div>
    </div>
  );
}
