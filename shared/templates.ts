export type Mode = 'nouba' | 'wajed';
export type Pattern = Mode | 'commande' | 'resultat';
export type Accent = 'indigo' | 'azur' | 'ocean' | 'prune';
export type Status = 'requested'|'route'|'present'|'late'|'called'|'active'|'done'|'absent'|'cancelled'|'deposited'|'waiting'|'soon'|'ready'|'picked_up'|'unclaimed'|'reserved'|'no_show';
export type Presence = 'unknown' | 'on_site' | 'remote' | 'delayed';
export type TicketOrigin = 'counter' | 'onsite_qr' | 'remote' | 'whatsapp' | 'instagram';
export const REMOTE_ORIGINS: ReadonlySet<TicketOrigin> = new Set(['remote', 'whatsapp', 'instagram']);
export const originLabels: Record<TicketOrigin, string> = {
  counter: 'Comptoir',
  onsite_qr: 'Sur place · QR',
  remote: 'À distance',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
};
export const TERMINAL_STATUSES: readonly Status[] = ['done', 'picked_up', 'absent', 'cancelled', 'no_show'];
export const ACTIVE_STATUSES: readonly Status[] = ['requested', 'route', 'present', 'late', 'called', 'active', 'deposited', 'waiting', 'soon', 'ready', 'unclaimed', 'reserved'];
type Field = { key: string; label: string; max: number; kind?: 'integer' };
export type Template = {
  name: string;
  version: number;
  pattern: Pattern;
  featured: boolean;
  categoryLabel: string;
  resource: string;
  services: [string, number][];
  fields: Field[];
  poster: string;
  posterHeadline: string;
  posterSub: string;
  posterCta: string;
  posterPlacements: [string, string, string];
  defaultAccent: Accent;
  confidential?: boolean;
  ready: string;
  sms: string;
};
const plate = [{ key: 'plate', label: 'Plaque d’immatriculation', max: 24 }];
const device = [{ key: 'device', label: 'Appareil', max: 60 }, { key: 'issue', label: 'Panne (description courte)', max: 120 }];
const queuePoster = 'Scanne, vois ton tour.';
const dropPoster = 'Khalliha, sir qdi gharadek, mli twjed n3ayto lik.';
const patternLabels: Record<Pattern, string> = {
  nouba: 'Nouba · File et créneaux',
  wajed: 'Wajed · Dépôt et retrait',
  commande: 'Wajed · Commande prête',
  resultat: 'Wajed · Résultat prêt',
};
type TemplateOptions = {
  featured?: boolean;
  posterHeadline?: string;
  posterSub?: string;
  posterCta?: string;
  posterPlacements?: [string, string, string];
  defaultAccent?: Accent;
  confidential?: boolean;
};
function template(
  name: string,
  pattern: Pattern,
  resource: string,
  services: [string, number][],
  fields: Field[] = [],
  ready = 'Prêt',
  options: TemplateOptions = {},
  version = 1,
): Template {
  const isQueue = pattern === 'nouba';
  const defaultHeadline = isQueue ? 'Ma tb9ach tsenna' : pattern === 'resultat' ? 'Suivez votre résultat' : 'Wajed mli tkoun prêt';
  const defaultSub = isQueue ? 'Chouf ch7al ba9i 9oddamk · Daba wla men be3d' : pattern === 'resultat' ? 'Scan discret, notification dès disponibilité' : dropPoster;
  const defaultPlacements: [string, string, string] = isQueue ? ['Vitrine', 'Comptoir', 'Miroir'] : ['Comptoir', 'Vitrine', 'Salle'];
  return {
    name,
    version,
    pattern,
    featured: options.featured ?? false,
    categoryLabel: patternLabels[pattern],
    resource,
    services,
    fields,
    ready,
    poster: isQueue ? queuePoster : dropPoster,
    posterHeadline: options.posterHeadline ?? defaultHeadline,
    posterSub: options.posterSub ?? defaultSub,
    posterCta: options.posterCta ?? 'Scannez avec votre téléphone, sans application',
    posterPlacements: options.posterPlacements ?? defaultPlacements,
    defaultAccent: options.defaultAccent ?? 'indigo',
    confidential: options.confidential,
    sms: pattern === 'resultat' ? 'Votre résultat est disponible.' : pattern === 'commande' ? 'Votre commande est disponible.' : 'Votre dépôt est prêt.',
  };
}
export function templateVersion(templateId: string): number {
  return templates[templateId]?.version ?? 1;
}
export const templates: Record<string, Template> = {
  coiffeur: template('Coiffeur et barbier', 'nouba', 'Chaise', [['Coupe',25],['Barbe',15],['Coupe et barbe',35]], [], 'Prêt', {
    featured: true,
    posterHeadline: 'Ma tb9ach tsenna',
    posterSub: 'Chouf ch7al ba9i 9oddamk · Daba wla men be3d',
    posterCta: 'Scan b telephonek, bla application',
    posterPlacements: ['Vitrine', 'Comptoir', 'Miroir'],
    defaultAccent: 'indigo',
  }),
  lavage: template('Lavage auto', 'wajed', 'Poste', [['Lavage extérieur',20],['Complet',35]], plate, 'Véhicule prêt', {
    featured: true,
    posterHeadline: 'Khalliha tghsel',
    posterSub: 'Sir qdi gharadek, mli twjed n3ayto lik',
    posterCta: 'Scan b telephonek, bla application',
    posterPlacements: ['Entrée', 'Comptoir', 'Salle d’attente'],
    defaultAccent: 'azur',
  }),
  garage: template('Garage et mécanicien', 'wajed', 'Poste', [['Diagnostic',45],['Entretien',60]], plate, 'Véhicule prêt', {
    featured: true,
    posterHeadline: 'Suivez votre véhicule',
    posterSub: 'Alerte dès que l’intervention est prête',
    posterCta: 'Scannez avec votre téléphone, sans application',
    posterPlacements: ['Accueil', 'Atelier', 'Vitrine'],
    defaultAccent: 'indigo',
  }),
  reparation: template('Réparation téléphone et PC', 'wajed', 'Atelier', [['Diagnostic',30],['Réparation',60]], device, 'Appareil prêt', {
    featured: true,
    posterHeadline: 'Suivez votre réparation',
    posterSub: 'Notification avec code de retrait sécurisé',
    posterCta: 'Scannez avec votre téléphone, sans application',
    posterPlacements: ['Comptoir', 'Vitrine', 'Atelier'],
    defaultAccent: 'indigo',
  }),
  pressing: template('Pressing', 'wajed', 'Poste', [['Nettoyage',45],['Repassage',20]], [{key:'pieces',label:'Nombre de pièces',max:4,kind:'integer'}], 'Linge prêt', {
    featured: true,
    posterHeadline: 'Votre linge est suivi',
    posterSub: 'Alerte immédiate dès que tout est prêt',
    posterCta: 'Scannez avec votre téléphone, sans application',
    posterPlacements: ['Comptoir', 'Vitrine', 'Caisse'],
    defaultAccent: 'ocean',
  }),
  cabinet: template('Dentiste et kiné', 'nouba', 'Salle', [['Séance',30]], [], 'Prêt', {
    featured: true,
    confidential: true,
    posterHeadline: 'Suivez votre tour',
    posterSub: 'Créneaux confirmés et attente transparente',
    posterCta: 'Scannez avec votre téléphone, sans application',
    posterPlacements: ['Accueil', 'Salle d’attente', 'Vitrine'],
    defaultAccent: 'ocean',
  }),
  laboratoire: template('Laboratoire', 'resultat', 'Poste', [['Résultat',60]], [], 'Résultat prêt', {
    featured: true,
    confidential: true,
    posterHeadline: 'Votre résultat prêt',
    posterSub: 'Suivi confidentiel par code de retrait unique',
    posterCta: 'Scannez avec votre téléphone, sans application',
    posterPlacements: ['Accueil', 'Guichet', 'Salle d’attente'],
    defaultAccent: 'azur',
  }),
  opticien: template('Opticien', 'commande', 'Atelier', [['Montage',45],['Ajustement',15]], [], 'Commande prête', {
    featured: true,
    posterHeadline: 'Vos lunettes prêtes',
    posterSub: 'Alerte dès la fin du montage en atelier',
    posterCta: 'Scannez avec votre téléphone, sans application',
    posterPlacements: ['Comptoir', 'Vitrine', 'Atelier'],
    defaultAccent: 'prune',
  }),
  radiologie: template('Radiologie', 'resultat', 'Poste', [['Résultat',60]], [], 'Résultat prêt', {
    confidential: true,
    posterHeadline: 'Suivi de votre résultat',
    posterSub: 'Accès confidentiel par lien privé unique',
    posterPlacements: ['Accueil', 'Guichet', 'Salle d’attente'],
    defaultAccent: 'azur',
  }),
  pharmacie: template('Pharmacie', 'commande', 'Comptoir', [['Préparation',15]], [], 'Commande prête', {
    confidential: true,
    posterHeadline: 'Votre préparation prête',
    posterSub: 'Notification discrète sans détail médical',
    posterPlacements: ['Comptoir', 'Vitrine', 'Guichet'],
    defaultAccent: 'ocean',
  }),
  carrosserie: template('Carrosserie', 'wajed', 'Atelier', [['Diagnostic',30],['Intervention',120]], plate, 'Véhicule prêt', {
    posterHeadline: 'Suivez votre véhicule',
    posterSub: 'Notification dès la sortie d’atelier',
    defaultAccent: 'indigo',
  }),
  controle: template('Contrôle technique', 'nouba', 'Piste', [['Contrôle',25],['Contre-visite',15]], plate, 'Prêt', {
    posterHeadline: 'Ma tb9ach tsenna',
    posterSub: 'Position réelle sur la piste et créneaux',
    posterPlacements: ['Accueil', 'Piste', 'Vitrine'],
    defaultAccent: 'azur',
  }),
  toilettage: template('Toilettage animalier', 'wajed', 'Poste', [['Toilettage',60],['Bain',30]], [{key:'animal',label:'Animal',max:60}], 'Toilettage terminé', {
    posterHeadline: 'Toilettage en direct',
    posterSub: 'Alerte dès que votre compagnon est prêt',
    defaultAccent: 'prune',
  }),
};
export const featuredTemplateIds = Object.entries(templates)
  .filter(([, item]) => item.featured)
  .map(([id]) => id);
export const extendedTemplateIds = Object.entries(templates)
  .filter(([, item]) => !item.featured)
  .map(([id]) => id);
export const statusLabels: Record<Status, string> = {
  requested: 'Demande envoyée', route: 'En route', present: 'Présent', late: 'Retardé', called: 'Appelé', active: 'En cours', done: 'Terminé', absent: 'Absent',
  cancelled: 'Annulé', deposited: 'Déposé', waiting: 'En attente', soon: 'Bientôt prêt', ready: 'Prêt',
  picked_up: 'Récupéré', unclaimed: 'Non récupéré', reserved: 'Réservé', no_show: 'Non présenté',
};
export const presenceLabels: Record<Presence, string> = {
  unknown: 'Présence non confirmée',
  on_site: 'Sur place',
  remote: 'À distance',
  delayed: 'En retard',
};
export function label(status: Status, templateId: string) {
  return status === 'ready' ? templates[templateId]?.ready ?? statusLabels.ready : statusLabels[status];
}
export const wajedActions: Partial<Record<Status, Status[]>> = {
  deposited: ['waiting','active'], waiting: ['active'], active: ['soon','ready'], soon: ['ready'], ready: ['picked_up','unclaimed'], unclaimed: ['picked_up'],
};
export const noubaActions: Partial<Record<Status, Status[]>> = {
  reserved: ['present', 'cancelled', 'no_show'],
  route: ['present', 'late', 'called', 'active', 'absent', 'cancelled'],
  present: ['late', 'called', 'active', 'absent', 'cancelled'],
  late: ['present', 'called', 'active', 'absent', 'cancelled'],
  called: ['active', 'late', 'absent', 'cancelled'],
  active: ['done'],
};
// Une demande Vitrine n’entre dans la file ou l’atelier qu’après confirmation du pro.
const requestActions: Record<Mode, Status[]> = { nouba: ['route', 'reserved', 'cancelled'], wajed: ['waiting', 'cancelled'] };
export function isTransitionAllowed(mode: Mode, from: Status, to: Status): boolean {
  if (from === 'requested') return requestActions[mode].includes(to);
  const table = mode === 'wajed' ? wajedActions : noubaActions;
  return Boolean(table[from]?.includes(to));
}
export function presenceForStatus(status: Status, current: Presence = 'unknown'): Presence {
  if (status === 'present' || status === 'active' || status === 'done' || status === 'picked_up') return 'on_site';
  if (status === 'route' || status === 'reserved') return 'remote';
  if (status === 'late') return 'delayed';
  return current;
}
