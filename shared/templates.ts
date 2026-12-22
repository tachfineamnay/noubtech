export type Mode = 'nouba' | 'wajed';
export type Pattern = Mode | 'commande' | 'resultat';
export type Status = 'route'|'present'|'late'|'active'|'done'|'absent'|'cancelled'|'deposited'|'waiting'|'soon'|'ready'|'picked_up'|'unclaimed'|'reserved'|'no_show';
type Field = { key: string; label: string; max: number; kind?: 'integer' };
type Template = {
  name: string;
  pattern: Pattern;
  resource: string;
  services: [string, number][];
  fields: Field[];
  poster: string;
  ready: string;
  sms: string;
};
const plate = [{ key: 'plate', label: 'Plaque d’immatriculation', max: 24 }];
const device = [{key:'device',label:'Appareil',max:60},{key:'issue',label:'Panne (description courte)',max:120}];
const queuePoster = 'Scanne, vois ton tour.';
const dropPoster = 'Khalliha, sir qdi gharadek, mli twjed n3ayto lik.';
function template(name: string, pattern: Pattern, resource: string, services: [string, number][], fields: Field[] = [], ready = 'Prêt'): Template {
  return { name, pattern, resource, services, fields, ready, poster: pattern === 'nouba' ? queuePoster : dropPoster,
    sms: pattern === 'resultat' ? 'Votre résultat est disponible.' : pattern === 'commande' ? 'Votre commande est disponible.' : 'Votre dépôt est prêt.' };
}
export const templates: Record<string, Template> = {
  lavage: template('Lavage auto', 'wajed', 'Poste', [['Lavage extérieur',20],['Complet',35]], plate, 'Véhicule prêt'),
  garage: template('Garage et mécanicien', 'wajed', 'Poste', [['Diagnostic',45],['Entretien',60]], plate, 'Véhicule prêt'),
  reparation: template('Réparation téléphone et PC', 'wajed', 'Atelier', [['Diagnostic',30],['Réparation',60]], device, 'Appareil prêt'),
  pressing: template('Pressing', 'wajed', 'Poste', [['Nettoyage',45],['Repassage',20]], [{key:'pieces',label:'Nombre de pièces',max:4,kind:'integer'}], 'Linge prêt'),
  opticien: template('Opticien', 'commande', 'Atelier', [['Montage',45],['Ajustement',15]], [], 'Commande prête'),
  laboratoire: template('Laboratoire', 'resultat', 'Poste', [['Résultat',60]], [], 'Résultat prêt'),
  radiologie: template('Radiologie', 'resultat', 'Poste', [['Résultat',60]], [], 'Résultat prêt'),
  pharmacie: template('Pharmacie', 'commande', 'Comptoir', [['Préparation',15]], [], 'Commande prête'),
  carrosserie: template('Carrosserie', 'wajed', 'Atelier', [['Diagnostic',30],['Intervention',120]], plate, 'Véhicule prêt'),
  controle: template('Contrôle technique', 'nouba', 'Piste', [['Contrôle',25],['Contre-visite',15]], plate),
  toilettage: template('Toilettage animalier', 'wajed', 'Poste', [['Toilettage',60],['Bain',30]], [{key:'animal',label:'Animal',max:60}], 'Toilettage terminé'),
  coiffeur: template('Coiffeur et barbier', 'nouba', 'Chaise', [['Coupe',25],['Barbe',15],['Coupe et barbe',35]]),
  cabinet: template('Dentiste et kiné', 'nouba', 'Salle', [['Séance',30]]),
};
export const statusLabels: Record<Status, string> = {
  route: 'En route', present: 'Présent', late: 'Retardé', active: 'Commencé', done: 'Terminé', absent: 'Absent',
  cancelled: 'Annulé', deposited: 'Déposé', waiting: 'En attente', soon: 'Bientôt prêt', ready: 'Prêt',
  picked_up: 'Récupéré', unclaimed: 'Non récupéré', reserved: 'Réservé', no_show: 'Non présenté',
};
export function label(status: Status, templateId: string) {
  return status === 'ready' ? templates[templateId]?.ready ?? statusLabels.ready : statusLabels[status];
}
export const wajedActions: Partial<Record<Status, Status[]>> = {
  deposited: ['waiting','active'], waiting: ['active'], active: ['soon','ready'], soon: ['ready'], ready: ['picked_up','unclaimed'], unclaimed: ['picked_up'],
};
