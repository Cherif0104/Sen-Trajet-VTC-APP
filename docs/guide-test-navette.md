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

## Parcours 1 — Le voyageur réserve (téléphone conseillé)

1. Ouvrez `/navette`. Choisissez le sens (Thiès → Dakar ou Dakar → Thiès), puis un départ.
2. Connectez-vous avec **70 000 01 01** et le PIN **2468**. Vous pouvez aussi créer un compte avec un autre numéro sénégalais (par exemple 70 000 01 09) et un PIN de 4 chiffres non trivial.
3. Choisissez l'arrêt de montée, l'arrêt de descente et le nombre de places, puis **Bloquer mes places**.
4. La page de la réservation affiche la référence (`NAV-…`), le montant et les consignes de paiement. Les places restent bloquées 60 minutes.
5. Vous pouvez annuler vous-même une réservation non payée (jusqu'à 2 h avant le départ).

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
