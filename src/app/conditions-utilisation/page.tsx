import type { Metadata } from 'next';
import LegalPage, { ContactLink, LegalSection, legalOperator } from '@/components/legal/legal-page';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Conditions d’utilisation',
  description: 'Conditions d’accès et d’utilisation du service de programmation Telegram Nashra.',
  alternates: { canonical: '/conditions-utilisation' },
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return <LegalPage title="Conditions d’utilisation" intro="Ces conditions présentent les règles d’accès et de fonctionnement de Nashra, un service indépendant de gestion de publications Telegram.">
    <LegalSection title="1. Éditeur et contact">
      <p>Nashra est édité par {legalOperator}. SIREN : 990 526 477. SIRET : 990 526 477 00015. Adresse de l’établissement déclarée : 9 rue de la Béraudière, 42150 La Ricamarie, France. Contact : <ContactLink />.</p>
      <p>Le service est accessible sur usenashra.com. Nashra n’est ni affilié à Telegram ni un produit officiel de Google.</p>
    </LegalSection>
    <LegalSection title="2. Utilisation du service">
      <p>Nashra permet de créer des annonces, d’organiser des groupes autorisés, de planifier des messages et des campagnes, de gérer des récurrences et de consulter des historiques de publication. Certaines fonctionnalités dépendent d’un compte Telegram connecté, de ses autorisations et du forfait choisi.</p>
      <p>Vous devez disposer de la capacité juridique nécessaire pour utiliser le service et fournir des renseignements exacts. Gardez vos identifiants confidentiels. Vous pouvez accéder au service par e-mail ou par Google ; la connexion Google est soumise aux conditions propres à Google.</p>
    </LegalSection>
    <LegalSection title="3. Règles de publication et contenus">
      <p>Vous êtes responsable des contenus que vous créez, importez, programmez et adressez à des groupes. Vous devez disposer des droits de publication, respecter les lois, les droits des tiers et les conditions de Telegram. Il est interdit d’utiliser Nashra pour les envois non sollicités abusifs, le harcèlement, la fraude, l’usurpation, la diffusion illicite de données ou le contournement des protections et limites de Telegram.</p>
      <p>Vous conservez vos droits sur vos contenus. Vous autorisez Nashra à les traiter et à les transmettre aux destinations que vous sélectionnez, uniquement dans la mesure nécessaire à la fourniture des fonctionnalités demandées.</p>
    </LegalSection>
    <LegalSection title="4. Programmations, limites et disponibilité">
      <p>Les publications dépendent notamment des permissions Telegram, de la validité de votre session, des restrictions du compte, des quotas, des services d’hébergement et des éventuelles interruptions. Une programmation n’est pas une garantie de diffusion. Vérifiez les envois signalés comme incertains avant de les relancer pour éviter les doublons.</p>
      <p>Certains messages peuvent être programmés directement auprès de Telegram : l’annulation ou la fermeture d’une campagne Nashra ne garantit pas à elle seule l’annulation de toutes les publications déjà confiées à Telegram. Vérifiez les messages programmés dans Telegram si nécessaire.</p>
    </LegalSection>
    <LegalSection title="5. Forfaits et abonnements">
      <p>Les fonctionnalités, les limites, la devise, le tarif et la fréquence de facturation sont indiqués dans l’offre affichée avant la commande. Le paiement est traité par Stripe. Un abonnement récurrent peut être géré depuis la rubrique Abonnement et le portail de facturation lorsqu’il est disponible. Consultez le prix final et les conditions applicables avant de confirmer un achat.</p>
      <p>Les présentes conditions d’utilisation ne limitent pas les droits impératifs des consommateurs, notamment les droits de rétractation, de résiliation et les garanties légales éventuellement applicables. Pour une demande relative à votre abonnement, utilisez le portail de facturation ou contactez <ContactLink />.</p>
    </LegalSection>
    <LegalSection title="6. Suspension, déconnexion et fermeture">
      <p>Un accès peut être restreint en cas d’utilisation illicite, d’abus, de menace pour la sécurité ou d’incompatibilité avec les règles du service, de manière proportionnée et sous réserve du droit applicable. Vous pouvez déconnecter votre compte Telegram ou demander la fermeture de votre compte Nashra en contactant l’assistance. Pour la facturation, vérifiez séparément la résiliation de tout abonnement en cours.</p>
    </LegalSection>
    <LegalSection title="7. Protection des données">
      <p>Le traitement de vos données, y compris les informations communiquées lors de la connexion Google, est expliqué dans la <Link href="/confidentialite">politique de confidentialité</Link>. Utilisez les paramètres du service pour gérer vos connexions et vos préférences.</p>
    </LegalSection>
    <LegalSection title="8. Assistance et droit applicable">
      <p>Pour signaler un problème, consultez le <Link href="/aide">centre d’aide</Link> ou contactez <ContactLink />. Les parties peuvent rechercher une solution amiable. Le droit français est applicable sous réserve des dispositions impératives protectrices qui s’appliquent à l’utilisateur. Les présentes conditions ne privent pas le consommateur de ses droits ni de la compétence des juridictions prévue par la loi.</p>
    </LegalSection>
    <LegalSection title="9. Évolution du service">
      <p>Le service peut évoluer pour des raisons techniques, de sécurité ou afin de respecter les règles des prestataires. Les modifications des conditions qui affectent substantiellement vos droits doivent être communiquées selon les exigences légales applicables.</p>
    </LegalSection>
  </LegalPage>;
}
