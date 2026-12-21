import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  Clock,
  Coffee,
  Copy,
  Eye,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pause,
  Phone,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Scissors,
  Trash2,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import logoUrl from 'container:///mnt/data/src/assets/ae230055117cd01d-img-u7540878738995245355-1.png';
import qrUrl from 'container:///mnt/data/src/assets/b369a8e782877e40-noubtech_qr_yassine.png';

/* ------------------------------------------------------------------ types */

type View = 'onboarding' | 'app';
type Tab = 'file' | 'equipe' | 'client' | 'affiche';
type RoleModel = 'proprietaire' | 'gerant' | 'secretaire' | 'employe' | 'lecture';
type Resource = 'Toutes' | 'Chaise 1' | 'Chaise 2';
type MemberStatus = 'Actif' | 'Invité' | 'Invitée' | 'Suspendu';
type PersonStatus = 'en_cours' | 'present' | 'en_route';

interface Perms {
  voirNumeros: boolean;
  pause: boolean;
  reservations: boolean;
  priorite: boolean;
}

interface Member {
  id: string;
  name: string;
  phone?: string;
  role: RoleModel;
  resource: Resource;
  status: MemberStatus;
  perms: Perms;
}

interface Person {
  id: string;
  name: string;
  status: PersonStatus;
  service?: string;
  since?: number;
  visitor?: boolean;
  retarde?: boolean;
  phone?: string;
}

interface Chair {
  id: string;
  label: string;
  barber: string;
  queue: Person[];
}

interface Reservation {
  id: string;
  name: string;
  slot: string;
  visitor?: boolean;
  phone?: string;
}

interface DemoState {
  chairs: Chair[];
  reservations: Reservation[];
  members: Member[];
  journal: string[];
  paused: boolean;
  smsRemaining: number;
  visitorId: string | null;
  visitorMode: 'daba' | 'menbe3d' | null;
  visitorSlot: string | null;
  visitorName: string;
  visitorRetarde: boolean;
  smsSent: boolean;
  smsVisible: boolean;
  visitorDone: boolean;
  visitorAbsent: boolean;
  lastPassage: number;
  feedback: string;
  whatsappSim: string | null;
}

const SLOTS = ["Aujourd'hui 18h à 19h", "Aujourd'hui 19h à 20h", 'Demain 10h à 11h'];
const METIERS = ['Barbier', 'Coiffure', 'Lavage auto', 'Garage', 'Réparation téléphone', 'Dentiste', 'Kiné', 'Labo'];
const COLLECTION = 'noubtech_demo_v3';
const CLIENT_CHAIR = 'chaise1';

const ROLE_LABEL: Record<RoleModel, string> = {
  proprietaire: 'Propriétaire',
  gerant: 'Gérant',
  secretaire: 'Secrétaire',
  employe: 'Employé',
  lecture: 'Lecture seule',
};

function defaultPerms(role: RoleModel): Perms {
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

function seed(): DemoState {
  return {
    chairs: [
      {
        id: 'chaise1',
        label: 'Chaise 1',
        barber: 'Yassine',
        queue: [
          { id: 'omar', name: 'Omar', status: 'en_cours', service: 'coupe', since: 14, phone: '06 61 12 34 56' },
          { id: 'youssef', name: 'Youssef', status: 'present', phone: '06 70 12 45 12' },
          { id: 'salim', name: 'Salim', status: 'present', phone: '06 71 88 03 90' },
        ],
      },
      {
        id: 'chaise2',
        label: 'Chaise 2',
        barber: 'Mehdi',
        queue: [
          { id: 'karim', name: 'Karim', status: 'en_cours', service: 'barbe', since: 9, phone: '06 64 55 21 09' },
          { id: 'adam', name: 'Adam', status: 'en_route', phone: '06 66 40 21 77' },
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
        resource: 'Chaise 2',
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
    journal: [],
    paused: false,
    smsRemaining: 20,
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
    feedback: '',
    whatsappSim: null,
  };
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function waitRange(devant: number): [number, number] {
  if (devant <= 0) return [0, 10];
  return [devant * 10 + 5, devant * 15 + 10];
}

function ordinal(n: number) {
  return n === 1 ? '1er' : `${n}e`;
}

function maskPhone(phone: string) {
  const d = phone.replace(/\D/g, '');
  if (d.length < 4) return '06 ** ** ** **';
  return `06 ** ** ${d.slice(-4, -2)} ${d.slice(-2)}`;
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}

function roleLabel(m: Member) {
  if (m.role === 'employe' && m.resource !== 'Toutes') return `Employé · ${m.resource}`;
  return ROLE_LABEL[m.role];
}

/* ------------------------------------------------------------------ app */

export default function App() {
  const [view, setView] = useState<View>('onboarding');
  const [tab, setTab] = useState<Tab>('file');
  const [state, setState] = useState<DemoState>(() => seed());
  const [previewId, setPreviewId] = useState<string | null>(null);

  // Onboarding propriétaire (brouillon local)
  const [step, setStep] = useState(1);
  const [metier, setMetier] = useState('Barbier');
  const [shopName, setShopName] = useState('Salon Yassine');
  const [quartier, setQuartier] = useState('Centre-ville');
  const [whatsapp, setWhatsapp] = useState('06 61 00 00 00');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('4826');
  const [duree, setDuree] = useState(25);
  const [heureDebut, setHeureDebut] = useState('10h');
  const [heureFin, setHeureFin] = useState('21h');
  const [tranche, setTranche] = useState('1 heure');
  const [services, setServices] = useState<string[]>(['Coupe', 'Barbe']);
  const [copied, setCopied] = useState(false);
  const linkRef = useRef<HTMLInputElement>(null);

  // Formulaire page client (brouillon local jusqu'au ticket)
  const [choice, setChoice] = useState<'daba' | 'menbe3d'>('daba');
  const [slot, setSlot] = useState(SLOTS[0]);
  const [firstName, setFirstName] = useState('Karim');
  const [phone, setPhone] = useState('');
  const [formError, setFormError] = useState('');
  const [distance, setDistance] = useState<number | null>(null);

  // Ajout manuel + ajout d'utilisateur
  const [manualName, setManualName] = useState('');
  const [manualChair, setManualChair] = useState(CLIENT_CHAIR);
  const [manualError, setManualError] = useState('');
  const [showAddUser, setShowAddUser] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<RoleModel>('secretaire');
  const [newResource, setNewResource] = useState<Resource>('Toutes');
  const [newPerms, setNewPerms] = useState<Perms>(() => defaultPerms('secretaire'));
  const [personalizeOpen, setPersonalizeOpen] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [packNotice, setPackNotice] = useState('');
  const [callNotice, setCallNotice] = useState('');

  const recordIdRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const persistChainRef = useRef<Promise<void>>(Promise.resolve());

  /* ------------------------------------------------ persistence (partagée) */

  function persist(next: DemoState) {
    persistChainRef.current = persistChainRef.current.then(async () => {
      try {
        const res = await fetch('actions', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(
            recordIdRef.current
              ? { action: 'records.replace', args: { collection: COLLECTION, id: recordIdRef.current, value: next } }
              : {
                  action: 'records.create',
                  args: { collection: COLLECTION, value: next, idempotency_key: 'noubtech-demo-v3' },
                },
          ),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json || json.error) return;
        if (json.data && typeof json.data.id === 'string') recordIdRef.current = json.data.id;
      } catch {
        /* aperçu sans backend : la démo continue en mémoire */
      }
    });
  }

  function commit(next: DemoState) {
    dirtyRef.current = true;
    setState(next);
    persist(next);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('actions', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'records.list', args: { collection: COLLECTION, limit: 1 } }),
        });
        const json = await res.json().catch(() => null);
        if (cancelled || !res.ok || !json || json.error) return;
        const records = json.data?.records;
        if (Array.isArray(records) && records.length > 0) {
          recordIdRef.current = records[0].id;
          const v = records[0].value;
          if (!dirtyRef.current && v && Array.isArray(v.chairs) && Array.isArray(v.members)) {
            setState({ ...seed(), ...v });
          }
        } else if (!dirtyRef.current) {
          persist(seed());
        }
      } catch {
        /* backend indisponible en aperçu */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------------------------ membre actif et permissions */

  const owner = state.members.find((m) => m.role === 'proprietaire') ?? state.members[0];
  const previewMember = previewId ? state.members.find((m) => m.id === previewId) ?? null : null;
  const me: Member = previewMember ?? owner;
  const isOwner = me.role === 'proprietaire';
  const canTeam = isOwner || me.role === 'gerant';
  const canAct = me.role !== 'lecture';
  const visibleChairs =
    me.role === 'employe' && me.resource !== 'Toutes'
      ? state.chairs.filter((c) => c.label === me.resource)
      : state.chairs;
  const showPause = canAct && me.perms.pause;
  const showManual = me.role === 'proprietaire' || me.role === 'gerant' || me.role === 'secretaire';
  const showReservations = me.perms.reservations && me.role !== 'employe';
  const effectiveTab: Tab = tab === 'equipe' && !canTeam ? 'file' : tab;

  function log(base: DemoState, entry: string): string[] {
    return [entry, ...base.journal].slice(0, 20);
  }

  /* ------------------------------------------------ faits de file dérivés */

  const clientChair = state.chairs.find((c) => c.id === CLIENT_CHAIR) ?? state.chairs[0];
  const clientWaiting = clientChair.queue.filter((p) => p.status !== 'en_cours');
  const visitorPerson = state.visitorId
    ? clientChair.queue.find((p) => p.id === state.visitorId) ?? null
    : null;
  const visitorWaitingIndex = visitorPerson
    ? clientWaiting.findIndex((p) => p.id === visitorPerson.id)
    : -1;
  const devantVisitor = visitorWaitingIndex >= 0 ? visitorWaitingIndex : 0;
  const devantAll = clientWaiting.length;
  const [waitLow, waitHigh] = waitRange(
    visitorPerson && visitorWaitingIndex >= 0 ? devantVisitor : devantAll,
  );
  const beforeVisitor = visitorWaitingIndex >= 0 ? clientWaiting.slice(0, visitorWaitingIndex) : [];
  const presentDevant = beforeVisitor.filter((p) => p.status === 'present').length;
  const pasArrives = devantVisitor - presentDevant;
  const visitorReservation = state.visitorId
    ? state.reservations.find((r) => r.id === state.visitorId) ?? null
    : null;
  const hasTicket = Boolean(visitorPerson || visitorReservation);

  /* ------------------------------------------------ actions file (signées) */

  /** Simulation SMS : exactement une personne devant le client démo. */
  function smsCheck(chairs: Chair[], base: DemoState) {
    let { smsRemaining, smsSent, smsVisible } = base;
    let extra = '';
    if (base.visitorId && !smsSent && !base.visitorDone) {
      const chair = chairs.find((c) => c.id === CLIENT_CHAIR);
      const idx = chair
        ? chair.queue.filter((p) => p.status !== 'en_cours').findIndex((p) => p.id === base.visitorId)
        : -1;
      if (idx === 1) {
        smsSent = true;
        smsVisible = true;
        smsRemaining = Math.max(0, smsRemaining - 1);
        extra = ' Alerte SMS envoyée au client.';
      }
    }
    return { smsRemaining, smsSent, smsVisible, extra };
  }

  function suivant(chairId: string) {
    const chair = state.chairs.find((c) => c.id === chairId);
    if (!chair) return;
    const current = chair.queue.find((p) => p.status === 'en_cours');
    const nextWaiting = chair.queue.filter((p) => p.status !== 'en_cours');
    if (!current && nextWaiting.length === 0) {
      commit({ ...state, feedback: `${chair.label} : file vide, personne à appeler.` });
      return;
    }
    const promoted = nextWaiting[0] ?? null;
    const newQueue: Person[] = nextWaiting.map((p, i) =>
      i === 0 ? { ...p, status: 'en_cours' as PersonStatus, since: 0, retarde: false } : p,
    );
    const chairs = state.chairs.map((c) => (c.id === chairId ? { ...c, queue: newQueue } : c));
    let visitorDone = state.visitorDone;
    let smsVisible = state.smsVisible;
    let feedback = promoted
      ? `${chair.label} : au tour de ${promoted.name}.`
      : `${chair.label} : ${current?.name ?? ''} a terminé, file vide.`;
    if (current?.visitor) {
      visitorDone = true;
      smsVisible = false;
      feedback = `${current.name} a terminé. Merci !`;
    }
    const sms = smsCheck(chairs, { ...state, visitorDone, smsVisible });
    commit({
      ...state,
      chairs,
      smsRemaining: sms.smsRemaining,
      smsSent: sms.smsSent,
      smsVisible: sms.smsVisible,
      visitorDone,
      lastPassage: 0,
      feedback: feedback + sms.extra,
      journal: log(
        state,
        `${me.name} a cliqué Suivant ${chair.label}${promoted ? ` : au tour de ${promoted.name}` : ''}.`,
      ),
    });
  }

  function absent(chairId: string) {
    const chair = state.chairs.find((c) => c.id === chairId);
    if (!chair) return;
    const target = chair.queue.find((p) => p.status !== 'en_cours');
    if (!target) {
      commit({ ...state, feedback: `${chair.label} : personne en attente à marquer absent.` });
      return;
    }
    const chairs = state.chairs.map((c) =>
      c.id === chairId ? { ...c, queue: c.queue.filter((p) => p.id !== target.id) } : c,
    );
    const base = {
      ...state,
      visitorAbsent: target.visitor ? true : state.visitorAbsent,
      smsVisible: target.visitor ? false : state.smsVisible,
    };
    const sms = smsCheck(chairs, base);
    commit({
      ...base,
      chairs,
      smsRemaining: sms.smsRemaining,
      smsSent: sms.smsSent,
      smsVisible: sms.smsVisible,
      feedback: `${target.name} marqué absent (${chair.label}), retiré de la file.` + sms.extra,
      journal: log(state, `${me.name} a marqué ${target.name} absent (${chair.label}).`),
    });
  }

  function priorite(chairId: string, personId: string) {
    const chair = state.chairs.find((c) => c.id === chairId);
    if (!chair) return;
    const target = chair.queue.find((p) => p.id === personId);
    if (!target) return;
    const enCours = chair.queue.filter((p) => p.status === 'en_cours');
    const waiting = chair.queue.filter((p) => p.status !== 'en_cours' && p.id !== personId);
    const chairs = state.chairs.map((c) =>
      c.id === chairId ? { ...c, queue: [...enCours, target, ...waiting] } : c,
    );
    const sms = smsCheck(chairs, state);
    commit({
      ...state,
      chairs,
      smsRemaining: sms.smsRemaining,
      smsSent: sms.smsSent,
      smsVisible: sms.smsVisible,
      feedback: `${target.name} passe en priorité (${chair.label}).` + sms.extra,
      journal: log(state, `${me.name} a forcé la priorité de ${target.name} (${chair.label}).`),
    });
  }

  function togglePause() {
    commit({
      ...state,
      paused: !state.paused,
      feedback: state.paused ? 'File rouverte.' : 'File mise en pause.',
      journal: log(state, state.paused ? `${me.name} a rouvert la file.` : `${me.name} a mis la file en pause.`),
    });
  }

  function addManual() {
    const name = manualName.trim();
    if (!name) {
      setManualError('Écris le prénom du client.');
      return;
    }
    setManualError('');
    setManualName('');
    const chair = state.chairs.find((c) => c.id === manualChair);
    commit({
      ...state,
      chairs: state.chairs.map((c) =>
        c.id === manualChair
          ? { ...c, queue: [...c.queue, { id: uid(), name, status: 'present' as PersonStatus }] }
          : c,
      ),
      feedback: `${name} ajouté à la ${chair?.label ?? 'file'} (sans téléphone).`,
      journal: log(state, `${me.name} a ajouté ${name} à la ${chair?.label ?? 'file'}.`),
    });
  }

  function resetDemo() {
    const fresh = seed();
    fresh.feedback = 'Démo réinitialisée.';
    setDistance(null);
    setFormError('');
    setManualError('');
    setManualName('');
    setTeamError('');
    setPackNotice('');
    setCallNotice('');
    setPreviewId(null);
    setShowAddUser(false);
    setTab('file');
    commit(fresh);
  }

  /* ------------------------------------------------ actions équipe */

  function chooseNewRole(r: RoleModel) {
    setNewRole(r);
    setNewPerms(defaultPerms(r));
    setNewResource(r === 'employe' ? 'Chaise 2' : 'Toutes');
  }

  function inviteUser() {
    const name = newName.trim();
    const num = newPhone.trim();
    if (!name) {
      setTeamError("Écris le nom de l'utilisateur.");
      return;
    }
    if (num.replace(/\D/g, '').length < 9) {
      setTeamError('Écris un numéro WhatsApp complet.');
      return;
    }
    setTeamError('');
    const member: Member = {
      id: uid(),
      name,
      phone: num,
      role: newRole,
      resource: newResource,
      status: 'Invité',
      perms: newPerms,
    };
    const link = `noubtech.ma/yassine/invite/${uid().slice(0, 6)}`;
    commit({
      ...state,
      members: [...state.members, member],
      whatsappSim: `Salam ${name} ! Salon Yassine t'ajoute comme ${ROLE_LABEL[newRole].toLowerCase()} sur Noubtech.ma. Ouvre ton lien unique ${link}, entre ton code w safi — bla mot de passe.`,
      feedback: `Invitation WhatsApp envoyée à ${name} (${num}).`,
      journal: log(state, `${me.name} a invité ${name} (${ROLE_LABEL[newRole]}).`),
    });
    setNewName('');
    setNewPhone('');
    setShowAddUser(false);
    setPersonalizeOpen(false);
  }

  function acceptInvite(member: Member) {
    commit({
      ...state,
      members: state.members.map((m) => (m.id === member.id ? { ...m, status: 'Actif' as MemberStatus } : m)),
      feedback: `${member.name} a accepté l'invitation, accès actif.`,
      journal: log(state, `${member.name} a accepté l'invitation.`),
    });
  }

  function toggleSuspend(member: Member) {
    const suspend = member.status === 'Actif';
    commit({
      ...state,
      members: state.members.map((m) =>
        m.id === member.id ? { ...m, status: (suspend ? 'Suspendu' : 'Actif') as MemberStatus } : m,
      ),
      feedback: suspend ? `${member.name} suspendu, accès coupé.` : `${member.name} réactivé.`,
      journal: log(state, suspend ? `${me.name} a suspendu ${member.name}.` : `${me.name} a réactivé ${member.name}.`),
    });
  }

  function removeMember(member: Member) {
    commit({
      ...state,
      members: state.members.filter((m) => m.id !== member.id),
      feedback: `${member.name} retiré de l'équipe.`,
      journal: log(state, `${me.name} a retiré ${member.name} de l'équipe.`),
    });
  }

  function voirComme(member: Member) {
    setPreviewId(member.id);
    if (member.role !== 'proprietaire' && member.role !== 'gerant') setTab('file');
    setCallNotice('');
  }

  /* ------------------------------------------------ actions client (dehors, sans compte) */

  function takeTicket() {
    const name = firstName.trim();
    if (!name) {
      setFormError('Écris ton prénom bach nakhdou noubtek.');
      return;
    }
    setFormError('');
    setDistance(null);
    const id = uid();
    const tel = phone.trim() || undefined;
    if (choice === 'daba') {
      commit({
        ...state,
        chairs: state.chairs.map((c) =>
          c.id === CLIENT_CHAIR
            ? { ...c, queue: [...c.queue, { id, name, status: 'en_route' as PersonStatus, visitor: true, phone: tel }] }
            : c,
        ),
        visitorId: id,
        visitorMode: 'daba',
        visitorSlot: null,
        visitorName: name,
        visitorRetarde: false,
        smsSent: false,
        smsVisible: false,
        visitorDone: false,
        visitorAbsent: false,
        feedback: `${name} a pris son tour (daba), chaise 1.`,
        journal: log(state, `${name} (client) a pris son tour daba.`),
      });
    } else {
      commit({
        ...state,
        reservations: [...state.reservations, { id, name, slot, visitor: true, phone: tel }],
        visitorId: id,
        visitorMode: 'menbe3d',
        visitorSlot: slot,
        visitorName: name,
        visitorRetarde: false,
        smsSent: false,
        smsVisible: false,
        visitorDone: false,
        visitorAbsent: false,
        feedback: `${name} a réservé : ${slot}.`,
        journal: log(state, `${name} (client) a réservé ${slot}.`),
      });
    }
  }

  function cancelTicket() {
    commit({
      ...state,
      chairs: state.chairs.map((c) => ({ ...c, queue: c.queue.filter((p) => p.id !== state.visitorId) })),
      reservations: state.reservations.filter((r) => r.id !== state.visitorId),
      visitorId: null,
      visitorMode: null,
      visitorSlot: null,
      visitorRetarde: false,
      smsVisible: false,
      feedback: `${state.visitorName} a annulé son tour.`,
    });
    setDistance(null);
  }

  function jeSuisLa() {
    if (visitorReservation) {
      commit({
        ...state,
        reservations: state.reservations.filter((r) => r.id !== state.visitorId),
        chairs: state.chairs.map((c) =>
          c.id === CLIENT_CHAIR
            ? {
                ...c,
                queue: [
                  ...c.queue,
                  {
                    id: state.visitorId as string,
                    name: state.visitorName,
                    status: 'present' as PersonStatus,
                    visitor: true,
                    phone: visitorReservation.phone,
                  },
                ],
              }
            : c,
        ),
        visitorMode: 'daba',
        visitorSlot: null,
        visitorRetarde: false,
        feedback: `${state.visitorName} est arrivé et rejoint la file.`,
      });
      return;
    }
    commit({
      ...state,
      chairs: state.chairs.map((c) => ({
        ...c,
        queue: c.queue.map((p) =>
          p.id === state.visitorId ? { ...p, status: 'present' as PersonStatus, retarde: false } : p,
        ),
      })),
      visitorRetarde: false,
      feedback: `${state.visitorName} est là, présent au salon.`,
    });
  }

  function jeRetarde() {
    commit({
      ...state,
      chairs: state.chairs.map((c) => ({
        ...c,
        queue: c.queue.map((p) =>
          p.id === state.visitorId ? { ...p, status: 'en_route' as PersonStatus, retarde: true } : p,
        ),
      })),
      visitorRetarde: true,
      feedback: `${state.visitorName} retarde un peu.`,
    });
  }

  function clearVisitorFlags() {
    commit({
      ...state,
      visitorId: null,
      visitorMode: null,
      visitorSlot: null,
      visitorDone: false,
      visitorAbsent: false,
      visitorRetarde: false,
      smsVisible: false,
    });
    setDistance(null);
  }

  /* ------------------------------------------------ éléments partagés */

  const statusBadge = (p: Person) => {
    if (p.status === 'en_cours')
      return <span className="rounded-full bg-[var(--coral-dark)] px-2.5 py-1 text-xs font-bold text-white">En cours</span>;
    if (p.retarde)
      return <span className="rounded-full bg-[var(--amber-soft)] px-2.5 py-1 text-xs font-bold text-[var(--amber)]">Retardé</span>;
    if (p.status === 'present')
      return <span className="rounded-full bg-[var(--success-soft)] px-2.5 py-1 text-xs font-bold text-[var(--success)]">Présent</span>;
    return <span className="rounded-full bg-[var(--blue-soft)] px-2.5 py-1 text-xs font-bold text-[var(--blue)]">En route</span>;
  };

  const memberStatusBadge = (m: Member) => {
    if (m.status === 'Actif')
      return <span className="rounded-full bg-[var(--success-soft)] px-2.5 py-1 text-xs font-bold text-[var(--success)]">Actif</span>;
    if (m.status === 'Suspendu')
      return <span className="rounded-full bg-[var(--lavender)] px-2.5 py-1 text-xs font-bold text-[var(--muted)]">Suspendu</span>;
    return (
      <span className="rounded-full bg-[var(--amber-soft)] px-2.5 py-1 text-xs font-bold text-[var(--amber)]">
        {m.status}
      </span>
    );
  };

  const pausedBanner = state.paused && (
    <div className="flex items-center gap-2 rounded-[20px] bg-[var(--amber-soft)] px-4 py-3 text-sm font-semibold text-[var(--amber)]">
      <Pause className="h-4 w-4 shrink-0" aria-hidden />
      File en pause — le coiffeur reprend bientôt. Ta place est gardée.
    </div>
  );

  const ticketNotches = (
    <>
      <span aria-hidden className="absolute -left-[15px] top-1/2 h-[30px] w-[30px] -translate-y-1/2 rounded-full bg-[var(--page)]" />
      <span aria-hidden className="absolute -right-[15px] top-1/2 h-[30px] w-[30px] -translate-y-1/2 rounded-full bg-[var(--page)]" />
    </>
  );

  const logoCartouche = (sizeClass: string) => (
    <span
      aria-hidden
      className={`${sizeClass} block shrink-0 rounded-2xl bg-white bg-contain bg-center bg-no-repeat px-3 py-2 [background-origin:content-box]`}
      style={{ backgroundImage: `url(${logoUrl})` }}
    />
  );

  const chipClass = (selected: boolean) =>
    `min-h-[48px] rounded-full px-4 py-2 text-sm font-bold transition ${
      selected ? 'bg-[var(--violet)] text-white' : 'bg-[var(--lavender)] text-[var(--violet)]'
    }`;

  const primaryBtn =
    'font-display flex min-h-[60px] w-full items-center justify-center gap-2 rounded-full bg-[var(--coral-dark)] px-5 text-lg font-semibold text-white shadow-lg transition active:scale-[0.99]';

  const inputClass =
    'min-h-[56px] w-full rounded-2xl bg-white px-4 text-lg ring-1 ring-[var(--line)] placeholder:text-[var(--muted)]';

  /* Ligne téléphone selon la permission du membre actif. */
  const phoneLine = (p: { name: string; phone?: string }, dark: boolean) => {
    if (me.perms.voirNumeros) {
      return (
        <span className={`block text-xs font-semibold ${dark ? 'text-white/70' : 'text-[var(--muted)]'}`}>
          {p.phone ?? 'Sans téléphone'}
        </span>
      );
    }
    if ((me.role === 'secretaire' || me.role === 'gerant') && p.phone) {
      return (
        <span className="mt-0.5 flex flex-wrap items-center gap-2">
          <span className={`text-xs font-semibold ${dark ? 'text-white/70' : 'text-[var(--muted)]'}`}>
            {maskPhone(p.phone)}
          </span>
          <button
            type="button"
            onClick={() => setCallNotice(`Appel simulé vers ${p.name} (${maskPhone(p.phone as string)}).`)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-[var(--success-soft)] px-3 py-1 text-xs font-bold text-[var(--success)]"
          >
            <Phone className="h-3.5 w-3.5" aria-hidden /> Appeler
          </button>
        </span>
      );
    }
    return null;
  };

  const feedbackLine = (
    <>
      <p aria-live="polite" className="min-h-[20px] text-center text-sm font-bold text-[var(--success)]">
        {state.feedback}
      </p>
      {callNotice && (
        <p role="status" className="text-center text-sm font-bold text-[var(--blue)]">
          {callNotice}
        </p>
      )}
    </>
  );

  /* ------------------------------------------------ onboarding propriétaire */

  const progressDots = (
    <div className="flex items-center justify-center gap-2" aria-label={`Étape ${step} sur 4`}>
      {[1, 2, 3, 4].map((n) => (
        <span
          key={n}
          aria-hidden
          className={`h-2.5 rounded-full transition-all ${n === step ? 'w-8 bg-[var(--coral)]' : 'w-2.5 bg-[var(--line)]'}`}
        />
      ))}
    </div>
  );

  const enterDemo = () => {
    setPreviewId(null);
    setTab('file');
    setView('app');
  };

  const onboardingScreen = (
    <main className="mx-auto w-full max-w-[520px] px-4 pb-10 pt-5">
      <div className="flex items-center justify-between gap-2">
        {step > 1 ? (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            className="font-display inline-flex min-h-[48px] items-center gap-1.5 rounded-full px-3 text-base font-semibold text-[var(--violet)]"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden /> Retour
          </button>
        ) : (
          <span className="w-[92px]" aria-hidden />
        )}
        {logoCartouche('h-[44px] w-[130px]')}
        <span className="w-[92px]" aria-hidden />
      </div>
      <div className="mt-4">{progressDots}</div>

      {step === 1 && (
        <section className="mt-6">
          <h1 className="font-display text-[clamp(1.9rem,8vw,2.5rem)] font-bold leading-tight text-[var(--violet)]">
            Tu es quoi ?
          </h1>
          <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Métier">
            {METIERS.map((m) => (
              <button key={m} type="button" onClick={() => setMetier(m)} aria-pressed={metier === m} className={chipClass(metier === m)}>
                {m}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setStep(2)} className={`${primaryBtn} mt-8`}>
            Continuer <ArrowRight className="h-6 w-6" aria-hidden />
          </button>
        </section>
      )}

      {step === 2 && (
        <section className="mt-6">
          <h1 className="font-display text-[clamp(1.9rem,8vw,2.5rem)] font-bold leading-tight text-[var(--violet)]">
            Ton commerce
          </h1>
          <div className="mt-5 flex flex-col gap-3">
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-[var(--violet)]">Nom du commerce</span>
              <input value={shopName} onChange={(e) => setShopName(e.target.value)} className={inputClass} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-[var(--violet)]">Quartier</span>
              <input value={quartier} onChange={(e) => setQuartier(e.target.value)} className={inputClass} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-[var(--violet)]">Numéro WhatsApp</span>
              <input
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                className={inputClass}
              />
            </label>
            <p className="text-sm font-bold text-[var(--success)]">Pas d'email, pas de mot de passe.</p>
          </div>
          {!codeSent ? (
            <button type="button" onClick={() => setCodeSent(true)} className={`${primaryBtn} mt-6`}>
              <MessageCircle className="h-6 w-6" aria-hidden /> Recevoir mon code
            </button>
          ) : (
            <div className="mt-6 rounded-[20px] bg-white p-4 ring-1 ring-[var(--line)]">
              <p className="flex items-center gap-2 text-sm font-bold text-[var(--violet)]">
                <MessageCircle className="h-4 w-4 text-[var(--success)]" aria-hidden />
                Code envoyé sur WhatsApp (prérempli en démo)
              </p>
              <label className="mt-3 block">
                <span className="mb-1 block text-sm font-bold text-[var(--violet)]">Code de confirmation</span>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  inputMode="numeric"
                  aria-label="Code de confirmation à 4 chiffres"
                  className={`${inputClass} text-center font-display text-2xl font-bold tracking-[0.5em]`}
                />
              </label>
              <button type="button" onClick={() => setStep(3)} className={`${primaryBtn} mt-4`}>
                Confirmer <Check className="h-6 w-6" aria-hidden />
              </button>
            </div>
          )}
        </section>
      )}

      {step === 3 && (
        <section className="mt-6">
          <h1 className="font-display text-[clamp(1.9rem,8vw,2.5rem)] font-bold leading-tight text-[var(--violet)]">
            On a prérempli pour toi
          </h1>
          <div className="mt-5 flex flex-col gap-5 rounded-[20px] bg-white p-4 ring-1 ring-[var(--line)]">
            <div>
              <p className="text-sm font-bold text-[var(--violet)]">Durée moyenne d'un client</p>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Durée moyenne">
                {[15, 20, 25, 30, 40].map((d) => (
                  <button key={d} type="button" onClick={() => setDuree(d)} aria-pressed={duree === d} className={chipClass(duree === d)}>
                    {d} minutes
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-sm font-bold text-[var(--violet)]">Horaires</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Heure d'ouverture">
                  {['9h', '10h', '11h'].map((h) => (
                    <button key={h} type="button" onClick={() => setHeureDebut(h)} aria-pressed={heureDebut === h} className={chipClass(heureDebut === h)}>
                      {h}
                    </button>
                  ))}
                </div>
                <span className="font-bold text-[var(--muted)]">à</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Heure de fermeture">
                  {['20h', '21h', '22h'].map((h) => (
                    <button key={h} type="button" onClick={() => setHeureFin(h)} aria-pressed={heureFin === h} className={chipClass(heureFin === h)}>
                      {h}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <p className="text-sm font-bold text-[var(--violet)]">Tranches de réservation</p>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Tranches horaires">
                {['30 minutes', '1 heure', '2 heures'].map((t) => (
                  <button key={t} type="button" onClick={() => setTranche(t)} aria-pressed={tranche === t} className={chipClass(tranche === t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-sm font-bold text-[var(--violet)]">Services</p>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Services">
                {['Coupe', 'Barbe', 'Dégradé', 'Rasage'].map((s) => {
                  const on = services.includes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setServices(on ? services.filter((x) => x !== s) : [...services, s])}
                      className={chipClass(on)}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="flex items-center gap-3 text-sm font-semibold text-[var(--muted)]">
              <span className="font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--violet)] text-base font-bold text-white ring-2 ring-[var(--coral)] ring-offset-2 ring-offset-white">
                SY
              </span>
              Logo optionnel, monogramme automatique.
            </p>
          </div>
          <button type="button" onClick={() => setStep(4)} className={`${primaryBtn} mt-6`}>
            C'est bon <ArrowRight className="h-6 w-6" aria-hidden />
          </button>
        </section>
      )}

      {step === 4 && (
        <section className="mt-6">
          <h1 className="font-display text-[clamp(1.9rem,8vw,2.5rem)] font-bold leading-tight text-[var(--violet)]">
            Tu es en ligne !
          </h1>
          <p className="mt-2 text-base font-semibold text-[var(--muted)]">
            {shopName || 'Salon Yassine'} · {metier} · {quartier}
          </p>
          <div className="mt-5 flex gap-2">
            <input
              ref={linkRef}
              readOnly
              value="noubtech.ma/yassine"
              aria-label="Lien de ta file"
              className="font-display min-h-[56px] min-w-0 flex-1 rounded-full bg-white px-4 text-lg font-semibold text-[var(--violet)] ring-1 ring-[var(--line)]"
            />
            <button
              type="button"
              onClick={() => {
                if (linkRef.current) {
                  linkRef.current.select();
                  document.execCommand('copy');
                }
                setCopied(true);
              }}
              className="font-display flex min-h-[56px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--violet)] px-5 text-base font-semibold text-white"
            >
              {copied ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
              {copied ? 'Copié !' : 'Copier'}
            </button>
          </div>
          <div className="mx-auto mt-6 max-w-[300px] rounded-[20px] bg-white p-5 text-center shadow-[0_10px_35px_rgba(46,10,43,0.15)] ring-1 ring-[var(--line)]">
            <img src={logoUrl} alt="Noubtech.ma" className="mx-auto w-full max-w-[180px] object-contain" />
            <p className="font-display mt-3 text-2xl font-bold uppercase leading-tight text-[var(--violet)]">
              Ma tb9ach tsenna
            </p>
            <img src={qrUrl} alt="QR code Salon Yassine — Noubtech.ma" className="mx-auto mt-3 w-full max-w-[200px] object-contain" />
            <p className="mt-2 text-sm font-bold">Scan b telephonek, bla application</p>
            <p className="font-display mt-1 text-lg font-bold text-[var(--violet)]">
              noubtech<span className="text-[var(--coral-dark)]">.ma/yassine</span>
            </p>
          </div>
          <button type="button" onClick={enterDemo} className={`${primaryBtn} mt-6`}>
            Entrer dans mon commerce <ArrowRight className="h-6 w-6" aria-hidden />
          </button>
        </section>
      )}

      <p className="mt-8 text-center">
        <button
          type="button"
          onClick={enterDemo}
          className="min-h-[44px] px-3 text-sm font-semibold text-[var(--muted)] underline underline-offset-4"
        >
          Entrer directement dans la démo
        </button>
      </p>
    </main>
  );

  /* ------------------------------------------------ onglet File */

  const chairCard = (chair: Chair, big: boolean) => {
    const waitingIds = chair.queue.filter((p) => p.status !== 'en_cours').map((p) => p.id);
    return (
      <section
        key={chair.id}
        aria-label={`${chair.label} ${chair.barber}`}
        className="rounded-[20px] bg-white p-4 ring-1 ring-[var(--line)]"
      >
        <h3 className="font-display text-xl font-semibold text-[var(--violet)]">
          {chair.label} · {chair.barber}
          <span className="ml-2 align-middle text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
            {chair.queue.length} {chair.queue.length > 1 ? 'personnes' : 'personne'}
          </span>
        </h3>
        {chair.queue.length === 0 ? (
          <p className="mt-3 rounded-2xl bg-[var(--page)] px-4 py-4 text-sm font-semibold text-[var(--muted)]">
            File vide. Safi, pause café ?
          </p>
        ) : (
          <ol className="mt-3 flex flex-col gap-2">
            {chair.queue.map((p, i) => (
              <li
                key={p.id}
                className={`flex items-center gap-3 rounded-[20px] px-4 py-3 ring-1 ${
                  p.status === 'en_cours'
                    ? 'bg-[var(--violet)] text-white ring-[var(--violet)]'
                    : 'bg-[var(--page)] ring-[var(--line)]'
                }`}
              >
                <span
                  className={`font-display flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg font-bold ${
                    p.status === 'en_cours' ? 'bg-[var(--coral-dark)] text-white' : 'bg-[var(--lavender)] text-[var(--violet)]'
                  }`}
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block [overflow-wrap:anywhere] text-lg font-bold leading-tight">
                    {p.name}
                    {p.visitor && (
                      <span className="ml-2 rounded-full bg-[var(--coral-dark)] px-2 py-0.5 align-middle text-[11px] font-bold text-white">
                        Client démo
                      </span>
                    )}
                  </span>
                  <span className={`block text-xs font-semibold ${p.status === 'en_cours' ? 'text-white/70' : 'text-[var(--muted)]'}`}>
                    {p.status === 'en_cours'
                      ? `${p.service ?? 'coupe'} · depuis ${p.since ?? 0} min`
                      : p.status === 'present'
                        ? 'Au salon, kaytsenna'
                        : 'Pas encore arrivé'}
                  </span>
                  {phoneLine(p, p.status === 'en_cours')}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1.5">
                  {statusBadge(p)}
                  {canAct && me.perms.priorite && p.status !== 'en_cours' && waitingIds.indexOf(p.id) > 0 && (
                    <button
                      type="button"
                      onClick={() => priorite(chair.id, p.id)}
                      className="min-h-[32px] rounded-full bg-[var(--amber-soft)] px-3 py-1 text-xs font-bold text-[var(--amber)]"
                    >
                      Priorité
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}
        {canAct && (
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => suivant(chair.id)}
              className={`font-display flex w-full items-center justify-center gap-2 rounded-full bg-[var(--coral-dark)] font-semibold text-white shadow-lg transition active:scale-[0.99] ${
                big ? 'min-h-[76px] text-[26px]' : 'min-h-[60px] text-xl'
              }`}
            >
              Suivant <ArrowRight className={big ? 'h-8 w-8' : 'h-6 w-6'} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => absent(chair.id)}
              className="font-display flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-[var(--red-soft)] text-base font-semibold text-[var(--red)]"
            >
              <UserX className="h-5 w-5" aria-hidden /> Absent
              {me.role === 'employe' ? ' (prochain client)' : ''}
            </button>
          </div>
        )}
      </section>
    );
  };

  const reservationsSection = (
    <section aria-label="Réservations men be3d" className="rounded-[20px] bg-white p-4 ring-1 ring-[var(--line)]">
      <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--muted)]">
        <Clock className="h-4 w-4 text-[var(--coral-dark)]" aria-hidden /> Réservations · Men be3d
      </h3>
      {state.reservations.length === 0 ? (
        <p className="mt-2 text-sm font-semibold text-[var(--muted)]">Aucune réservation pour le moment.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {state.reservations.map((r) => (
            <li key={r.id} className="rounded-2xl bg-[var(--lavender)] px-4 py-3">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-base font-bold text-[var(--violet)]">
                  {r.name}
                  {r.visitor && (
                    <span className="ml-2 rounded-full bg-[var(--coral-dark)] px-2 py-0.5 align-middle text-[11px] font-bold text-white">
                      Client démo
                    </span>
                  )}
                </span>
                <span className="text-sm font-bold text-[var(--coral-dark)]">{r.slot}</span>
              </span>
              {phoneLine(r, false)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const manualAddSection = (
    <section aria-label="Ajout manuel" className="rounded-[20px] bg-white p-4 ring-1 ring-[var(--line)]">
      <h3 className="text-sm font-bold text-[var(--violet)]">Client sans téléphone ? Zidou b yeddek</h3>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Chaise pour l'ajout manuel">
        {state.chairs.map((c) => (
          <button key={c.id} type="button" onClick={() => setManualChair(c.id)} aria-pressed={manualChair === c.id} className={chipClass(manualChair === c.id)}>
            {c.label} · {c.barber}
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input
          value={manualName}
          onChange={(e) => setManualName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addManual();
          }}
          placeholder="Prénom"
          aria-label="Prénom du client à ajouter"
          className="min-h-[52px] min-w-0 flex-1 rounded-full bg-[var(--page)] px-4 text-base ring-1 ring-[var(--line)] placeholder:text-[var(--muted)]"
        />
        <button
          type="button"
          onClick={addManual}
          className="font-display flex min-h-[52px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--violet)] px-5 text-base font-semibold text-white"
        >
          <Plus className="h-5 w-5" aria-hidden /> Ajouter
        </button>
      </div>
      {manualError && (
        <p role="alert" className="mt-2 text-sm font-bold text-[var(--red)]">
          {manualError}
        </p>
      )}
    </section>
  );

  const fileTitle =
    me.role === 'proprietaire'
      ? 'Tableau de bord'
      : me.role === 'employe'
        ? 'Ma chaise'
        : me.role === 'lecture'
          ? 'La file'
          : 'Gestion de la file';

  const fileScreen = (
    <div
      className={`mx-auto flex w-full flex-col gap-4 px-4 pb-8 pt-4 ${
        visibleChairs.length === 1 ? 'max-w-[560px]' : 'max-w-[980px]'
      }`}
    >
      <div className="rounded-[20px] bg-[var(--violet)] p-4 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {logoCartouche('h-[48px] w-[141px]')}
          {isOwner && (
            <p className="inline-flex items-center gap-1.5 rounded-full bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-bold text-[var(--amber)]">
              <Phone className="h-3.5 w-3.5" aria-hidden />
              SMS restants : {state.smsRemaining} offerts
            </p>
          )}
        </div>
        <h1 className="font-display mt-3 text-[clamp(1.7rem,7vw,2.1rem)] font-bold leading-none">{fileTitle}</h1>
        <p className="mt-1 text-xs font-semibold text-white/70">
          Salon Yassine · {me.name}, {roleLabel(me)}
        </p>
      </div>

      {me.role === 'secretaire' && (
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Accès gestionnaire de file</p>
      )}
      {me.role === 'lecture' && (
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--muted)]">Lecture seule, aucun bouton d'action</p>
      )}
      {state.paused && (
        <p className="flex items-center gap-2 rounded-[20px] bg-[var(--amber-soft)] px-4 py-3 text-sm font-bold text-[var(--amber)]">
          <Pause className="h-4 w-4 shrink-0" aria-hidden /> File en pause — les clients le voient aussi.
        </p>
      )}

      <div className={`grid items-start gap-4 ${visibleChairs.length > 1 ? 'md:grid-cols-2' : ''}`}>
        {visibleChairs.map((c) => chairCard(c, visibleChairs.length === 1))}
      </div>

      {showPause && (
        <button
          type="button"
          onClick={togglePause}
          aria-pressed={state.paused}
          className={`font-display flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full text-base font-semibold ${
            state.paused
              ? 'bg-[var(--amber-soft)] text-[var(--amber)] ring-1 ring-[var(--amber)]'
              : 'bg-white text-[var(--violet)] ring-1 ring-[var(--line)]'
          }`}
        >
          {state.paused ? <Play className="h-5 w-5" aria-hidden /> : <Pause className="h-5 w-5" aria-hidden />}
          {state.paused ? 'Reprendre la file' : 'Pause globale'}
        </button>
      )}
      {feedbackLine}

      {(showManual || showReservations) && (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {showManual && manualAddSection}
          {showReservations && reservationsSection}
        </div>
      )}

      {isOwner && (
        <>
          <section aria-label="Pack SMS" className="rounded-[20px] bg-[var(--violet-deep)] p-5 text-white">
            <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-white/60">
              <MessageSquare className="h-4 w-4 text-[var(--coral)]" aria-hidden /> Pack SMS
            </h3>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
              <p className="font-display text-[clamp(1.8rem,7vw,2.4rem)] font-bold leading-none">
                {state.smsRemaining} SMS <span className="text-base font-semibold text-white/70">restants (offerts)</span>
              </p>
              <p className="text-base font-bold">
                100 SMS · <span className="text-[var(--coral)]">99 DH</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPackNotice('Démo : aucun paiement réel. Le pack se recharge ici en vrai.')}
              className="font-display mt-4 min-h-[52px] w-full rounded-full bg-[var(--coral-dark)] px-5 text-base font-semibold text-white sm:w-auto"
            >
              Recharger 100 SMS — 99 DH
            </button>
            {packNotice && (
              <p role="status" className="mt-3 text-sm font-bold text-[var(--amber-soft)]">
                {packNotice}
              </p>
            )}
          </section>

          <section aria-label="Journal récent" className="rounded-[20px] bg-white p-4 ring-1 ring-[var(--line)]">
            <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--muted)]">
              <Clock className="h-4 w-4 text-[var(--coral-dark)]" aria-hidden /> Journal récent
            </h3>
            {state.journal.length === 0 ? (
              <p className="mt-2 text-sm font-semibold text-[var(--muted)]">Aucune action pour le moment.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {state.journal.slice(0, 8).map((entry, i) => (
                  <li key={`${i}-${entry}`} className="flex items-start gap-2.5 text-sm font-semibold text-[var(--ink)]">
                    <span aria-hidden className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-[var(--coral)]" />
                    <span className="[overflow-wrap:anywhere]">{entry}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <button
            type="button"
            onClick={resetDemo}
            className="font-display flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-white text-base font-semibold text-[var(--muted)] ring-1 ring-[var(--line)]"
          >
            <RotateCcw className="h-5 w-5" aria-hidden /> Réinitialiser la démo
          </button>
        </>
      )}
    </div>
  );

  /* ------------------------------------------------ onglet Équipe */

  const permSwitch = (label: string, key: keyof Perms) => {
    const on = newPerms[key];
    return (
      <div key={key} className="flex items-center justify-between gap-3 py-2">
        <span className="text-sm font-bold text-[var(--violet)]">{label}</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          onClick={() => setNewPerms({ ...newPerms, [key]: !on })}
          className={`relative h-8 w-14 shrink-0 rounded-full transition ${on ? 'bg-[var(--violet)]' : 'bg-[var(--line)]'}`}
        >
          <span
            aria-hidden
            className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? 'left-7' : 'left-1'}`}
          />
        </button>
      </div>
    );
  };

  const equipeScreen = (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-4 pb-8 pt-4">
      <div className="rounded-[20px] bg-[var(--violet)] p-4 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {logoCartouche('h-[48px] w-[141px]')}
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white">
            <Users className="h-3.5 w-3.5" aria-hidden /> Propriétaire + 2 utilisateurs gratuits
          </p>
        </div>
        <h1 className="font-display mt-3 text-[clamp(1.7rem,7vw,2.1rem)] font-bold leading-none">Équipe</h1>
        <p className="mt-1 text-xs font-semibold text-white/70">
          Salon Yassine · les utilisateurs sont à l'intérieur du commerce, ajoutés par le propriétaire
        </p>
      </div>

      {feedbackLine}

      <ul className="flex flex-col gap-3">
        {state.members.map((m) => (
          <li key={m.id} className="rounded-[20px] bg-white p-4 ring-1 ring-[var(--line)]">
            <div className="flex items-center gap-3">
              <span className="font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--violet)] text-base font-bold text-white ring-2 ring-[var(--coral)] ring-offset-2 ring-offset-white">
                {initials(m.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block [overflow-wrap:anywhere] text-lg font-bold leading-tight text-[var(--violet)]">
                  {m.name}
                </span>
                <span className="block text-xs font-semibold text-[var(--muted)]">
                  {ROLE_LABEL[m.role]} · {m.resource === 'Toutes' ? 'Toutes ressources' : m.resource}
                  {m.phone ? ` · ${m.phone}` : ''}
                </span>
              </span>
              {memberStatusBadge(m)}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {isOwner && m.role !== 'proprietaire' && m.status === 'Actif' && (
                <button
                  type="button"
                  onClick={() => voirComme(m)}
                  className="font-display inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--violet)] px-4 text-sm font-semibold text-white"
                >
                  <Eye className="h-4 w-4" aria-hidden /> Voir comme
                </button>
              )}
              {(m.status === 'Invité' || m.status === 'Invitée') && (
                <button
                  type="button"
                  onClick={() => acceptInvite(m)}
                  className="font-display inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--success)] px-4 text-sm font-semibold text-white"
                >
                  <Check className="h-4 w-4" aria-hidden /> Simuler l'acceptation
                </button>
              )}
              {isOwner && m.role !== 'proprietaire' && (m.status === 'Actif' || m.status === 'Suspendu') && (
                <button
                  type="button"
                  onClick={() => toggleSuspend(m)}
                  className={`font-display inline-flex min-h-[44px] items-center rounded-full px-4 text-sm font-semibold ${
                    m.status === 'Actif'
                      ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                      : 'bg-[var(--success-soft)] text-[var(--success)]'
                  }`}
                >
                  {m.status === 'Actif' ? 'Suspendre' : 'Réactiver'}
                </button>
              )}
              {isOwner && m.role !== 'proprietaire' && (
                <button
                  type="button"
                  onClick={() => removeMember(m)}
                  aria-label={`Retirer ${m.name}`}
                  className="font-display inline-flex min-h-[44px] items-center gap-1 rounded-full bg-[var(--red-soft)] px-4 text-sm font-semibold text-[var(--red)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden /> Retirer
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {state.whatsappSim && (
        <div className="rounded-[20px] bg-[var(--violet-deep)] p-4 text-white" role="status">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[var(--coral)]">
            <MessageCircle className="h-4 w-4" aria-hidden /> Message WhatsApp d'invitation (simulation)
          </p>
          <p className="mt-2 rounded-2xl rounded-tl-md bg-white/10 px-4 py-3 text-base font-semibold [overflow-wrap:anywhere]">
            {state.whatsappSim}
          </p>
        </div>
      )}

      {!showAddUser ? (
        <button
          type="button"
          onClick={() => setShowAddUser(true)}
          className="font-display flex min-h-[60px] w-full items-center justify-center gap-2 rounded-full bg-[var(--coral-dark)] px-5 text-lg font-semibold text-white shadow-lg transition active:scale-[0.99]"
        >
          <UserPlus className="h-6 w-6" aria-hidden /> Ajouter un utilisateur
        </button>
      ) : (
        <section aria-label="Ajouter un utilisateur" className="rounded-[20px] bg-white p-4 ring-1 ring-[var(--line)]">
          <h2 className="font-display text-xl font-semibold text-[var(--violet)]">Ajouter un utilisateur</h2>
          <div className="mt-4 flex flex-col gap-3">
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-[var(--violet)]">Nom</span>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Prénom du membre"
                className="min-h-[52px] w-full rounded-2xl bg-[var(--page)] px-4 text-base ring-1 ring-[var(--line)] placeholder:text-[var(--muted)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-[var(--violet)]">Numéro WhatsApp</span>
              <input
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="06 XX XX XX XX"
                inputMode="tel"
                className="min-h-[52px] w-full rounded-2xl bg-[var(--page)] px-4 text-base ring-1 ring-[var(--line)] placeholder:text-[var(--muted)]"
              />
            </label>
            <div>
              <p className="text-sm font-bold text-[var(--violet)]">Modèle de rôle</p>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Modèle de rôle">
                {(['gerant', 'secretaire', 'employe', 'lecture'] as RoleModel[]).map((r) => (
                  <button key={r} type="button" onClick={() => chooseNewRole(r)} aria-pressed={newRole === r} className={chipClass(newRole === r)}>
                    {ROLE_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-sm font-bold text-[var(--violet)]">Ressource</p>
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Ressource">
                {(['Toutes', 'Chaise 1', 'Chaise 2'] as Resource[]).map((r) => (
                  <button key={r} type="button" onClick={() => setNewResource(r)} aria-pressed={newResource === r} className={chipClass(newResource === r)}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--page)] px-4 py-2 ring-1 ring-[var(--line)]">
              <button
                type="button"
                onClick={() => setPersonalizeOpen(!personalizeOpen)}
                aria-expanded={personalizeOpen}
                className="font-display flex min-h-[48px] w-full items-center justify-between text-base font-semibold text-[var(--violet)]"
              >
                Personnaliser
                <ChevronDown
                  className={`h-5 w-5 transition-transform ${personalizeOpen ? 'rotate-180' : ''}`}
                  aria-hidden
                />
              </button>
              {personalizeOpen && (
                <div className="divide-y divide-[var(--line)] pb-2">
                  {permSwitch('Voir les numéros clients', 'voirNumeros')}
                  {permSwitch('Pause et fermeture', 'pause')}
                  {permSwitch('Réservations', 'reservations')}
                  {permSwitch('Priorité forcée', 'priorite')}
                </div>
              )}
            </div>
            {teamError && (
              <p role="alert" className="rounded-2xl bg-[var(--red-soft)] px-4 py-3 text-sm font-bold text-[var(--red)]">
                {teamError}
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={inviteUser}
                className="font-display flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-full bg-[var(--success)] px-5 text-base font-semibold text-white"
              >
                <MessageCircle className="h-5 w-5" aria-hidden /> Inviter par WhatsApp
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddUser(false);
                  setTeamError('');
                }}
                className="font-display flex min-h-[56px] items-center justify-center rounded-full bg-white px-5 text-base font-semibold text-[var(--muted)] ring-1 ring-[var(--line)]"
              >
                Annuler
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );

  /* ------------------------------------------------ onglet Page client (dehors) */

  const clientScreen = (
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-4 px-4 pb-8 pt-4">
      <div className="flex items-center gap-3">
        <div className="font-display flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--violet)] text-xl font-bold text-white ring-2 ring-[var(--coral)] ring-offset-2 ring-offset-[var(--page)]">
          SY
        </div>
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(1.7rem,7vw,2.1rem)] font-bold leading-none text-[var(--violet)]">
            Salon Yassine
          </h1>
          <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
            Barbier · Propulsé par{' '}
            <span className="font-bold text-[var(--violet)]">
              Noubtech<span className="text-[var(--coral-dark)]">.ma</span>
            </span>
          </p>
        </div>
        <div className="ml-auto">{logoCartouche('h-[44px] w-[118px]')}</div>
      </div>

      {pausedBanner}

      {!hasTicket && !state.visitorDone && !state.visitorAbsent && (
        <>
          <section aria-label="État de la file" className="relative rounded-[20px] bg-[var(--violet-deep)] p-5 text-white">
            {ticketNotches}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  state.paused
                    ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                    : 'bg-[var(--success-soft)] text-[var(--success)]'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${state.paused ? 'bg-[var(--amber)]' : 'bg-[var(--success)]'}`} aria-hidden />
                {state.paused ? 'File en pause' : 'File ouverte'}
              </span>
              <span className="text-xs font-semibold text-white/70">Chaise 1 · Yassine</span>
            </div>
            <p className="font-display mt-4 text-[clamp(2rem,9vw,2.6rem)] font-bold leading-none">
              {devantAll} {devantAll > 1 ? 'personnes' : 'personne'} devant toi
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-2xl bg-white/10 p-3">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-white/60">
                  <Clock className="h-3.5 w-3.5 text-[var(--coral)]" aria-hidden /> Attente estimée
                </p>
                <p className="mt-1 text-lg font-bold">
                  {waitLow} à {waitHigh} min
                </p>
              </div>
              <div className="rounded-2xl bg-white/10 p-3">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-white/60">
                  <Scissors className="h-3.5 w-3.5 text-[var(--coral)]" aria-hidden /> Dernier passage
                </p>
                <p className="mt-1 text-lg font-bold">
                  {state.lastPassage === 0 ? "à l'instant" : `il y a ${state.lastPassage} min`}
                </p>
              </div>
            </div>
            <ul className="mt-3 flex flex-col gap-1 text-sm text-white/70">
              {state.chairs.map((c) => {
                const cur = c.queue.find((p) => p.status === 'en_cours');
                const att = c.queue.filter((p) => p.status !== 'en_cours').length;
                return (
                  <li key={c.id}>
                    {c.label} · {c.barber} :{' '}
                    <span className="font-bold text-white">{cur ? `${cur.name} en cours` : 'chaise libre'}</span>
                    {' · '}
                    {att} en attente
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Choix du tour">
            <button
              type="button"
              onClick={() => setChoice('daba')}
              aria-pressed={choice === 'daba'}
              className={`font-display min-h-[56px] rounded-[20px] px-3 py-2 text-base font-semibold transition ${
                choice === 'daba' ? 'bg-[var(--violet)] text-white shadow-md' : 'bg-[var(--lavender)] text-[var(--violet)]'
              }`}
            >
              Noubti daba
              <span className={`block font-sans text-xs font-semibold ${choice === 'daba' ? 'text-white/80' : 'text-[var(--muted)]'}`}>
                Je rejoins la file
              </span>
            </button>
            <button
              type="button"
              onClick={() => setChoice('menbe3d')}
              aria-pressed={choice === 'menbe3d'}
              className={`font-display min-h-[56px] rounded-[20px] px-3 py-2 text-base font-semibold transition ${
                choice === 'menbe3d' ? 'bg-[var(--violet)] text-white shadow-md' : 'bg-[var(--lavender)] text-[var(--violet)]'
              }`}
            >
              Noubti men be3d
              <span className={`block font-sans text-xs font-semibold ${choice === 'menbe3d' ? 'text-white/80' : 'text-[var(--muted)]'}`}>
                Je réserve un créneau
              </span>
            </button>
          </div>

          {choice === 'menbe3d' && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Tranches horaires">
              {SLOTS.map((s) => (
                <button key={s} type="button" onClick={() => setSlot(s)} aria-pressed={slot === s} className={chipClass(slot === s)}>
                  {s}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-3">
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-[var(--violet)]">Prénom</span>
              <input
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Ton prénom"
                autoComplete="given-name"
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-bold text-[var(--violet)]">
                Téléphone <span className="font-semibold text-[var(--muted)]">(optionnel)</span>
              </span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="06 XX XX XX XX"
                inputMode="tel"
                autoComplete="tel"
                className={inputClass}
              />
              <span className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
                <Bell className="h-3.5 w-3.5 shrink-0 text-[var(--coral-dark)]" aria-hidden />
                Pour recevoir l'alerte SMS quand ton tour approche. Sans inscription.
              </span>
            </label>
            {formError && (
              <p role="alert" className="rounded-2xl bg-[var(--red-soft)] px-4 py-3 text-sm font-bold text-[var(--red)]">
                {formError}
              </p>
            )}
            <button type="button" onClick={takeTicket} className={`${primaryBtn} min-h-[64px] text-xl`}>
              Prendre mon tour
              <ArrowRight className="h-6 w-6" aria-hidden />
            </button>
            <p className="text-center text-xs font-semibold text-[var(--muted)]">
              Bla application, bla inscription. Ghir noubtek.
            </p>
          </div>
        </>
      )}

      {visitorPerson && visitorPerson.status !== 'en_cours' && (
        <section aria-label="Ton ticket" className="flex flex-col gap-4">
          <div className="relative rounded-[20px] bg-[var(--violet)] p-5 text-center text-white">
            {ticketNotches}
            <p className="text-sm font-semibold text-white/85">
              Salam {state.visitorName}, noubtek m7jouza · Chaise 1, Yassine
            </p>
            <p className="font-display mt-1 text-[clamp(3rem,14vw,4.2rem)] font-bold leading-none">
              Tu es {ordinal(devantVisitor + 1)}
            </p>
            <p className="mt-2 text-sm font-semibold text-white/90">
              {presentDevant} présent{presentDevant > 1 ? 's' : ''} devant toi · {pasArrives} pas
              encore arrivé{pasArrives > 1 ? 's' : ''}
            </p>
            <div aria-hidden className="mx-2 my-4 border-t-2 border-dashed border-white/30" />
            <p className="inline-flex items-center gap-1.5 rounded-full bg-[var(--coral-dark)] px-4 py-1.5 text-base font-bold text-white">
              <Clock className="h-4 w-4" aria-hidden />
              Attente estimée : {waitLow} à {waitHigh} min
            </p>
          </div>

          {state.smsVisible && (
            <div className="rounded-[20px] bg-[var(--violet-deep)] p-4 text-white" role="status">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[var(--coral)]">
                <MessageSquare className="h-4 w-4" aria-hidden /> SMS reçu
              </p>
              <p className="mt-2 rounded-2xl rounded-tl-md bg-white/10 px-4 py-3 text-base font-semibold">
                NOUBTECH: Salon Yassine, ba9i lik wahed 9oddamk.
              </p>
            </div>
          )}

          {visitorPerson.status === 'present' && (
            <p className="flex items-center gap-2 rounded-[20px] bg-[var(--success-soft)] px-4 py-3 text-sm font-bold text-[var(--success)]">
              <Check className="h-4 w-4 shrink-0" aria-hidden /> Tu es marqué présent au salon.
            </p>
          )}
          {state.visitorRetarde && (
            <p className="rounded-[20px] bg-[var(--amber-soft)] px-4 py-3 text-sm font-bold text-[var(--amber)]">
              D'accord, le coiffeur sait que tu retardes. Ta place est gardée.
            </p>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={jeSuisLa} className="font-display min-h-[56px] rounded-full bg-[var(--violet)] px-2 text-base font-semibold text-white">
              Je suis là
            </button>
            <button type="button" onClick={jeRetarde} className="font-display min-h-[56px] rounded-full bg-white px-2 text-base font-semibold text-[var(--amber)] ring-1 ring-[var(--line)]">
              Je retarde
            </button>
            <button type="button" onClick={cancelTicket} className="font-display min-h-[56px] rounded-full bg-[var(--red-soft)] px-2 text-base font-semibold text-[var(--red)]">
              J'annule
            </button>
          </div>

          <div className="rounded-[20px] bg-white p-4 ring-1 ring-[var(--line)]">
            <p className="flex items-center gap-2 text-sm font-bold text-[var(--violet)]">
              <MapPin className="h-4 w-4 text-[var(--coral-dark)]" aria-hidden />
              Tu es à combien du salon ?
            </p>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Distance du salon">
              {[10, 20, 30].map((d) => (
                <button key={d} type="button" onClick={() => setDistance(d)} aria-pressed={distance === d} className={chipClass(distance === d)}>
                  Je suis à {d} minutes
                </button>
              ))}
            </div>
            {distance !== null && (
              <p role="status" className="mt-3 text-base font-bold text-[var(--success)]">
                {waitLow - distance > 0
                  ? `Pars dans environ ${waitLow - distance} minutes.`
                  : 'Pars daba, ton tour approche !'}
              </p>
            )}
          </div>
        </section>
      )}

      {visitorPerson && visitorPerson.status === 'en_cours' && (
        <section aria-label="Ton tour" className="relative rounded-[20px] bg-[var(--coral-dark)] p-6 text-center text-white">
          {ticketNotches}
          <Scissors className="mx-auto h-10 w-10" aria-hidden />
          <p className="font-display mt-2 text-[clamp(2.4rem,11vw,3.4rem)] font-bold leading-none">
            C'est ton tour, {state.visitorName} !
          </p>
          <p className="mt-2 text-base font-semibold text-white/90">Aji, le fauteuil t'attend.</p>
        </section>
      )}

      {visitorReservation && (
        <section aria-label="Ta réservation" className="flex flex-col gap-4">
          <div className="relative rounded-[20px] bg-[var(--violet)] p-5 text-center text-white">
            {ticketNotches}
            <p className="text-sm font-semibold text-white/85">
              Salam {state.visitorName}, noubtek réservée
            </p>
            <p className="font-display mt-1 text-[clamp(2rem,9vw,2.8rem)] font-bold leading-tight">
              {visitorReservation.slot}
            </p>
            <div aria-hidden className="mx-2 my-4 border-t-2 border-dashed border-white/30" />
            <p className="text-sm font-semibold text-white/90">
              Viens dans cette tranche, le coiffeur te voit dans ses réservations.
            </p>
          </div>
          {state.visitorRetarde && (
            <p className="rounded-[20px] bg-[var(--amber-soft)] px-4 py-3 text-sm font-bold text-[var(--amber)]">
              D'accord, le coiffeur sait que tu retardes.
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={jeSuisLa} className="font-display min-h-[56px] rounded-full bg-[var(--violet)] px-2 text-base font-semibold text-white">
              Je suis là
            </button>
            <button type="button" onClick={jeRetarde} className="font-display min-h-[56px] rounded-full bg-white px-2 text-base font-semibold text-[var(--amber)] ring-1 ring-[var(--line)]">
              Je retarde
            </button>
            <button type="button" onClick={cancelTicket} className="font-display min-h-[56px] rounded-full bg-[var(--red-soft)] px-2 text-base font-semibold text-[var(--red)]">
              J'annule
            </button>
          </div>
        </section>
      )}

      {state.visitorDone && !hasTicket && (
        <section className="relative rounded-[20px] bg-[var(--violet-deep)] p-6 text-center text-white">
          {ticketNotches}
          <Check className="mx-auto h-10 w-10 text-[var(--coral)]" aria-hidden />
          <p className="font-display mt-2 text-3xl font-bold">Safi, c'est terminé !</p>
          <p className="mt-1 text-sm font-semibold text-white/75">Merci {state.visitorName}, à la prochaine coupe.</p>
          <button type="button" onClick={clearVisitorFlags} className="font-display mt-4 min-h-[52px] w-full rounded-full bg-[var(--coral-dark)] px-4 text-base font-semibold text-white">
            Prendre un autre tour
          </button>
        </section>
      )}

      {state.visitorAbsent && !hasTicket && (
        <section className="rounded-[20px] bg-white p-6 text-center ring-1 ring-[var(--line)]">
          <UserX className="mx-auto h-10 w-10 text-[var(--red)]" aria-hidden />
          <p className="font-display mt-2 text-3xl font-bold text-[var(--violet)]">Tu as été marqué absent</p>
          <p className="mt-1 text-sm font-semibold text-[var(--muted)]">Pas de souci, reprends un tour quand tu arrives.</p>
          <button type="button" onClick={clearVisitorFlags} className="font-display mt-4 min-h-[52px] w-full rounded-full bg-[var(--coral-dark)] px-4 text-base font-semibold text-white">
            Reprendre un ticket
          </button>
        </section>
      )}

      <aside aria-label="Publicité" className="mt-auto rounded-[20px] border border-dashed border-[var(--line)] bg-[var(--lavender)]/60 p-4">
        <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
          Pub · Offre du quartier
        </p>
        <div className="mt-2 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--coral-soft)] text-[var(--coral-dark)]">
            <Coffee className="h-5 w-5" aria-hidden />
          </span>
          <p className="text-sm font-semibold leading-snug">
            <span className="font-bold text-[var(--violet)]">Café du Coin, à 2 minutes :</span> un thé offert pendant
            que tu attends ton tour. <span className="text-[var(--muted)]">(exemple)</span>
          </p>
        </div>
      </aside>
    </div>
  );

  /* ------------------------------------------------ onglet Affiche */

  const afficheScreen = (
    <div className="px-4 pb-8 pt-4">
      <h1 className="sr-only">Affiche</h1>
      <div className="mx-auto flex aspect-[1/1.414] w-full max-w-[420px] flex-col items-center bg-white px-6 py-7 text-center shadow-[0_10px_35px_rgba(46,10,43,0.18)] ring-1 ring-[var(--line)]">
        <img src={logoUrl} alt="Noubtech.ma" className="w-full max-w-[260px] object-contain" />
        <div className="font-display mt-5 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--violet)] text-2xl font-bold text-white ring-2 ring-[var(--coral)] ring-offset-2">
          SY
        </div>
        <p className="font-display mt-3 text-4xl font-bold leading-none text-[var(--violet)]">Salon Yassine</p>
        <div className="mt-3 h-1 w-16 rounded-full bg-[var(--coral)]" aria-hidden />
        <p className="font-display mt-5 text-[clamp(2.6rem,12vw,3.6rem)] font-bold uppercase leading-[0.95] tracking-tight text-[var(--violet)]">
          Ma tb9ach
          <br />
          tsenna
        </p>
        <p className="mt-3 text-lg font-bold text-[var(--coral-dark)]">Chouf ch7al ba9i 9oddamk</p>
        <p className="mt-1 text-base font-semibold text-[var(--muted)]">Khoud noubtek daba wla men be3d</p>
        <img
          src={qrUrl}
          alt="QR code Salon Yassine — Noubtech.ma"
          className="mt-5 w-full max-w-[240px] flex-1 object-contain"
        />
        <p className="mt-4 text-lg font-bold text-[var(--ink)]">Scan b telephonek, bla application</p>
        <p className="font-display mb-5 mt-1 text-[clamp(1.8rem,8vw,2.4rem)] font-bold leading-none text-[var(--violet)]">
          noubtech<span className="text-[var(--coral-dark)]">.ma</span>
          <span className="text-[var(--coral-dark)]">/yassine</span>
        </p>
        <p className="mt-auto w-full rounded-2xl bg-[var(--violet-deep)] px-4 py-3 text-xs font-semibold text-white">
          Propulsé par{' '}
          <span className="font-bold">
            Noubtech<span className="text-[var(--coral)]">.ma</span>
          </span>{' '}
          · Ma tb9ach tsenna
        </p>
      </div>
      <p className="no-print mx-auto mt-4 max-w-[420px] text-center text-sm font-semibold text-[var(--muted)]">
        Affiche A4 pour la vitrine : le client scanne, il voit la file et prend son tour.
      </p>
    </div>
  );

  /* ------------------------------------------------ coquille intérieure */

  const tabs: { id: Tab; label: string }[] = [
    { id: 'file', label: 'File' },
    ...(canTeam ? [{ id: 'equipe' as Tab, label: 'Équipe' }] : []),
    { id: 'client', label: 'Page client' },
    { id: 'affiche', label: 'Affiche' },
  ];

  return (
    <div
      data-safe-area-inset-root
      className="bg-pattern min-h-screen overflow-x-clip"
      style={{ boxSizing: 'border-box', paddingTop: 'var(--safe-area-inset-top)' }}
    >
      {view === 'onboarding' && onboardingScreen}
      {view === 'app' && (
        <>
          <header
            data-safe-area-sticky-top
            className="sticky z-40 bg-[var(--violet-deep)] text-white shadow-md"
            style={{ top: 'var(--safe-area-inset-top)' }}
          >
            <div className="mx-auto max-w-[980px] px-4 pt-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {logoCartouche('h-[40px] w-[118px]')}
                <p className="font-display text-xl font-bold leading-none">Salon Yassine</p>
                <span className="ml-auto inline-flex items-center gap-2 rounded-full bg-white/10 py-1 pl-1 pr-3 text-xs font-bold">
                  <span className="font-display flex h-7 w-7 items-center justify-center rounded-full bg-[var(--coral-dark)] text-[11px] font-bold text-white">
                    {initials(me.name)}
                  </span>
                  {me.name} · {roleLabel(me)}
                </span>
              </div>
              <nav aria-label="Onglets du commerce" className="mt-3 flex gap-1 rounded-full bg-white/10 p-1">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    aria-pressed={effectiveTab === t.id}
                    className={`font-display flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-full px-2 text-[13px] font-semibold transition sm:text-[15px] ${
                      effectiveTab === t.id ? 'bg-[var(--coral-dark)] text-white shadow' : 'text-white/75'
                    }`}
                  >
                    {t.id === 'affiche' && <QrCode className="h-4 w-4 shrink-0" aria-hidden />}
                    {t.label}
                  </button>
                ))}
              </nav>
            </div>
            {previewMember && (
              <div className="mt-3 bg-[var(--amber-soft)] text-[var(--amber)]">
                <div className="mx-auto flex max-w-[980px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                  <p className="flex items-center gap-1.5 text-sm font-bold">
                    <Eye className="h-4 w-4 shrink-0" aria-hidden />
                    Aperçu — tu vois comme {previewMember.name} · {roleLabel(previewMember)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setPreviewId(null)}
                    className="font-display ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--violet)] px-4 text-sm font-semibold text-white"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden /> Retour propriétaire
                  </button>
                </div>
              </div>
            )}
            <div className="pb-3" aria-hidden />
          </header>
          <main>
            {effectiveTab === 'file' && fileScreen}
            {effectiveTab === 'equipe' && equipeScreen}
            {effectiveTab === 'client' && clientScreen}
            {effectiveTab === 'affiche' && afficheScreen}
          </main>
        </>
      )}
    </div>
  );
}
