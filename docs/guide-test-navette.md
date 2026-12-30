# SEN TRAJET NAVETTE — Guide de test

Ce guide décrit comment tester la navette Dakar–Thiès sur le lien de test (déploiement « Preview » de Vercel). Toutes les données sont **fictives** : client « Client Test Navette », numéros `70 000 01 0x`, véhicule `TEST-0000`. Aucun paiement réel n'a lieu.

## À savoir avant de commencer

- **Base de test en mémoire.** Tant que le déploiement Preview n'a pas sa propre base Supabase, il tourne sur une base **en mémoire**, remise à zéro régulièrement. Vos réservations peuvent donc disparaître, et il peut arriver de devoir vous reconnecter. Ce n'est pas un bug de la navette. La production n'est jamais touchée.
- **Paiement.** Seul le **rapprochement administratif** est actif : le client paie, puis un agent confirme la réception. Wave et Orange Money par API sont affichés « non connectée ».
- **SMS.** Aucun SMS n'est envoyé. Un compte créé par téléphone reste « numéro non vérifié ».
- Les réglages utilisés sont décrits dans `docs/navette-defauts-retenus.md`.

## Comptes de test

| Profil | Identifiant | Mot de passe ou PIN | Page de connexion |
|---|---|---|---|
| Voyageur | 70 000 01 01 | PIN **2468** | `/navette/connexion` |
| Agent navette (confirme les paiements) | agent.navette@demo.sentrajet.sn | Demo2026! | `/connexion` |
| Administrateur navette (tout) | admin.navette@demo.sentrajet.sn | Demo2026! | `/connexion` |
| Exploitation (départs, véhicules) | exploitation.navette@demo.sentrajet.sn | Demo2026! | `/connexion` |
| Commercial navette (réservations) | commercial.navette@demo.sentrajet.sn | Demo2026! | `/connexion` |
| Chauffeur (contrôle à bord) | chauffeur@demo.sentrajet.sn | Demo2026! | `/connexion` |
| Super administrateur | admin@demo.sentrajet.sn | Demo2026! | `/connexion` |

Pour changer de profil, déconnectez-vous ou ouvrez une fenêtre de navigation privée.

## Installer l'application Navette

La navette est une application à part entière : **SEN TRAJET Navette**, avec sa propre icône (logo et bandeau « NAVETTE »). Elle s'installe depuis `/navette` uniquement et n'embarque ni le site de location ni le back-office. Une fois installée, elle s'ouvre en plein écran, sans barre d'adresse.

**Android (Chrome)**
1. Ouvrez le lien de test sur `/navette`.
2. Touchez **Installer** dans la carte « Installer l'application » de l'accueil. Elle n'apparaît que si Chrome autorise l'installation. À défaut, passez par le menu **⋮ › Installer l'application** (ou « Ajouter à l'écran d'accueil »).
3. Confirmez. L'icône **Navette** apparaît sur l'écran d'accueil.

**iPhone (Safari obligatoire)**
1. Ouvrez le lien de test sur `/navette` **dans Safari**. Chrome sur iPhone ne permet pas l'installation.
2. Touchez **Partager** (carré avec une flèche), puis **Sur l'écran d'accueil**, puis **Ajouter**. La carte « Installer l'application » de l'accueil ouvre une fiche qui rappelle ces trois gestes.
3. L'icône **Navette** apparaît sur l'écran d'accueil.

**Limites à connaître**
- **Lien de test protégé.** Le lien Preview est protégé par Vercel (« Vercel Authentication »). Le téléphone doit être connecté à un compte Vercel de l'équipe, ou bien on partage un lien d'accès : bouton **Share** du déploiement dans Vercel. Sinon, l'application installée affiche la page de connexion Vercel. Cette limite disparaîtra en production ou si la protection est désactivée pour les Preview.
- **iPhone.**
  - Apple ne propose pas de bouton d'installation automatique : il faut suivre les gestes manuels.
  - L'application installée garde ses propres données : après l'installation, il faut se reconnecter une fois.
- **Hors connexion.** Sans réseau, l'application affiche « Pas de connexion » avec un bouton **Réessayer**. Seuls les fichiers statiques (icônes, styles, scripts) sont gardés en cache. Les pages, les réservations et les billets ne sont jamais stockés hors ligne : il faut donc du réseau pour afficher un billet.

## Parcours 1 — Le voyageur réserve (téléphone conseillé)

1. **Premier lancement.** Une présentation en 3 écrans s'affiche une seule fois (bouton **Passer** en haut à droite). On peut la revoir depuis **Compte › Revoir la présentation**.
2. **Accueil « Où allez-vous ? ».**
   - Le bouton ⇅ inverse le sens (Thiès → Dakar ou Dakar → Thiès).
   - Les pastilles **Aujourd'hui**, **Demain**, etc. choisissent le jour.
   - Touchez ensuite un départ. Un départ dont la réservation est fermée ou qui est complet est signalé comme tel.
3. **Connexion.** Saisissez le numéro **70 000 01 01**, puis le PIN **2468** dans les 4 cases. La connexion part dès la 4ᵉ case remplie.
   - Les cases acceptent le collage d'un code entier.
   - La touche Effacer revient à la case précédente.
   - **Afficher** montre les chiffres.
4. **Inscription (facultatif).**
   - Depuis la connexion, choisissez **Créer un compte**, puis saisissez un autre numéro sénégalais fictif (par exemple 70 000 01 09), votre prénom et votre nom.
   - Choisissez ensuite un code de 4 chiffres non trivial : 1234, 0000 ou 2580 sont refusés.
   - Confirmez-le, puis acceptez l'utilisation du numéro.
   - Si les deux codes diffèrent, les cases tremblent et se vident.
5. **Réservation.** Choisissez l'arrêt de montée et l'arrêt de descente (listes en volet bas), le nombre de places et le nom du passager, puis le grand bouton **Bloquer N place(s)**.
6. **La réservation** affiche la référence (`NAV-…`), qu'on peut copier, ainsi que le montant et les consignes de paiement.
   - Les places restent bloquées 60 minutes.
   - Vous pouvez annuler vous-même une réservation non payée, jusqu'à 2 h avant le départ.
7. **Mes billets.** Une fois le paiement confirmé (parcours 2), touchez un billet : il s'ouvre en plein écran avec un grand QR code. Sur les téléphones compatibles, l'écran reste allumé.
8. **Compte.**
   - **Changer mon code PIN** demande le code actuel, puis le nouveau code deux fois.
   - On y trouve aussi les conditions de voyage, la présentation, l'installation (si l'application n'est pas encore installée) et la déconnexion.

**Longueur du PIN.** Par défaut, le PIN fait 4 chiffres, comme le prévoit le cahier des charges. L'administrateur navette peut passer à 6 chiffres dans **Paramètres › Inscription et code PIN**. Ce choix s'applique aux nouveaux comptes et aux codes modifiés. Les comptes existants gardent leur code de 4 chiffres : l'écran de connexion propose alors « Mon code a 4 chiffres ».

## Parcours 2 — L'agent confirme le paiement

1. Connectez-vous avec **agent.navette@demo.sentrajet.sn**. Allez dans **Réservations**, puis ouvrez la réservation du parcours 1.
2. Dans « Confirmer le paiement (rapprochement) », choisissez le moyen, saisissez une référence de transaction fictive (par exemple `WAVE-TEST-001`) et le montant exact.
3. Cliquez sur **Confirmer et émettre les billets**. Un billet est créé par place.
4. Vérifications utiles :
   - un montant différent est refusé ;
   - une référence déjà utilisée est refusée.

Côté voyageur, **Mes billets** affiche alors le QR code et le code du billet (format `ABC-DEF`).

## Parcours 3 — Le chauffeur contrôle à bord

1. Connectez-vous avec **chauffeur@demo.sentrajet.sn**, puis allez dans **Navette** (menu chauffeur). Ouvrez le départ de la réservation.
2. Scannez le QR code du billet avec la caméra du téléphone, ou saisissez le code du billet. Le résultat attendu est « Billet valide : embarquement enregistré ».
3. Scannez le même billet une seconde fois. Le résultat attendu est « Billet déjà utilisé ».
4. Autres cas à essayer :
   - un code inventé donne « Billet inexistant ou QR non reconnu » ;
   - un billet d'un autre départ donne « Billet d'un autre départ » ;
   - la référence d'une réservation non payée donne « Réservation non confirmée ».
5. **Départ effectif**, puis **Clôturer** : les passagers non embarqués sont marqués absents.

Le chauffeur ne peut ni vendre ni encaisser.

## Parcours 4 — Back-office

Avec **admin.navette@** ou **exploitation.navette@** :

- **Départs** :
  - générer les départs des jours suivants ;
  - affecter un véhicule et un chauffeur (la capacité ne peut pas dépasser la capacité autorisée du véhicule, et les conflits d'horaires sont refusés) ;
  - ouvrir ou annuler un départ.
- **Lignes et arrêts**, **Horaires**, **Véhicules** (capacité autorisée et sa source).
- **Paramètres** (administrateur navette seulement) : délais, tarif, moyens de paiement, consignes et politiques affichées.

## Ce qui n'est pas encore branché

- Wave et Orange Money par API (notifications de paiement) : « non connectée ».
- Envoi de SMS et vérification du numéro.
- Report des encaissements navette en comptabilité.
- Remboursements : notés « à traiter », jamais exécutés automatiquement.
- Abonnements, entreprises clientes, notifications SMS et e-mail aux voyageurs.

## Donner une base séparée au lien de test

Pour que les données de test soient conservées, il faut une base Supabase **séparée** de la production. Étapes dans Vercel, pour Cherif :

1. Dans Supabase, créez un **nouveau projet** (par exemple « sen-trajet-preprod »). Ne réutilisez ni la production, ni le projet SEN TRAJET. Copiez la chaîne de connexion « Transaction pooler » (port 6543).
2. Dans Vercel, ouvrez **Project › Settings › Environment Variables**.
   - Si `DATABASE_URL` est cochée pour **Preview**, décochez Preview sur la variable de production. Elle doit rester **Production** seulement.
   - Ajoutez une nouvelle variable `DATABASE_URL` avec la chaîne de préproduction, cochée pour **Preview uniquement**.
3. Ajoutez `SEED_DEMO` = `1` pour **Preview uniquement**, afin de charger les comptes de test fictifs.
4. Facultatif : ajoutez `NAVETTE_TICKET_SECRET` (au moins 32 caractères aléatoires) pour Preview, et une autre valeur pour Production.
5. Dans **Deployments**, ouvrez le dernier déploiement de la branche `cursor/navette-dakar-thies-1bf8`, puis **Redeploy**.
6. Connecté en super administrateur, ouvrez `/api/navette/diagnostic`. On doit y lire `"type": "postgres"`, la référence du **nouveau** projet et `"production": false`.
