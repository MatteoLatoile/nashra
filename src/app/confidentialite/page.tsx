import type { Metadata } from 'next';
import LegalPage, { ContactLink, LegalSection, legalOperator } from '@/components/legal/legal-page';

export const metadata: Metadata = {
  title: 'Politique de confidentialité',
  description: 'Comment Nashra traite vos données, notamment lors de la connexion avec Google et Telegram, et comment exercer vos droits.',
  alternates: { canonical: '/confidentialite' },
  robots: { index: true, follow: true },
};

export default function PrivacyPage() {
  return <LegalPage title="Politique de confidentialité" intro="Nashra permet de préparer et programmer des publications Telegram. Cette politique explique les données utilisées pour fournir ce service et les choix qui vous sont proposés.">
    <LegalSection title="1. Responsable et contact">
      <p>Le service Nashra est édité par {legalOperator}, établi en France (SIREN 990 526 477). Pour toute question concernant vos données ou pour exercer vos droits : <ContactLink />.</p>
    </LegalSection>
    <LegalSection title="2. Connexion avec Google">
      <p>Si vous choisissez « Continuer avec Google », Nashra utilise Google Sign-In via Supabase Auth pour créer votre compte, vous identifier ou vous reconnecter. Les autorisations d’identification standard permettent de recevoir votre identifiant Google, votre adresse e-mail et les informations de profil de base telles que votre nom et, lorsqu’elle est fournie, votre photo de profil.</p>
      <p>Ces données sont utilisées pour l’authentification, la gestion de votre compte et la sécurité de l’accès. Supabase conserve l’identité associée au compte. Nashra ne vous demande pas l’accès à vos messages Gmail, vos fichiers Drive, vos contacts ou votre calendrier Google. Le service n’utilise pas vos informations d’authentification Google à des fins publicitaires et ne les vend pas.</p>
      <p>Vous pouvez également vous inscrire avec une adresse e-mail et un mot de passe. Vous pouvez retirer les autorisations Google depuis les paramètres de votre compte Google ; cela ne supprime pas automatiquement votre compte Nashra. Pour demander la suppression des données associées à votre compte, contactez <ContactLink />.</p>
    </LegalSection>
    <LegalSection title="3. Données traitées et finalités">
      <ul>
        <li><strong>Compte :</strong> adresse e-mail, identifiant, nom, entreprise si vous l’indiquez, informations de connexion et préférences. Elles permettent de gérer votre espace et de vous authentifier.</li>
        <li><strong>Telegram :</strong> numéro de téléphone, identifiant Telegram et session nécessaire à la connexion de votre compte. Nashra récupère les informations des conversations et groupes que vous sélectionnez, ainsi que les messages que vous choisissez de consulter ou d’importer pour préparer vos annonces.</li>
        <li><strong>Contenu et activité :</strong> annonces, médias, groupes choisis, campagnes, horaires, résultats d’envoi, historiques, quotas et informations de diagnostic. Ces données servent à exécuter vos programmations, à limiter les erreurs et à fournir l’assistance.</li>
        <li><strong>Facturation :</strong> formule, statut d’abonnement, identifiants Stripe et informations nécessaires au suivi des transactions. L’encaissement et les informations de carte sont traités par Stripe ; Nashra ne demande pas de numéro de carte complet dans son interface.</li>
        <li><strong>Support et sécurité :</strong> échanges d’assistance, informations techniques et journaux nécessaires au fonctionnement, à la prévention des abus et à la résolution des incidents.</li>
      </ul>
    </LegalSection>
    <LegalSection title="4. Bases juridiques">
      <p>La fourniture du service demandé, notamment la connexion, la programmation et la facturation, repose principalement sur l’exécution du contrat ou des mesures précontractuelles. La sécurité, la prévention des abus et l’assistance peuvent relever de l’intérêt légitime, sous réserve de vos droits. Certaines informations doivent être conservées pour satisfaire aux obligations légales applicables. La mesure d’audience facultative repose sur votre consentement.</p>
    </LegalSection>
    <LegalSection title="5. Prestataires et destinataires">
      <p>Les données nécessaires au fonctionnement du service sont traitées notamment par Supabase (authentification, stockage et base de données), Vercel (hébergement de l’application), Telegram (connexion et publication), Stripe (paiement et abonnement), Resend (notifications par e-mail) et Google (connexion ou mesure d’audience, selon vos choix). Seules les données nécessaires aux fonctions concernées doivent être communiquées. Les contenus publiés sur Telegram sont visibles par les destinataires auxquels vous les envoyez, selon les règles de Telegram.</p>
      <p>Certains prestataires sont susceptibles de traiter des données en dehors de l’Espace économique européen. Les transferts doivent être encadrés par les garanties prévues par le droit applicable, notamment les mécanismes de transfert appropriés. Vous pouvez nous contacter pour obtenir des précisions sur les garanties applicables.</p>
    </LegalSection>
    <LegalSection title="6. Conservation et suppression">
      <p>Les informations nécessaires au compte et aux fonctionnalités sont conservées pendant l’utilisation du service, puis pendant la période nécessaire au traitement de la demande de fermeture, à la sécurité, aux obligations légales, à la facturation ou au traitement d’éventuels litiges. Les délais dépendent de la finalité et des obligations de conservation applicables.</p>
      <p>Vous pouvez déconnecter Telegram depuis votre espace : la session enregistrée est alors supprimée côté Nashra et une révocation auprès de Telegram est tentée. Vérifiez également les sessions actives dans Telegram. Pour demander l’effacement ou la fermeture de votre compte Nashra, écrivez à <ContactLink /> depuis l’adresse associée à votre compte. Les données dont la conservation est légalement requise ou nécessaires à la défense de droits peuvent être conservées de manière limitée. Les messages déjà publiés ou programmés dans Telegram doivent aussi être vérifiés directement dans Telegram.</p>
    </LegalSection>
    <LegalSection title="7. Cookies et mesure d’audience">
      <p>Des cookies ou éléments de stockage sont indispensables pour maintenir la session, la sécurité et les préférences nécessaires. Avec votre accord, Google Analytics mesure les visites et certains événements d’utilisation pour améliorer le service. Le dispositif de consentement permet de refuser les statistiques ou de retirer ce choix via le bouton « Confidentialité ». Les événements analytics de Nashra ne sont pas conçus pour transmettre vos adresses e-mail, mots de passe ou identifiants de paiement.</p>
    </LegalSection>
    <LegalSection title="8. Sécurité">
      <p>Nashra utilise une connexion HTTPS, une authentification gérée par Supabase et un stockage chiffré des sessions Telegram. Les accès techniques doivent être limités aux personnes et systèmes autorisés. Aucun dispositif n’offre une sécurité absolue : ne transmettez jamais vos mots de passe, codes de connexion Telegram ou clés d’accès au support.</p>
    </LegalSection>
    <LegalSection title="9. Vos droits">
      <p>Selon les conditions du RGPD, vous disposez de droits d’accès, de rectification, d’effacement, de limitation, d’opposition et de portabilité. Vous pouvez retirer votre consentement à tout moment, sans effet rétroactif sur les traitements réalisés avant le retrait. Adressez votre demande à <ContactLink />. Une vérification raisonnable de votre identité peut être nécessaire. Vous pouvez aussi introduire une réclamation auprès de la <a href="https://www.cnil.fr/">CNIL</a>.</p>
    </LegalSection>
    <LegalSection title="10. Modifications">
      <p>Cette politique peut être actualisée lorsque les fonctionnalités, les pratiques ou les exigences légales évoluent. En cas de modification substantielle de l’usage des données Google, les utilisateurs concernés doivent être informés et, lorsqu’un nouvel accord est requis, sollicités avant la nouvelle utilisation.</p>
    </LegalSection>
  </LegalPage>;
}
