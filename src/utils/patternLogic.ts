import type {
  DemoState,
  Member,
  MessageLang,
  NoubtechPattern,
  PatternMeta,
  TicketProof,
  WajedItem,
  WajedStage,
} from '../types';

export const WAJED_STAGES: WajedStage[] = ['depose', 'en_cours', 'pret', 'recupere'];

export const PATTERN_META: Record<NoubtechPattern, PatternMeta> = {
  nouba: {
    id: 'nouba',
    label: 'Nouba',
    tagline: 'Ton tour dans 20 min',
    examples: 'Coiffeur, médecin, resto, véto',
    prefix: 'N',
    stageLabels: {
      depose: 'En file',
      en_cours: 'En cours',
      pret: 'Appelé',
      recupere: 'Terminé',
    },
    actionLabels: {
      start: 'Appeler',
      ready: 'Prêt / Suivant',
      pickup: 'Terminer',
      addTitle: 'Ajout rapide à la file',
      addPlaceholderName: 'Prénom du client',
      addPlaceholderDetail: 'Prestation / motif',
      addButton: 'Ajouter',
    },
    tvReadyTitle: 'C’est le tour de',
    tvPreparingTitle: 'À suivre',
    confidential: false,
    supportsProof: false,
  },
  wajed: {
    id: 'wajed',
    label: 'Wajed',
    tagline: 'C’est prêt, viens chercher',
    examples: 'SAV mobile, lavage auto, garage, pressing',
    prefix: 'W',
    stageLabels: {
      depose: 'Déposé',
      en_cours: 'En cours',
      pret: 'Prêt',
      recupere: 'Récupéré',
    },
    actionLabels: {
      start: 'Démarrer',
      ready: 'Marquer prêt',
      pickup: 'Récupéré',
      addTitle: 'Nouveau dépôt Wajed',
      addPlaceholderName: 'Prénom du client',
      addPlaceholderDetail: 'Objet / véhicule (ex. iPhone 15 · Écran)',
      addButton: 'Créer le dépôt',
    },
    tvReadyTitle: 'Prêts à récupérer',
    tvPreparingTitle: 'En cours d’atelier',
    confidential: false,
    supportsProof: true,
  },
  commande: {
    id: 'commande',
    label: 'Commande prête',
    tagline: 'Prêt dans 10 min',
    examples: 'Pâtisserie, pharmacie, opticien, imprimerie',
    prefix: 'C',
    stageLabels: {
      depose: 'Reçue',
      en_cours: 'Préparation',
      pret: 'Prête',
      recupere: 'Retirée',
    },
    actionLabels: {
      start: 'Préparer',
      ready: 'Commande prête',
      pickup: 'Retirée',
      addTitle: 'Nouvelle commande à retirer',
      addPlaceholderName: 'Prénom du client',
      addPlaceholderDetail: 'Contenu (ex. Box gâteaux, Lunettes)',
      addButton: 'Enregistrer',
    },
    tvReadyTitle: 'Commandes prêtes',
    tvPreparingTitle: 'En préparation',
    confidential: false,
    supportsProof: true,
  },
  resultat: {
    id: 'resultat',
    label: 'Résultat prêt',
    tagline: 'Résultat disponible',
    examples: 'Labo, radiologie, dossiers admin',
    prefix: 'R',
    stageLabels: {
      depose: 'Déposé',
      en_cours: 'Analyse',
      pret: 'Disponible',
      recupere: 'Remis',
    },
    actionLabels: {
      start: 'En analyse',
      ready: 'Disponible',
      pickup: 'Remis',
      addTitle: 'Nouveau dossier confidentiel',
      addPlaceholderName: 'Nom / initiales (interne)',
      addPlaceholderDetail: 'Réf. interne (masquée au client & TV)',
      addButton: 'Créer le code',
    },
    tvReadyTitle: 'Résultats disponibles',
    tvPreparingTitle: 'En cours de traitement',
    confidential: true,
    supportsProof: false,
  },
};

export const PATTERN_LIST: PatternMeta[] = [
  PATTERN_META.nouba,
  PATTERN_META.wajed,
  PATTERN_META.commande,
  PATTERN_META.resultat,
];

/** Map each Moroccan vertical preset to its natural Noubtech operational pattern. */
export function defaultPatternForMetier(metierName: string): NoubtechPattern {
  if (
    metierName === 'Réparation téléphone' ||
    metierName === 'Lavage auto & detailing' ||
    metierName === 'Pressing premium'
  ) {
    return 'wajed';
  }
  if (metierName === 'Opticien en chaîne') {
    return 'commande';
  }
  return 'nouba';
}

export function isBoardPattern(pattern: NoubtechPattern): pattern is 'wajed' | 'commande' | 'resultat' {
  return pattern !== 'nouba';
}

export function nextWajedCode(
  pattern: 'wajed' | 'commande' | 'resultat',
  currentSeq: Record<'wajed' | 'commande' | 'resultat', number>,
): { code: string; nextSeq: Record<'wajed' | 'commande' | 'resultat', number> } {
  const prefix = PATTERN_META[pattern].prefix;
  const num = (currentSeq[pattern] ?? 100) + 1;
  return {
    code: `${prefix}-${num}`,
    nextSeq: {
      ...currentSeq,
      [pattern]: num,
    },
  };
}

export function defaultWajedSeq(): Record<'wajed' | 'commande' | 'resultat', number> {
  return {
    wajed: 105,
    commande: 204,
    resultat: 304,
  };
}

export function seedWajedItems(
  pattern: 'wajed' | 'commande' | 'resultat',
  metierName?: string,
): WajedItem[] {
  if (pattern === 'commande') {
    if (metierName === 'Opticien en chaîne') {
      return [
        {
          id: 'cmd-1',
          code: 'C-201',
          name: 'Mouna',
          detail: 'Monture Titanium + verres anti-lumière bleue',
          phone: '06 61 55 81 02',
          stage: 'pret',
          createdAt: '10:15',
          readyAt: '16:40',
          readyWaitMin: 38,
          etaLabel: 'Disponible',
          remindersCount: 1,
        },
        {
          id: 'cmd-2',
          code: 'C-202',
          name: 'Reda',
          detail: 'Verres progressifs · atelier Casablanca',
          phone: '06 70 88 23 19',
          stage: 'en_cours',
          createdAt: '14:20',
          etaLabel: 'Prêt sous 24h',
          remindersCount: 0,
        },
        {
          id: 'cmd-3',
          code: 'C-203',
          name: 'Saloua',
          detail: 'Boîtes lentilles mensuelles',
          phone: '06 71 22 90 15',
          stage: 'depose',
          createdAt: '16:55',
          etaLabel: 'Prêt sous 15 min',
          remindersCount: 0,
        },
        {
          id: 'cmd-4',
          code: 'C-204',
          name: 'Imane',
          detail: 'Lunettes solaires correction',
          phone: '06 63 14 29 88',
          stage: 'recupere',
          createdAt: '09:30',
          readyAt: '13:10',
          pickedUpAt: '15:05',
          remindersCount: 0,
        },
      ];
    }

    return [
      {
        id: 'cmd-1',
        code: 'C-201',
        name: 'Amine',
        detail: 'Box 24 pâtisseries marocaines',
        phone: '06 61 24 88 12',
        stage: 'pret',
        createdAt: '16:10',
        readyAt: '16:35',
        readyWaitMin: 22,
        etaLabel: 'Au comptoir',
        remindersCount: 0,
      },
      {
        id: 'cmd-2',
        code: 'C-202',
        name: 'Salma',
        detail: 'Ordonnance préparée · 3 boîtes',
        phone: '06 66 51 90 34',
        stage: 'en_cours',
        createdAt: '16:48',
        etaLabel: 'Prêt dans 10 min',
        remindersCount: 0,
      },
      {
        id: 'cmd-3',
        code: 'C-203',
        name: 'Reda',
        detail: 'Impression dossier relié (40 ex.)',
        phone: '06 70 11 43 92',
        stage: 'depose',
        createdAt: '16:55',
        etaLabel: 'Prêt dans 20 min',
        remindersCount: 0,
      },
      {
        id: 'cmd-4',
        code: 'C-204',
        name: 'Kenza',
        detail: 'Gâteau anniversaire personnalisé',
        phone: '06 64 77 18 05',
        stage: 'recupere',
        createdAt: '11:00',
        readyAt: '14:00',
        pickedUpAt: '14:25',
        remindersCount: 0,
      },
    ];
  }

  if (pattern === 'resultat') {
    return [
      {
        id: 'res-1',
        code: 'R-301',
        name: 'K. Benali',
        detail: 'Dossier interne #482 (confidentiel)',
        phone: '06 61 88 10 24',
        stage: 'pret',
        createdAt: '08:40',
        readyAt: '15:10',
        readyWaitMin: 45,
        etaLabel: 'Disponible',
        remindersCount: 1,
      },
      {
        id: 'res-2',
        code: 'R-302',
        name: 'M. Idrissi',
        detail: 'Imagerie interne #194 (confidentiel)',
        phone: '06 63 40 72 18',
        stage: 'en_cours',
        createdAt: '11:15',
        etaLabel: 'En cours',
        remindersCount: 0,
      },
      {
        id: 'res-3',
        code: 'R-303',
        name: 'S. Tazi',
        detail: 'Dossier admin #903 (confidentiel)',
        phone: '06 70 92 14 55',
        stage: 'depose',
        createdAt: '16:05',
        etaLabel: 'Sous 24h',
        remindersCount: 0,
      },
      {
        id: 'res-4',
        code: 'R-304',
        name: 'H. Alami',
        detail: 'Dossier interne #461 (confidentiel)',
        phone: '06 65 20 33 71',
        stage: 'recupere',
        createdAt: '09:00',
        readyAt: '12:30',
        pickedUpAt: '14:12',
        remindersCount: 0,
      },
    ];
  }

  // Default: Wajed (SAV Mobile / Lavage auto / Pressing)
  if (metierName === 'Lavage auto & detailing') {
    return [
      {
        id: 'waj-1',
        code: 'W-101',
        name: 'Hamza',
        detail: 'Golf 8 · Complet intérieur/extérieur',
        phone: '06 61 44 21 09',
        stage: 'pret',
        createdAt: '15:10',
        readyAt: '16:12',
        readyWaitMin: 42,
        etaLabel: 'Prêt au parking',
        remindersCount: 1,
        proof: {
          note: 'Micro-rayures légères aile arrière droite constatées.',
          quoteAmountDh: 180,
          quoteStatus: 'accepte',
          stage: 'pret',
        },
      },
      {
        id: 'waj-2',
        code: 'W-102',
        name: 'Rania',
        detail: 'Audi Q3 · Detailing céramique',
        phone: '06 63 87 10 22',
        stage: 'en_cours',
        createdAt: '15:45',
        etaLabel: 'Environ 25 min',
        remindersCount: 0,
      },
      {
        id: 'waj-3',
        code: 'W-103',
        name: 'Sami',
        detail: 'Dacia Duster · Lavage extérieur',
        phone: '06 72 19 88 31',
        stage: 'depose',
        createdAt: '16:30',
        etaLabel: 'Environ 35 min',
        remindersCount: 0,
      },
      {
        id: 'waj-4',
        code: 'W-104',
        name: 'Walid',
        detail: 'Peugeot 3008 · Intérieur vapeur',
        phone: '06 65 90 12 45',
        stage: 'depose',
        createdAt: '16:42',
        etaLabel: 'Environ 45 min',
        remindersCount: 0,
      },
      {
        id: 'waj-5',
        code: 'W-105',
        name: 'Oussama',
        detail: 'BMW X1 · Lavage complet',
        phone: '06 68 54 11 90',
        stage: 'recupere',
        createdAt: '13:05',
        readyAt: '14:00',
        pickedUpAt: '14:18',
        remindersCount: 0,
      },
    ];
  }

  return [
    {
      id: 'waj-1',
      code: 'W-101',
      name: 'Omar',
      detail: 'iPhone 15 Pro · Écran (30 min)',
      phone: '06 61 12 34 56',
      stage: 'pret',
      createdAt: '15:25',
      readyAt: '16:05',
      readyWaitMin: 46,
      etaLabel: 'Au comptoir',
      remindersCount: 1,
      proof: {
        note: 'Vitre fissurée coin supérieur gauche, châssis OK.',
        quoteAmountDh: 850,
        quoteStatus: 'accepte',
        stage: 'pret',
      },
    },
    {
      id: 'waj-2',
      code: 'W-102',
      name: 'Youssef',
      detail: 'Samsung S24 · Batterie (20 min)',
      phone: '06 70 12 45 12',
      stage: 'en_cours',
      createdAt: '16:20',
      etaLabel: 'Environ 15 min',
      remindersCount: 0,
      proof: {
        note: 'Batterie gonflée constatée à l’ouverture.',
        quoteAmountDh: 450,
        quoteStatus: 'en_attente',
        stage: 'diagnostic',
      },
    },
    {
      id: 'waj-3',
      code: 'W-103',
      name: 'Salim',
      detail: 'Xiaomi 13 · Diagnostic',
      phone: '06 71 88 03 90',
      stage: 'depose',
      createdAt: '16:40',
      etaLabel: 'Environ 30 min',
      remindersCount: 0,
    },
    {
      id: 'waj-4',
      code: 'W-104',
      name: 'Adam',
      detail: 'MacBook Air · Connecteur charge',
      phone: '06 66 40 21 77',
      stage: 'depose',
      createdAt: '16:48',
      etaLabel: 'Environ 45 min',
      remindersCount: 0,
    },
    {
      id: 'waj-5',
      code: 'W-105',
      name: 'Karim',
      detail: 'iPhone 13 · Port charge',
      phone: '06 64 55 21 09',
      stage: 'recupere',
      createdAt: '13:15',
      readyAt: '13:55',
      pickedUpAt: '14:20',
      remindersCount: 0,
    },
  ];
}

export function getNextWajedStage(stage: WajedStage): WajedStage | null {
  if (stage === 'depose') return 'en_cours';
  if (stage === 'en_cours') return 'pret';
  if (stage === 'pret') return 'recupere';
  return null;
}

export function createWajedItem(
  state: DemoState,
  payload: {
    name: string;
    detail?: string;
    phone?: string;
    etaLabel?: string;
    quoteAmountDh?: number;
    photoUrl?: string;
    note?: string;
    visitor?: boolean;
  },
  actor: Member,
  time: string,
): { next: DemoState; item: WajedItem; notice: string } {
  const boardPattern: 'wajed' | 'commande' | 'resultat' = isBoardPattern(state.pattern)
    ? state.pattern
    : 'wajed';
  const { code, nextSeq } = nextWajedCode(boardPattern, state.wajedSeq);
  const meta = PATTERN_META[boardPattern];
  const proof: TicketProof | undefined =
    payload.photoUrl || payload.note || (payload.quoteAmountDh && payload.quoteAmountDh > 0)
      ? {
          photoUrl: payload.photoUrl,
          note: payload.note?.trim() || undefined,
          quoteAmountDh: payload.quoteAmountDh && payload.quoteAmountDh > 0 ? Math.round(payload.quoteAmountDh) : undefined,
          quoteStatus: payload.quoteAmountDh && payload.quoteAmountDh > 0 ? 'en_attente' : 'aucun',
          stage: 'depose',
          updatedAt: time,
        }
      : undefined;

  const item: WajedItem = {
    id: `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    code,
    name: payload.name.trim(),
    detail: payload.detail?.trim() || undefined,
    phone: payload.phone?.trim() || undefined,
    stage: 'depose',
    createdAt: time,
    etaLabel:
      payload.etaLabel?.trim() ||
      (boardPattern === 'commande'
        ? 'Prêt dans 15 min'
        : boardPattern === 'resultat'
          ? 'Sous 24h'
          : 'Environ 30 min'),
    remindersCount: 0,
    visitor: payload.visitor,
    proof,
  };

  const label = meta.confidential ? code : `${code} (${item.name})`;
  return {
    next: {
      ...state,
      wajedSeq: nextSeq,
      wajedItems: [item, ...state.wajedItems],
      visitorWajedId: payload.visitor ? item.id : state.visitorWajedId,
      visitorReviewSubmitted: payload.visitor ? false : state.visitorReviewSubmitted,
      journal: [
        {
          id: `j-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          time,
          author: actor.name,
          role: actor.role,
          message: `a créé ${label}${item.proof?.quoteAmountDh ? ` · devis ${item.proof.quoteAmountDh} DH` : ''}`,
          tag: 'wajed' as const,
        },
        ...state.journal,
      ].slice(0, 18),
    },
    item,
    notice: `Ticket ${code} créé${item.proof?.quoteAmountDh ? ` avec devis ${item.proof.quoteAmountDh} DH` : ''}.`,
  };
}

export function advanceWajedStage(
  state: DemoState,
  itemId: string,
  targetStage: WajedStage | undefined,
  actor: Member,
  time: string,
): { next: DemoState; notice: string; tone: 'success' | 'info' | 'warning'; smsSentNow: boolean } {
  const boardPattern: 'wajed' | 'commande' | 'resultat' = isBoardPattern(state.pattern)
    ? state.pattern
    : 'wajed';
  const meta = PATTERN_META[boardPattern];
  const current = state.wajedItems.find((i) => i.id === itemId);
  if (!current) {
    return { next: state, notice: 'Ticket introuvable.', tone: 'warning', smsSentNow: false };
  }

  const nextStage = targetStage ?? getNextWajedStage(current.stage);
  if (!nextStage || nextStage === current.stage) {
    return { next: state, notice: 'Aucune transition disponible.', tone: 'info', smsSentNow: false };
  }

  const enteringReady = nextStage === 'pret' && current.stage !== 'pret';
  const smsSentNow = enteringReady && state.smsRemaining > 0;

  const updated: WajedItem = {
    ...current,
    stage: nextStage,
    readyAt: enteringReady ? time : current.readyAt,
    readyWaitMin: enteringReady ? 0 : current.readyWaitMin,
    pickedUpAt: nextStage === 'recupere' ? time : current.pickedUpAt,
    proof: current.proof
      ? {
          ...current.proof,
          stage:
            nextStage === 'pret' || nextStage === 'recupere'
              ? 'pret'
              : nextStage === 'en_cours'
                ? 'diagnostic'
                : 'depose',
          updatedAt: time,
        }
      : undefined,
  };

  const displayTarget = meta.confidential ? current.code : `${current.code} (${current.name})`;
  const logMsg = enteringReady
    ? `a marqué ${displayTarget} « ${meta.stageLabels.pret} »${smsSentNow ? ` · alerte ${state.notifChannel === 'whatsapp' ? 'WhatsApp' : 'SMS'} envoyée` : ''}`
    : nextStage === 'recupere'
      ? `a remis ${displayTarget} (${meta.stageLabels.recupere})`
      : `a passé ${displayTarget} en « ${meta.stageLabels[nextStage]} »`;

  const isVisitorPickedUp = state.visitorWajedId === itemId && nextStage === 'recupere';

  return {
    next: {
      ...state,
      smsRemaining: smsSentNow ? Math.max(0, state.smsRemaining - 1) : state.smsRemaining,
      wajedItems: state.wajedItems.map((i) => (i.id === itemId ? updated : i)),
      visitorReviewSubmitted: isVisitorPickedUp ? false : state.visitorReviewSubmitted,
      journal: [
        {
          id: `j-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          time,
          author: actor.name,
          role: actor.role,
          message: logMsg,
          tag: (enteringReady ? 'whatsapp' : 'wajed') as 'whatsapp' | 'wajed',
        },
        ...state.journal,
      ].slice(0, 18),
    },
    notice: enteringReady
      ? `${displayTarget} est prêt — alerte ${state.notifChannel === 'whatsapp' ? 'WhatsApp' : 'SMS'} envoyée et affichée sur l’Écran TV.`
      : nextStage === 'recupere'
        ? `${displayTarget} remis avec succès.`
        : `${displayTarget} passé en « ${meta.stageLabels[nextStage]} ».`,
    tone: enteringReady || nextStage === 'recupere' ? 'success' : 'info',
    smsSentNow,
  };
}

export function remindWajedItem(
  state: DemoState,
  itemId: string,
  actor: Member,
  time: string,
): { next: DemoState; notice: string } {
  const boardPattern: 'wajed' | 'commande' | 'resultat' = isBoardPattern(state.pattern)
    ? state.pattern
    : 'wajed';
  const meta = PATTERN_META[boardPattern];
  const current = state.wajedItems.find((i) => i.id === itemId);
  if (!current) return { next: state, notice: 'Ticket introuvable.' };

  const smsUsed = state.smsRemaining > 0;
  const displayTarget = meta.confidential ? current.code : `${current.code} (${current.name})`;
  const count = current.remindersCount + 1;

  return {
    next: {
      ...state,
      smsRemaining: smsUsed ? Math.max(0, state.smsRemaining - 1) : state.smsRemaining,
      wajedItems: state.wajedItems.map((i) =>
        i.id === itemId ? { ...i, remindersCount: count } : i,
      ),
      journal: [
        {
          id: `j-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          time,
          author: actor.name,
          role: actor.role,
          message: `a relancé ${displayTarget} (#${count}) via ${state.notifChannel === 'whatsapp' ? 'WhatsApp' : 'SMS'}`,
          tag: 'whatsapp' as const,
        },
        ...state.journal,
      ].slice(0, 18),
    },
    notice: `Relance #${count} envoyée pour ${displayTarget}.`,
  };
}

export function updateWajedProof(
  state: DemoState,
  itemId: string,
  proof: TicketProof,
  actor: Member,
  time: string,
): { next: DemoState; notice: string } {
  const current = state.wajedItems.find((i) => i.id === itemId);
  if (!current) return { next: state, notice: 'Dossier introuvable.' };

  const nextStage: WajedStage =
    proof.stage === 'pret' && current.stage !== 'recupere'
      ? 'pret'
      : proof.stage === 'diagnostic' && current.stage === 'depose'
        ? 'en_cours'
        : current.stage;

  return {
    next: {
      ...state,
      wajedItems: state.wajedItems.map((i) =>
        i.id === itemId
          ? {
              ...i,
              stage: nextStage,
              readyAt: nextStage === 'pret' && !i.readyAt ? time : i.readyAt,
              proof: { ...proof, updatedAt: time },
            }
          : i,
      ),
      journal: [
        {
          id: `j-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          time,
          author: actor.name,
          role: actor.role,
          message: `a mis à jour le dossier ${current.code}${proof.quoteAmountDh ? ` · devis ${proof.quoteAmountDh} DH` : ''}`,
          tag: 'devis' as const,
        },
        ...state.journal,
      ].slice(0, 18),
    },
    notice: `Dossier ${current.code} mis à jour.`,
  };
}

export function respondToWajedQuote(
  state: DemoState,
  itemId: string,
  accepted: boolean,
  time: string,
): { next: DemoState; notice: string; tone: 'success' | 'warning' } {
  const current = state.wajedItems.find((i) => i.id === itemId);
  if (!current || !current.proof) {
    return { next: state, notice: 'Devis introuvable.', tone: 'warning' };
  }
  const amount = current.proof.quoteAmountDh ?? 0;

  return {
    next: {
      ...state,
      wajedItems: state.wajedItems.map((i) =>
        i.id === itemId && i.proof
          ? {
              ...i,
              stage: accepted && i.stage === 'depose' ? 'en_cours' : i.stage,
              proof: {
                ...i.proof,
                quoteStatus: accepted ? 'accepte' : 'refuse',
                stage: accepted ? 'diagnostic' : i.proof.stage,
                updatedAt: time,
              },
            }
          : i,
      ),
      journal: [
        {
          id: `j-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          time,
          author: current.name,
          role: 'lecture' as const,
          message: accepted
            ? `a validé le devis ${current.code}${amount ? ` (${amount} DH)` : ''} en 1 clic`
            : `a refusé le devis ${current.code}${amount ? ` (${amount} DH)` : ''}`,
          tag: 'devis' as const,
        },
        ...state.journal,
      ].slice(0, 18),
    },
    notice: accepted
      ? `Devis ${current.code} validé${amount ? ` (${amount} DH)` : ''} ! L’équipe démarre.`
      : `Devis ${current.code} refusé. L’équipe vous recontacte.`,
    tone: accepted ? 'success' : 'warning',
  };
}

export function filterWajedItems(items: WajedItem[], query: string): WajedItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (item) =>
      item.code.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      (item.detail ?? '').toLowerCase().includes(q) ||
      (item.phone ?? '').toLowerCase().includes(q),
  );
}

/** Strict privacy gate: hides sensitive details and full names on public screens & TV for Résultat prêt. */
export function getPublicWajedLabel(
  item: WajedItem,
  pattern: NoubtechPattern,
): { code: string; primary: string; secondary: string; isConfidential: boolean } {
  if (pattern === 'resultat') {
    return {
      code: item.code,
      primary: item.code,
      secondary:
        item.stage === 'pret'
          ? 'Résultat disponible au comptoir'
          : item.stage === 'recupere'
            ? 'Dossier remis'
            : 'Traitement en cours',
      isConfidential: true,
    };
  }
  return {
    code: item.code,
    primary: item.name,
    secondary: item.detail ?? (item.stage === 'pret' ? 'Prêt à récupérer' : item.etaLabel ?? 'En cours'),
    isConfidential: false,
  };
}

export interface WajedTvSnapshot {
  readyItems: WajedItem[];
  preparingItems: WajedItem[];
  readySignature: string;
}

export function buildWajedTvSnapshot(items: WajedItem[]): WajedTvSnapshot {
  const readyItems = items.filter((i) => i.stage === 'pret');
  const preparingItems = items.filter((i) => i.stage === 'en_cours' || i.stage === 'depose');
  const readySignature = readyItems
    .map((i) => i.id)
    .sort()
    .join('|');
  return { readyItems, preparingItems, readySignature };
}

/** Channel message tailored to Wajed / Commande prête / Résultat prêt with strict confidentiality. */
export function formatWajedMessage(
  item: WajedItem,
  pattern: 'wajed' | 'commande' | 'resultat',
  shopName: string,
  lang: MessageLang,
): string {
  if (pattern === 'resultat') {
    if (lang === 'darija') {
      return `Salam ! Dossier ${item.code} f ${shopName} wajed. Tqder tji takhdo mn l’accueil.`;
    }
    if (lang === 'francais') {
      return `Bonjour, votre résultat (${item.code}) est disponible à l’accueil de ${shopName}. Aucun détail sensible n’est transmis par message.`;
    }
    return `Salam ! Résultat ${item.code} disponible chez ${shopName} (sans détail sensible).`;
  }

  if (pattern === 'commande') {
    if (item.stage === 'pret') {
      if (lang === 'darija') {
        return `Salam ! Commande ${item.code} wajda f ${shopName} — merhba bik tji takhdha !`;
      }
      if (lang === 'francais') {
        return `Bonjour ${item.name}, votre commande ${item.code} est prête chez ${shopName}. Vous pouvez venir la retirer.`;
      }
      return `Salam ${item.name} ! Commande ${item.code} prête (wajda) chez ${shopName}.`;
    }
    return lang === 'darija'
      ? `Salam ${item.name} ! Commande ${item.code} f ${shopName} katwjed (${item.etaLabel ?? '10 min'}).`
      : `Bonjour ${item.name}, commande ${item.code} enregistrée chez ${shopName} (${item.etaLabel ?? 'prêt bientôt'}).`;
  }

  // Wajed
  if (item.stage === 'pret') {
    if (lang === 'darija') {
      return `Salam ${item.name} ! ${item.code} wajed f ${shopName} — aji takhdo mlli tsalit !`;
    }
    if (lang === 'francais') {
      return `Bonjour ${item.name}, c’est prêt ! Votre dépôt ${item.code} vous attend chez ${shopName}.`;
    }
    return `Salam ${item.name} ! ${item.code} est prêt (wajed) chez ${shopName} — viens le récupérer.`;
  }

  return lang === 'darija'
    ? `Salam ${item.name} ! Ticket dépôt ${item.code} f ${shopName} msjel. Radi n3l mok mlli ykoun wajed.`
    : `Bonjour ${item.name}, dépôt ${item.code} enregistré chez ${shopName}. Vous recevrez un message dès qu’il est prêt.`;
}
