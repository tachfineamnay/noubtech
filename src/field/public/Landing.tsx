import { useState } from 'react';
import { featuredTemplateIds, templates } from '../../../shared/templates';
import { InteractiveDemos } from './InteractiveDemos';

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
    'Oui. Chaque module s’active et se désactive indépendamment dans l’onboarding et les réglages. Vous pouvez aussi les combiner sur un seul ticket universel.',
  ],
  [
    'Comment fonctionne la gratuité et quand dois-je payer ?',
    'Le socle Web (QR, affiche A4 marque blanche, suivi en direct, gestion d’équipe et tableaux de bord) est gratuit. Des packs prépayés servent uniquement aux envois SMS/WhatsApp transactionnels et à l’offre Premium sans publicité, activés sur demande depuis votre espace Pro.',
  ],
  [
    'La publicité est-elle affichée aux clients des commerces Premium ?',
    'Jamais. Dès qu’un commerce passe en offre Premium ou active un pack, la publicité locale est automatiquement désactivée et interdite côté serveur.',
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
          <p className="field-kicker">Nouba · Wajed · Avis Daba · Maroc</p>
          <h1 id="hero-heading">Ma tb9ach tsenna</h1>
          <p className="field-muted field-landing-lead">
            Un seul QR à l’entrée de votre commerce pour fluidifier la file d’attente, suivre vos dépôts jusqu’au retrait et inviter vos clients à laisser un avis Google. Sans application client, sans compte client.
          </p>
          <div className="field-row">
            <a className="field-button" href="/pro/nouveau">Créer mon commerce</a>
            <a className="field-button secondary" href="#demos">Tester les démos</a>
          </div>
          <p className="field-muted field-meta-line">
            Socle Web gratuit · Affiche A4 à votre marque · 8 métiers marocains préconfigurés
          </p>
        </div>

        <aside className="field-card field-ticket-hero field-stack" aria-label="Parcours client en un ticket">
          <p className="field-kicker field-hero-kicker-light">Ticket universel</p>
          <h2>Un seul lien de suivi, du scan au retrait</h2>
          <ol className="field-flow-list">
            <li>
              <strong>01. Scan QR sur place ou à distance</strong>
              <span>Le client choisit ses prestations et son créneau (Daba ou Men be3d).</span>
            </li>
            <li>
              <strong>02. Suivi clair en moins de 10 secondes</strong>
              <span>Position réelle, estimation honnête en fourchette et alerte d’appel.</span>
            </li>
            <li>
              <strong>03. Retrait sécurisé et avis Google neutre</strong>
              <span>Code de retrait unique pour les dépôts Wajed, puis écran Avis Daba à la clôture.</span>
            </li>
          </ol>
          <p className="field-muted field-meta-line">
            Chaque module fonctionne seul ou relié aux deux autres.
          </p>
        </aside>
      </section>

      <section id="produits" className="field-stack" aria-labelledby="produits-heading">
        <div className="field-section-head">
          <p className="field-kicker">Trois produits modulaires</p>
          <h2 id="produits-heading">Activez ce dont votre commerce a besoin</h2>
        </div>

        <div className="field-products-bento">
          <article className="field-card field-stack field-product-wide">
            <p className="field-meta-line field-muted">01 · File d’attente et réservations</p>
            <h3>Nouba</h3>
            <p className="field-muted">
              Combinez file immédiate (Daba) et créneaux (Men be3d) sur la même journée. Vos clients voient leur position réelle, confirment leur présence, signalent un retard et sont appelés avant le démarrage du service.
            </p>
            <ul className="field-clean-list">
              <li>Affectation par poste, employé et compétences</li>
              <li>Priorité motivée et tracée dans le journal</li>
              <li>Estimation honnête en fourchette (ou « Inconnue » en pause)</li>
            </ul>
            <div><a className="field-button secondary" href="/pro/nouveau?template=coiffeur">Démarrer avec Nouba</a></div>
          </article>

          <article className="field-card field-stack">
            <p className="field-meta-line field-muted">02 · Dépôt, commande et résultat</p>
            <h3>Wajed</h3>
            <p className="field-muted">
              Pour tout ce qui se dépose ou se prépare : lavage auto, garage, réparation, pressing, opticien ou laboratoire.
            </p>
            <ul className="field-clean-list">
              <li>Champs métier adaptés (plaque, appareil, pièces)</li>
              <li>Code de retrait à 6 chiffres à usage unique</li>
              <li>Rappel unique si le dépôt attend au comptoir</li>
            </ul>
            <div><a className="field-button secondary" href="/pro/nouveau?template=lavage">Démarrer avec Wajed</a></div>
          </article>

          <article className="field-card field-stack">
            <p className="field-meta-line field-muted">03 · Avis Google sans manipulation</p>
            <h3>Avis Daba</h3>
            <p className="field-muted">
              Utilisable seul via QR caisse ou automatiquement à la clôture d’un ticket Nouba ou Wajed.
            </p>
            <ul className="field-clean-list">
              <li>Accès égal entre avis Google et retour privé</li>
              <li>Aucun filtrage par note ni récompense trompeuse</li>
              <li>Suivi clair : invitation, clic Google, avis constaté manuellement</li>
            </ul>
            <div><a className="field-button secondary" href="/pro/nouveau?template=coiffeur">Activer Avis Daba</a></div>
          </article>
        </div>
      </section>

      <section id="demos" className="field-stack" aria-labelledby="demos-heading">
        <InteractiveDemos />
      </section>

      <section id="metiers" className="field-card field-stack field-brand" data-accent={tradeAccent} aria-labelledby="metiers-heading">
        <div className="field-section-head">
          <p className="field-kicker">Bénéfices par métier</p>
          <h2 id="metiers-heading">Préconfiguré pour 8 activités au Maroc</h2>
        </div>

        <div className="field-template-grid" role="tablist" aria-label="Choisir un métier">
          {featuredTemplateIds.map((key) => {
            const item = templates[key];
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={selectedTrade === key}
                className="field-template-option"
                aria-pressed={selectedTrade === key}
                onClick={() => setSelectedTrade(key)}
              >
                <span>{item.name}</span>
                <span className="field-template-meta">{item.categoryLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="field-divider field-grid-2" role="tabpanel">
          <div className="field-stack">
            <p className="field-status">{activeTemplate.categoryLabel}</p>
            <h3>{activeTemplate.name}</h3>
            <p className="field-muted">{tradeBenefits[selectedTrade]}</p>
            {activeTemplate.confidential && (
              <p className="field-meta-line">
                <strong>Confidentialité renforcée :</strong> libellés discrets et suivi privé par lien unique.
              </p>
            )}
            <div>
              <a className="field-button" href={`/pro/nouveau?template=${encodeURIComponent(selectedTrade)}`}>
                Créer mon {activeTemplate.name.toLowerCase()}
              </a>
            </div>
          </div>

          <div className="field-inline-form field-stack-tight">
            <p className="field-kicker">Configuration prête à l’emploi</p>
            <p className="field-meta-line"><strong>Affiche A4 :</strong> « {activeTemplate.posterHeadline} »</p>
            <p className="field-muted field-meta-line">{activeTemplate.posterSub}</p>
            <p className="field-meta-line">
              <strong>Services préremplis :</strong>{' '}
              <span className="field-tabular">
                {activeTemplate.services.map(([name, min]) => `${name} (${min} min)`).join(' · ')}
              </span>
            </p>
            <p className="field-muted field-meta-line">
              Emplacements conseillés : {activeTemplate.posterPlacements.join(' · ')}
            </p>
          </div>
        </div>
      </section>

      <section id="tarifs" className="field-stack" aria-labelledby="tarifs-heading">
        <div className="field-section-head">
          <p className="field-kicker">Modèle freemium transparent</p>
          <h2 id="tarifs-heading">Commencez gratuitement, ajoutez des crédits selon vos besoins</h2>
        </div>

        <div className="field-grid">
          <article className="field-card field-stack">
            <p className="field-meta-line field-muted">Pour démarrer sans frais fixes</p>
            <h3>Socle Web Gratuit</h3>
            <ul className="field-clean-list">
              <li>Suivi Web client en direct et QR illimités</li>
              <li>Affiche A4 imprimable à votre marque</li>
              <li>Console commerçant (patron, gérant, accueil, employé)</li>
              <li>Nouba, Wajed et Avis Daba activables indépendamment</li>
              <li>Publicité locale optionnelle uniquement sur l’offre gratuite</li>
            </ul>
            <div><a className="field-button" href="/pro/nouveau">Créer mon commerce gratuit</a></div>
          </article>

          <article className="field-card field-stack">
            <p className="field-meta-line field-muted">Pour les commerces à fort volume</p>
            <h3>Packs prépayés & Offre Premium</h3>
            <ul className="field-clean-list">
              <li>Zéro publicité sur la page client (garanti serveur)</li>
              <li>Crédits prépayés pour alertes SMS/WhatsApp transactionnelles</li>
              <li>Aucun débit sans crédit provisionné ni sans envoi confirmé</li>
              <li>Activation hors ligne par l’administration après validation</li>
              <li>Tarifs des packs disponibles directement dans votre espace Pro</li>
            </ul>
            <div><a className="field-button secondary" href="/pro">Voir mon espace Pro</a></div>
          </article>
        </div>
      </section>

      <section id="faq" className="field-card field-stack" aria-labelledby="faq-heading">
        <div className="field-section-head">
          <p className="field-kicker">Questions fréquentes</p>
          <h2 id="faq-heading">Réponses rapides avant de démarrer</h2>
        </div>
        <div className="field-stack-tight">
          {faqItems.map(([question, answer]) => (
            <details className="field-divider" key={question}>
              <summary>{question}</summary>
              <p className="field-muted field-faq-answer">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="field-card field-ticket-hero field-stack field-final-cta" aria-labelledby="cta-heading">
        <h2 id="cta-heading">Prêt à remplacer l’attente au comptoir par un QR ?</h2>
        <p className="field-muted">
          Choisissez votre métier, générez votre affiche A4 marque blanche et accueillez votre premier ticket depuis votre espace professionnel.
        </p>
        <div className="field-row">
          <a className="field-button field-cta-coral" href="/pro/nouveau">Créer mon commerce maintenant</a>
          <a className="field-button field-btn-ghost-light" href="/pro">J’ai déjà un compte</a>
        </div>
      </section>
    </div>
  );
}
