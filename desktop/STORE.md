# Nashra — préparation Microsoft Store (MSIX)

## Compilation
Le workflow **Build Nashra Microsoft Store MSIX** est manuel. Il ne modifie pas le pipeline NSIS et n'utilise aucun secret Microsoft ni certificat payant.

1. Créer un compte développeur Microsoft Store (Partner Center), puis réserver le nom de l'application.
2. Dans Product management > Product identity, copier exactement Package/Identity/Name, Package/Identity/Publisher et Package/Properties/PublisherDisplayName. Le nom visible doit être le nom réservé.
3. GitHub Actions > Build Nashra Microsoft Store MSIX > Run workflow. Remplir les quatre champs.
4. Télécharger l'artefact Nashra-Microsoft-Store-MSIX, extraire le fichier .msix, puis l'envoyer dans la section Packages de Partner Center. Le paquet est volontairement non signé avant la soumission ; il ne s'agit pas d'un installateur direct. Ne pas contourner Smart App Control.
5. Microsoft effectue la validation et signe le paquet s'il est accepté. Vérifier lancement, Google OAuth (ouvrir le lien nashra:// avec l'application Store), déconnexion, navigateur par défaut, Stripe en mode test et comportement hors connexion. Si NSIS est déjà installé, choisir la bonne application pour le protocole, ou désinstaller l'ancienne version après avoir confirmé le fonctionnement de la version Store.

## Fiche en français (à valider avant soumission)
**Nom** : Nashra (selon réservation).
**Catégorie proposée** : Productivité.
**Prix de téléchargement** : gratuit.
**Description courte** : Planifiez et organisez vos publications Telegram depuis votre espace de travail.
**Description** : Nashra est un espace de travail conçu pour organiser vos annonces Telegram, choisir vos destinations, planifier vos campagnes et consulter l'historique de vos publications. Une connexion Internet et un compte Nashra sont nécessaires. L'application propose un accès gratuit limité et des abonnements optionnels. Pour envoyer des publications, l'utilisateur doit connecter son compte Telegram et disposer des autorisations nécessaires dans ses destinations.
**Confidentialité** : https://usenashra.com/confidentialite
**Conditions** : https://usenashra.com/conditions-utilisation
**Site** : https://usenashra.com
**Assistance** : https://usenashra.com/aide (vérifier l'accès public, sinon renseigner une adresse de support valide).
**Mots-clés** : Telegram, planification, publications, campagnes, productivité.
**Capture d'écran** : utiliser des captures propres du dashboard, calendrier et campagne, sans données personnelles.
**Justification runFullTrust** : application de bureau Electron x64 classique. Accès au réseau pour ouvrir le SaaS HTTPS, navigateur système utilisé pour Google OAuth et OAuth de retour via protocole déclaré dans le manifeste. Pas d'élévation demandée.
**Notes pour certification** : créer un compte de démonstration dédié et renseigner les identifiants uniquement dans le champ privé de certification. Préciser comment essayer le tableau de bord, les annonces, la planification et la connexion Telegram sans envoi non sollicité. Les achats optionnels utilisent Stripe ; ne pas demander d'achat réel aux testeurs. Vérifier questionnaire IARC, confidentialité et conditions avant soumission.

Le Store exige un numéro majeur non nul ; le manifeste mappe MAJOR.MINOR.PATCH vers (MAJOR+1).MINOR.PATCH.0 (ainsi 0.1.1 donne 1.1.1.0).
