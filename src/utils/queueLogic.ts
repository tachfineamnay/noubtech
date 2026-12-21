import type {
  Chair,
  DemoState,
  JournalEntry,
  Member,
  MetierPreset,
  Perms,
  Person,
  PersonStatus,
  RoleModel,
  ShopProfile,
  SmsPack,
} from '../types';

export const STORAGE_KEY = 'noubtech_demo_state_v1';
export const CLIENT_CHAIR_ID = 'chaise1';

export const LOGO_URL = '/assets/aistudio/ae230055117cd01d-img-u7540878738995245355-1_23a0d37d.png';
export const QR_URL = '/assets/aistudio/b369a8e782877e40-noubtech_qr_yassine_cb174208.png';

export const METIER_PRESETS: MetierPreset[] = [
  {
    name: 'Barbier',
    resourceLabel: 'Chaise',
    duree: 25,
    heureDebut: '10h',
    heureFin: '21h',
    tranche: '1 heure',
    services: ['Coupe', 'Barbe', 'Dégradé', 'Rasage'],
    headlineDarija: 'Ma tb9ach tsenna',
  },
  {
    name: 'Coiffure',
    resourceLabel: 'Poste',
    duree: 40,
    heureDebut: '10h',
    heureFin: '20h',
    tranche: '1 heure',
    services: ['Brushing', 'Coupe', 'Soin', 'Couleur'],
    headlineDarija: 'Chouf ch7al ba9i 9oddamk',
  },
  {
    name: 'Lavage auto',
    resourceLabel: 'Box',
    duree: 30,
    heureDebut: '9h',
    heureFin: '20h',
    tranche: '1 heure',
    services: ['Lavage ext.', 'Complet', 'Intérieur', 'Lustrage'],
    headlineDarija: 'Melli twejed ngoulo lik',
  },
  {
    name: 'Garage',
    resourceLabel: 'Pont',
    duree: 40,
    heureDebut: '9h',
    heureFin: '19h',
    tranche: '2 heures',
    services: ['Vidange', 'Diagnostic', 'Freins', 'Pneus'],
    headlineDarija: 'Siyartek mtab3a b direct',
  },
  {
    name: 'Réparation téléphone',
    resourceLabel: 'Atelier',
    duree: 30,
    heureDebut: '10h',
    heureFin: '21h',
    tranche: '1 heure',
    services: ['Écran', 'Batterie', 'Charge', 'Diagnostic'],
    headlineDarija: 'SMS melli ykoun wajed',
  },
  {
    name: 'Dentiste',
    resourceLabel: 'Cabinet',
    duree: 30,
    heureDebut: '9h',
    heureFin: '19h',
    tranche: '30 minutes',
    services: ['Consultation', 'Détartrage', 'Contrôle', 'Urgence'],
    headlineDarija: 'Bla intidar f salle',
  },
  {
    name: 'Kiné',
    resourceLabel: 'Cabine',
    duree: 30,
    heureDebut: '9h',
    heureFin: '19h',
    tranche: '1 heure',
    services: ['Séance', 'Bilan', 'Massage', 'Rééducation'],
    headlineDarija: 'Khoud noubtek b rraha',
  },
  {
    name: 'Labo',
    resourceLabel: 'Guichet',
    duree: 15,
    heureDebut: '8h',
    heureFin: '17h',
    tranche: '30 minutes',
    services: ['Prélèvement', 'Bilan', 'Résultats', 'Urgence'],
    headlineDarija: 'Guichet bla zham',
  },
];

export const SMS_PACKS: SmsPack[] = [
  {
    id: 'pack-100',
    credits: 100,
    priceDh: 99,
    label: '100 SMS',
    subtitle: 'Pour démarrer en douceur',
  },
  {
    id: 'pack-300',
    credits: 300,
    priceDh: 249,
    label: '300 SMS',
    subtitle: 'Le plus choisi par les salons',
    popular: true,
  },
  {
    id: 'pack-1000',
    credits: 1000,
    priceDh: 699,
    label: '1 000 SMS',
    subtitle: 'Pour labos et gros volumes',
  },
];

export const ROLE_LABEL: Record<RoleModel, string> = {
  proprietaire: 'Propriétaire',
  gerant: 'Gérant',
  secretaire: 'Secrétaire',
  employe: 'Employé',
  lecture: 'Lecture seule',
};

export const ROLE_SUMMARY: Record<RoleModel, string> = {
  proprietaire: 'Accès complet, équipe, SMS et journal',
  gerant: 'File complète, réservations et invitations',
  secretaire: 'File complète, numéros masqués, pause',
  employe: 'Uniquement sa ressource, Suivant et Absent',
  lecture: 'Écran salle d’attente, aucun bouton d’action',
};

export const PRIORITY_MOTIFS = [
  'Urgence',
  'Réservation tranche',
  'Client âgé / PMR',
  'Retard rattrapé',
];

export function defaultPerms(role: RoleModel): Perms {
  switch (role) {
    case 'proprietaire':
    case 'gerant':
      return { voirNumeros: true, pause: true, reservations: true, priorite: true };
    case 'secretaire':
      return { voirNumeros: false, pause: true, reservations: true, priorite: false };
    default:
      return { voirNumeros: false, pause: false, reservations: false, priorite: false };
  }
}

export function getPreset(metier: string): MetierPreset {
  return METIER_PRESETS.find((p) => p.name === metier) ?? METIER_PRESETS[0];
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function slugify(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'salon-yassine';
}

export function shopShortSlug(name: string): string {
  const stripped = name
    .replace(/^(salon|cabinet|garage|labo|atelier|centre)\s+/i, '')
    .trim();
  return slugify(stripped || name);
}

export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'NT';
  return parts
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}

export function waitRange(devant: number, avgDuration = 20): [number, number] {
  if (devant <= 0) return [0, Math.min(10, Math.max(5, Math.round(avgDuration / 2)))];
  const lowStep = Math.max(8, Math.round(avgDuration * 0.45));
  const highStep = Math.max(12, Math.round(avgDuration * 0.72));
  const low = devant * lowStep + 4;
  const high = devant * highStep + 10;
  return [low, Math.max(low + 5, high)];
}

export function ordinal(n: number): string {
  return n <= 1 ? '1er' : `${n}e`;
}

export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.length < 4) return '06 ** ** ** **';
  const prefix = d.startsWith('212') && d.length >= 11 ? `+212 ${d.charAt(3)} ** **` : `${d.slice(0, 2)} ** **`;
  return `${prefix} ${d.slice(-4, -2)} ${d.slice(-2)}`;
}

export function normalizeMoroccanPhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('00212') && digits.length >= 14) {
    return `+212${digits.slice(5)}`;
  }
  if (digits.startsWith('212') && digits.length >= 12) {
    return `+${digits}`;
  }
  if ((digits.startsWith('06') || digits.startsWith('07') || digits.startsWith('05')) && digits.length === 10) {
    return `+212${digits.slice(1)}`;
  }
  return input.trim();
}

export function computeDepartureAdvice(waitLow: number, distanceMinutes: number): {
  minutesUntilLeave: number;
  message: string;
  urgent: boolean;
} {
  const diff = waitLow - distanceMinutes;
  if (diff <= 0) {
    return {
      minutesUntilLeave: 0,
      message: 'Pars daba, ton tour approche !',
      urgent: true,
    };
  }
  return {
    minutesUntilLeave: diff,
    message: `Pars dans environ ${diff} minute${diff > 1 ? 's' : ''}.`,
    urgent: false,
  };
}

export function buildSlots(heureDebut: string, heureFin: string, tranche: string): string[] {
  const start = parseInt(heureDebut, 10) || 10;
  const end = parseInt(heureFin, 10) || 21;
  const stepHours = tranche.includes('2') ? 2 : 1;
  const firstToday = Math.max(start, Math.min(end - stepHours, 18));
  const secondToday = Math.min(end, firstToday + stepHours);
  const thirdToday = Math.min(end, secondToday + stepHours);

  const slots: string[] = [];
  if (firstToday < secondToday) {
    slots.push(`Aujourd'hui ${firstToday}h à ${secondToday}h`);
  }
  if (secondToday < thirdToday) {
    slots.push(`Aujourd'hui ${secondToday}h à ${thirdToday}h`);
  }
  const tomorrowEnd = Math.min(end, start + stepHours);
  slots.push(`Demain ${start}h à ${tomorrowEnd}h`);
  return slots;
}

export function roleLabel(m: Member): string {
  if (m.role === 'employe' && m.resource !== 'Toutes') return `Employé · ${m.resource}`;
  return ROLE_LABEL[m.role];
}

export function formatTimeNow(): string {
  try {
    return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '18:05';
  }
}

export function pushJournal(
  journal: JournalEntry[],
  author: Member | { name: string; role: RoleModel },
  message: string,
  tag?: JournalEntry['tag'],
  motif?: string,
  time = formatTimeNow(),
): JournalEntry[] {
  const entry: JournalEntry = {
    id: uid(),
    time,
    author: author.name,
    role: author.role,
    message,
    tag,
    motif,
  };
  return [entry, ...journal].slice(0, 24);
}

/** SMS rule: trigger exactly once when visitor has strictly 1 person waiting ahead of them. */
export function checkAndTriggerSms(
  chairs: Chair[],
  base: Pick<DemoState, 'visitorId' | 'smsSent' | 'smsVisible' | 'smsRemaining' | 'visitorDone'>,
): {
  smsRemaining: number;
  smsSent: boolean;
  smsVisible: boolean;
  triggered: boolean;
} {
  if (base.visitorId && !base.smsSent && !base.visitorDone) {
    const chair = chairs.find((c) => c.id === CLIENT_CHAIR_ID);
    const waiting = chair ? chair.queue.filter((p) => p.status !== 'en_cours') : [];
    const idx = waiting.findIndex((p) => p.id === base.visitorId);
    if (idx === 1) {
      return {
        smsRemaining: Math.max(0, base.smsRemaining - 1),
        smsSent: true,
        smsVisible: true,
        triggered: true,
      };
    }
  }
  return {
    smsRemaining: base.smsRemaining,
    smsSent: base.smsSent,
    smsVisible: base.smsVisible,
    triggered: false,
  };
}

export function advanceChairQueue(
  state: DemoState,
  chairId: string,
  actor: Member,
  time?: string,
): { next: DemoState; message: string; tone: 'success' | 'info' } {
  const chair = state.chairs.find((c) => c.id === chairId);
  if (!chair) return { next: state, message: 'Ressource introuvable.', tone: 'info' };

  const current = chair.queue.find((p) => p.status === 'en_cours');
  const nextWaiting = chair.queue.filter((p) => p.status !== 'en_cours');
  if (!current && nextWaiting.length === 0) {
    return {
      next: state,
      message: `${chair.label} : file vide, personne à appeler.`,
      tone: 'info',
    };
  }

  const promoted = nextWaiting[0] ?? null;
  const newQueue: Person[] = nextWaiting.map((p, i) =>
    i === 0 ? { ...p, status: 'en_cours' as PersonStatus, since: 0, retarde: false } : p,
  );
  const chairs = state.chairs.map((c) => (c.id === chairId ? { ...c, queue: newQueue } : c));
  const visitorDone = current?.visitor ? true : state.visitorDone;
  const smsVisibleBase = current?.visitor ? false : state.smsVisible;
  const sms = checkAndTriggerSms(chairs, {
    visitorId: state.visitorId,
    smsSent: state.smsSent,
    smsVisible: smsVisibleBase,
    smsRemaining: state.smsRemaining,
    visitorDone,
  });

  let message = promoted
    ? `${chair.label} : au tour de ${promoted.name}.`
    : `${chair.label} : ${current?.name ?? ''} a terminé, file vide.`;
  if (current?.visitor) {
    message = `${current.name} a terminé. Merci !`;
  }
  if (sms.triggered) {
    message += ' Alerte SMS envoyée au client.';
  }

  let journal = pushJournal(
    state.journal,
    actor,
    promoted
      ? `a appelé ${promoted.name} (${chair.label})`
      : `a terminé le passage de ${current?.name ?? 'client'} (${chair.label})`,
    'suivant',
    undefined,
    time,
  );
  if (sms.triggered) {
    journal = pushJournal(
      journal,
      { name: 'Système SMS', role: actor.role },
      `Alerte SMS envoyée à ${state.visitorName || 'client'} (1 personne devant)`,
      'sms',
      undefined,
      time,
    );
  }

  return {
    next: {
      ...state,
      chairs,
      smsRemaining: sms.smsRemaining,
      smsSent: sms.smsSent,
      smsVisible: sms.smsVisible,
      visitorDone,
      lastPassage: 0,
      journal,
    },
    message,
    tone: 'success',
  };
}

export function markFirstWaitingAbsent(
  state: DemoState,
  chairId: string,
  actor: Member,
  time?: string,
): { next: DemoState; message: string; tone: 'warning' | 'info' } {
  const chair = state.chairs.find((c) => c.id === chairId);
  if (!chair) return { next: state, message: 'Ressource introuvable.', tone: 'info' };

  const target = chair.queue.find((p) => p.status !== 'en_cours');
  if (!target) {
    return {
      next: state,
      message: `${chair.label} : personne en attente à marquer absent.`,
      tone: 'info',
    };
  }

  const chairs = state.chairs.map((c) =>
    c.id === chairId ? { ...c, queue: c.queue.filter((p) => p.id !== target.id) } : c,
  );
  const sms = checkAndTriggerSms(chairs, {
    visitorId: state.visitorId,
    smsSent: state.smsSent,
    smsVisible: target.visitor ? false : state.smsVisible,
    smsRemaining: state.smsRemaining,
    visitorDone: state.visitorDone,
  });

  let message = `${target.name} marqué absent (${chair.label}), retiré de la file.`;
  if (sms.triggered) message += ' Alerte SMS envoyée au client.';

  return {
    next: {
      ...state,
      chairs,
      visitorAbsent: target.visitor ? true : state.visitorAbsent,
      smsRemaining: sms.smsRemaining,
      smsSent: sms.smsSent,
      smsVisible: sms.smsVisible,
      journal: pushJournal(
        state.journal,
        actor,
        `a marqué ${target.name} absent (${chair.label})`,
        'absent',
        undefined,
        time,
      ),
    },
    message,
    tone: 'warning',
  };
}

export function forcePriorityInQueue(
  state: DemoState,
  chairId: string,
  personId: string,
  motif: string,
  actor: Member,
  time?: string,
): { next: DemoState; message: string } {
  const chair = state.chairs.find((c) => c.id === chairId);
  if (!chair) return { next: state, message: 'Ressource introuvable.' };
  const target = chair.queue.find((p) => p.id === personId);
  if (!target) return { next: state, message: 'Client introuvable.' };

  const enCours = chair.queue.filter((p) => p.status === 'en_cours');
  const waiting = chair.queue.filter((p) => p.status !== 'en_cours' && p.id !== personId);
  const promotedTarget: Person = { ...target, priorityReason: motif.trim() || 'Priorité' };
  const chairs = state.chairs.map((c) =>
    c.id === chairId ? { ...c, queue: [...enCours, promotedTarget, ...waiting] } : c,
  );
  const sms = checkAndTriggerSms(chairs, {
    visitorId: state.visitorId,
    smsSent: state.smsSent,
    smsVisible: state.smsVisible,
    smsRemaining: state.smsRemaining,
    visitorDone: state.visitorDone,
  });

  return {
    next: {
      ...state,
      chairs,
      smsRemaining: sms.smsRemaining,
      smsSent: sms.smsSent,
      smsVisible: sms.smsVisible,
      journal: pushJournal(
        state.journal,
        actor,
        `a passé ${target.name} en priorité (${chair.label})`,
        'priorite',
        motif.trim() || 'Priorité',
        time,
      ),
    },
    message: `${target.name} passe en tête de la file (${chair.label})${sms.triggered ? ' · Alerte SMS envoyée.' : '.'}`,
  };
}

export function validateManualName(name: string): string | null {
  if (!name.trim()) return 'Écris le prénom du client.';
  if (name.trim().length < 2) return 'Le prénom doit contenir au moins 2 lettres.';
  return null;
}

export function validateTicketForm(name: string): string | null {
  if (!name.trim()) return 'Écris ton prénom bach nakhdou noubtek.';
  if (name.trim().length < 2) return 'Ton prénom doit contenir au moins 2 lettres.';
  return null;
}

export function validateMemberInvite(name: string, phone: string): string | null {
  if (!name.trim()) return "Écris le nom de l'utilisateur.";
  if (phone.replace(/\D/g, '').length < 9) return 'Écris un numéro WhatsApp marocain complet.';
  return null;
}

export function defaultProfile(): ShopProfile {
  return {
    metier: 'Barbier',
    name: 'Salon Yassine',
    quartier: 'Centre-ville',
    whatsapp: '06 61 00 00 00',
    duree: 25,
    heureDebut: '10h',
    heureFin: '21h',
    tranche: '1 heure',
    services: ['Coupe', 'Barbe'],
  };
}

export function seedState(profileOverride?: Partial<ShopProfile>): DemoState {
  const profile = { ...defaultProfile(), ...profileOverride };
  const preset = getPreset(profile.metier);
  const res = preset.resourceLabel;
  return {
    profile,
    chairs: [
      {
        id: 'chaise1',
        label: `${res} 1`,
        barber: 'Yassine',
        queue: [
          {
            id: 'omar',
            name: 'Omar',
            status: 'en_cours',
            service: profile.services[0]?.toLowerCase() ?? 'coupe',
            since: 14,
            phone: '06 61 12 34 56',
          },
          { id: 'youssef', name: 'Youssef', status: 'present', phone: '06 70 12 45 12', source: 'vitrine' },
          { id: 'salim', name: 'Salim', status: 'present', phone: '06 71 88 03 90', source: 'comptoir' },
        ],
      },
      {
        id: 'chaise2',
        label: `${res} 2`,
        barber: 'Mehdi',
        queue: [
          {
            id: 'karim',
            name: 'Karim',
            status: 'en_cours',
            service: profile.services[1]?.toLowerCase() ?? 'barbe',
            since: 9,
            phone: '06 64 55 21 09',
          },
          { id: 'adam', name: 'Adam', status: 'en_route', phone: '06 66 40 21 77', source: 'whatsapp' },
        ],
      },
    ],
    reservations: [
      { id: 'nabil', name: 'Nabil', slot: "Aujourd'hui 18h à 19h", phone: '06 66 14 52 38' },
      { id: 'rami', name: 'Rami', slot: "Aujourd'hui 19h à 20h", phone: '06 67 71 09 84' },
    ],
    members: [
      {
        id: 'm-yassine',
        name: 'Yassine',
        phone: '06 61 00 00 00',
        role: 'proprietaire',
        resource: 'Toutes',
        status: 'Actif',
        perms: defaultPerms('proprietaire'),
      },
      {
        id: 'm-sara',
        name: 'Sara',
        phone: '06 62 00 00 00',
        role: 'secretaire',
        resource: 'Toutes',
        status: 'Actif',
        perms: defaultPerms('secretaire'),
      },
      {
        id: 'm-mehdi',
        name: 'Mehdi',
        phone: '06 63 00 00 00',
        role: 'employe',
        resource: `${res} 2`,
        status: 'Actif',
        perms: defaultPerms('employe'),
      },
      {
        id: 'm-nour',
        name: 'Nour',
        phone: '06 64 00 00 00',
        role: 'secretaire',
        resource: 'Toutes',
        status: 'Invitée',
        perms: defaultPerms('secretaire'),
      },
    ],
    journal: [
      {
        id: 'seed-log-1',
        time: '17:51',
        author: 'Yassine',
        role: 'proprietaire',
        message: `a appelé Omar (${res} 1)`,
        tag: 'suivant',
      },
      {
        id: 'seed-log-2',
        time: '17:46',
        author: 'Sara',
        role: 'secretaire',
        message: 'a confirmé la réservation de Nabil (18h à 19h)',
        tag: 'client',
      },
    ],
    paused: false,
    smsRemaining: 20,
    smsTotalPurchased: 0,
    visitorId: null,
    visitorMode: null,
    visitorSlot: null,
    visitorName: '',
    visitorRetarde: false,
    smsSent: false,
    smsVisible: false,
    visitorDone: false,
    visitorAbsent: false,
    lastPassage: 12,
    whatsappSim: null,
  };
}

export function loadSavedState(): DemoState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    if (!parsed || !Array.isArray(parsed.chairs) || !Array.isArray(parsed.members)) {
      return null;
    }
    const base = seedState();
    return {
      ...base,
      ...parsed,
      profile: { ...base.profile, ...(parsed.profile ?? {}) },
      journal: Array.isArray(parsed.journal) ? parsed.journal : base.journal,
    };
  } catch {
    return null;
  }
}

export function saveState(state: DemoState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage quota failures */
  }
}
