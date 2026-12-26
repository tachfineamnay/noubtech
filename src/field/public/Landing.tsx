import { useState } from 'react';
import { featuredTemplateIds, templates } from '../../../shared/templates';
import { ShopMonogram } from '../Brand';
import { t } from '../lang';
import { InteractiveDemos } from './InteractiveDemos';
import { LifecycleStepper } from './Public';

const tradeBenefits: Record<string, string> = {
  coiffeur: 'Vos clients voient les personnes devant eux et choisissent leur coiffeur ou un créneau Men be3d sans appeler.',
  lavage: 'Fini les voitures garées en double file : le client dépose, va faire ses courses et reçoit son code de retrait.',
  garage: 'Suivi clair entre diagnostic et véhicule prêt, avec moins d’appels répétitifs à l’atelier.',
  reparation: 'Numéro d’appareil enregistré, code de retrait à usage unique pour remettre le téléphone ou PC à la bonne personne.',
  pressing: 'Nombre de pièces noté au dépôt, rappel unique si le linge attend au comptoir et retrait vérifié par code.',
  cabinet: 'Accueil apaisé, créneaux protégés à l’arrivée et confidentialité stricte des libellés publics.',
  laboratoire: 'Suivi discret par lien privé et code unique : aucun résultat médical n’apparaît sur l’écran public.',
  opticien: 'Vos clients suivent le montage ou l’ajustement de leurs lunettes et reçoivent un avis dès disponibilité.',
};

export const faqItems: [string, string][] = [
  [
    'Mes clients doivent-ils télécharger une application ou créer un compte ?',
    'Non. Un simple scan du QR avec la caméra du téléphone ouvre immédiatement le suivi Web dans le navigateur, sans application et sans inscription.',
  ],
  [
    'Puis-je utiliser uniquement Nouba, Wajed ou Avis Daba ?',
    'Oui. Chaque module s’active et se désactive séparément, à la création du commerce puis dans les réglages. Vous pouvez aussi les combiner sur un seul ticket.',
  ],
  [
    'Comment fonctionne la gratuité et quand dois-je payer ?',
    'Le QR, l’affiche A4 à votre marque, le suivi en direct, la gestion d’équipe et les tableaux de bord sont gratuits. Les packs prépayés servent uniquement à prévenir vos clients par SMS ou WhatsApp, sur demande depuis votre espace pro.',
  ],
  [
    'La publicité est-elle affichée aux clients des commerces Premium ?',
    'Jamais. La publicité est interdite côté serveur en offre Premium, et désactivée pour tous pendant le pilote.',
  ],
  [
    'Avis Daba filtre-t-il les clients mécontents ?',
    'Non. L’écran propose à égalité un lien direct vers votre fiche Google et un canal de retour privé vers le commerce, sans sélection par note ni incitation.',
  ],
  [
    'Comment est protégée la confidentialité dans les cabinets et laboratoires ?',
    'Les liens de suivi sont privés et révocables, aucun téléphone ni détail sensible n’est affiché publiquement, et le retrait Wajed est protégé par code unique temporairement verrouillé après plusieurs essais erronés.',
  ],
];

export function Landing() {
  const [selectedTrade, setSelectedTrade] = useState<string>(featuredTemplateIds[0]);
  const activeTemplate = templates[selectedTrade];
  const tradeAccent = activeTemplate.defaultAccent;

  return (
    <div className="field-landing-page">
      <section className="field-landing-hero" aria-labelledby="hero-heading">
        <div className="field-card field-landing field-stack">
          <h1 id="hero-heading">{t('Ma tb9ach tsenna')}</h1>
          <p className="field-muted field-landing-lead">
            {t('Vos clients scannent le QR de votre commerce, suivent leur tour ou leur dépôt sur leur téléphone et reviennent au bon moment. Rien à installer, aucun compte à créer pour eux.')}
          </p>
          <div className="field-row">
            <a className="field-button" href="/pro/nouveau">{t('Créer mon commerce')}</a>
            <a className="field-button secondary" href="#demos">{t('Essayer la démo')}</a>
          </div>
          <p className="field-muted field-meta-line">
            {t('Gratuit pour démarrer, avec votre affiche A4 prête à imprimer.')}
          </p>
        </div>

        <aside className="field-card field-ticket-hero field-stack" aria-label={t('Exemple de ticket client')}>
          <div className="field-row field-identity">
            <ShopMonogram name="Salon Yassine" />
            <div><strong>Salon Yassine</strong><p className="field-muted">Casablanca</p></div>
          </div>
          <div className="field-row-between">
            <h2>{t('Ticket de Karim')}</h2>
            <p className="field-status field-status-pill">{t('En route')}</p>
          </div>
          <LifecycleStepper mode="nouba" status="route" />
          <div className="field-ticket-now">
            <div>
              <p className="field-position field-tabular">{t('Position 3')}</p>
              <p className="field-muted">{t('Avant vous : 2 sur place')}</p>
            </div>
            <dl className="field-grid field-metrics">
              <div><dt>{t('Attente estimée')}</dt><dd className="field-tabular">{t('12 à 20 min')}</dd></div>
            </dl>
          </div>
          <p className="field-muted field-meta-line">{t('Exemple de ce que voit votre client sur son téléphone.')}</p>
        </aside>
      </section>

      <section className="field-stack" aria-labelledby="etapes-heading">
        <h2 id="etapes-heading">{t('Comment ça marche')}</h2>
        <ol className="field-flow-list">
          <li>
            <strong>{t('Le client scanne votre QR')}</strong>
            <span>{t('Il choisit son service, tout de suite (Daba) ou sur un créneau (Men be3d).')}</span>
          </li>
          <li>
            <strong>{t('Il suit son ticket')}</strong>
            <span>{t('Il voit sa position et une attente estimée, puis une alerte quand vous l’appelez.')}</span>
          </li>
          <li>
            <strong>{t('Il revient au bon moment')}</strong>
            <span>{t('Un code à 6 chiffres protège le retrait des dépôts. Vous pouvez ensuite l’inviter à donner son avis.')}</span>
          </li>
        </ol>
      </section>

      <section id="produits" className="field-stack" aria-labelledby="produits-heading">
        <div className="field-section-head">
          <h2 id="produits-heading">{t('Activez ce dont votre commerce a besoin')}</h2>
          <p className="field-muted">{t('Chaque module fonctionne seul ou avec les deux autres.')}</p>
        </div>

        <div className="field-products-bento">
          <article className="field-card field-stack">
            <h3>{t('Nouba, pour la file d’attente')}</h3>
            <p className="field-muted">
              {t('File immédiate et créneaux sur la même journée, pour coiffeurs, cabinets et tous les métiers sur place.')}
            </p>
            <ul className="field-clean-list">
              <li>{t('Le client confirme sa présence ou signale un retard')}</li>
              <li>{t('Chaque poste ou employé a sa propre file')}</li>
              <li>{t('Toute priorité est justifiée et notée au journal')}</li>
            </ul>
            <div><a className="field-button secondary" href="/pro/nouveau?template=coiffeur">{t('Démarrer avec Nouba')}</a></div>
          </article>

          <article className="field-card field-stack">
            <h3>{t('Wajed, pour les dépôts')}</h3>
            <p className="field-muted">
              {t('Pour ce qui se dépose ou se prépare : lavage, garage, réparation, pressing, opticien ou laboratoire.')}
            </p>
            <ul className="field-clean-list">
              <li>{t('Plaque, appareil ou nombre de pièces notés au dépôt')}</li>
              <li>{t('Code de retrait à 6 chiffres, utilisable une seule fois')}</li>
              <li>{t('Un rappel si le dépôt attend au comptoir')}</li>
            </ul>
            <div><a className="field-button secondary" href="/pro/nouveau?template=lavage">{t('Démarrer avec Wajed')}</a></div>
          </article>

          <article className="field-card field-stack">
            <h3>{t('Avis Daba, pour les avis Google')}</h3>
            <p className="field-muted">
              {t('Avec un QR à la caisse, ou proposé à la fin d’un ticket Nouba ou Wajed.')}
            </p>
            <ul className="field-clean-list">
              <li>{t('Avis Google et retour privé proposés à égalité')}</li>
              <li>{t('Aucun tri selon la note, aucune récompense')}</li>
              <li>{t('Vous voyez les invitations envoyées et les clics vers Google')}</li>
            </ul>
            <div><a className="field-button secondary" href="/pro/nouveau?template=coiffeur">{t('Activer Avis Daba')}</a></div>
          </article>
        </div>
      </section>

      <section id="demos" className="field-stack" aria-labelledby="demos-heading">
        <InteractiveDemos />
      </section>

      <section id="metiers" className="field-card field-stack field-brand" data-accent={tradeAccent} aria-labelledby="metiers-heading">
        <div className="field-section-head">
          <h2 id="metiers-heading">{t('Déjà réglé pour votre métier')}</h2>
          <p className="field-muted">{t('Services, durées et affiche sont remplis d’avance. Vous modifiez ce que vous voulez.')}</p>
        </div>

        <div className="field-template-grid" role="group" aria-label={t('Choisir un métier')}>
          {featuredTemplateIds.map((key) => {
            const item = templates[key];
            return (
              <button
                key={key}
                type="button"
                className="field-template-option"
                aria-pressed={selectedTrade === key}
                onClick={() => setSelectedTrade(key)}
              >
                <span>{t(item.name)}</span>
                <span className="field-template-meta">{t(item.categoryLabel)}</span>
              </button>
            );
          })}
        </div>

        <div className="field-divider field-grid-2" aria-live="polite">
          <div className="field-stack">
            <h3>{t(activeTemplate.name)}</h3>
            <p className="field-muted">{t(tradeBenefits[selectedTrade])}</p>
            {activeTemplate.confidential && (
              <p className="field-meta-line">
                <strong>{t('Confidentialité renforcée :')}</strong>{' '}{t('libellés discrets et suivi privé par lien unique.')}
              </p>
            )}
            <div>
              <a className="field-button" href={`/pro/nouveau?template=${encodeURIComponent(selectedTrade)}`}>
                {t('Commencer avec ce métier')}
              </a>
            </div>
          </div>

          <div className="field-inline-form field-stack-tight">
            <p className="field-meta-line"><strong>{t('Votre affiche A4 :')}</strong> « {t(activeTemplate.posterHeadline)} »</p>
            <p className="field-muted field-meta-line">{t(activeTemplate.posterSub)}</p>
            <p className="field-meta-line">
              <strong>{t('Vos services :')}</strong>{' '}
              <span className="field-tabular">
                {activeTemplate.services.map(([name, min]) => `${t(name)} (${min} min)`).join(', ')}
              </span>
            </p>
            <p className="field-muted field-meta-line">
              {t('Où placer l’affiche :')}{' '}{activeTemplate.posterPlacements.map((place) => t(place)).join(', ')}
            </p>
          </div>
        </div>
      </section>

      <section id="tarifs" className="field-stack" aria-labelledby="tarifs-heading">
        <h2 id="tarifs-heading">{t('Gratuit pour démarrer, des crédits si vous en avez besoin')}</h2>

        <div className="field-grid">
          <article className="field-card field-stack">
            <h3>{t('Offre gratuite')}</h3>
            <p className="field-muted">{t('Tout ce qu’il faut pour ouvrir, sans frais fixes.')}</p>
            <ul className="field-clean-list">
              <li>{t('Suivi en direct pour vos clients, scans illimités')}</li>
              <li>{t('Affiche A4 à votre marque')}</li>
              <li>{t('Tableau de bord pour vous et votre équipe')}</li>
              <li>{t('Nouba, Wajed et Avis Daba au choix')}</li>
              <li>{t('Peut afficher une publicité locale')}</li>
            </ul>
            <div><a className="field-button" href="/pro/nouveau">{t('Créer mon commerce')}</a></div>
          </article>

          <article className="field-card field-stack">
            <h3>{t('Packs prépayés')}</h3>
            <p className="field-muted">{t('Pour prévenir vos clients par SMS ou WhatsApp.')}</p>
            <ul className="field-clean-list">
              <li>{t('Un crédit n’est débité que si l’envoi est confirmé')}</li>
              <li>{t('Vous payez d’avance un nombre d’envois')}</li>
              <li>{t('Activation par notre équipe après réception du paiement')}</li>
              <li>{t('Prix des packs affichés dans votre espace pro')}</li>
              <li>{t('Offre Premium sans publicité, à demander séparément')}</li>
            </ul>
            <div><a className="field-button secondary" href="/pro">{t('Voir mon espace pro')}</a></div>
          </article>
        </div>
      </section>

      <section id="faq" className="field-card field-stack" aria-labelledby="faq-heading">
        <h2 id="faq-heading">{t('Questions fréquentes')}</h2>
        <div className="field-stack-tight">
          {faqItems.map(([question, answer]) => (
            <details className="field-divider" key={question}>
              <summary>{t(question)}</summary>
              <p className="field-muted field-faq-answer">{t(answer)}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="field-card field-ticket-hero field-stack field-final-cta" aria-labelledby="cta-heading">
        <h2 id="cta-heading">{t('Prêt à remplacer l’attente au comptoir par un QR ?')}</h2>
        <p className="field-muted">
          {t('Choisissez votre métier, imprimez votre affiche et recevez votre premier ticket.')}
        </p>
        <div className="field-row">
          <a className="field-button field-cta-coral" href="/pro/nouveau">{t('Créer mon commerce')}</a>
          <a className="field-button field-btn-ghost-light" href="/pro">{t('J’ai déjà un compte')}</a>
        </div>
      </section>
    </div>
  );
}
