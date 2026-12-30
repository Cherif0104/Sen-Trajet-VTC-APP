# SEN TRAJET NAVETTE — Défauts retenus (D1 à D6, Q1 à Q21)

Cherif a validé le plan de Phase 0 et demandé une version de test. Les points encore ouverts ont donc reçu une **réponse par défaut**, choisie pour être prudente et réversible. Chaque ligne indique la réponse retenue, sa raison et **où la modifier**.

Deux endroits concentrent presque tout :

- **Back-office › Navette › Paramètres** (`/gestion-navette/parametres`, permission `navette.settings`). Les valeurs sont enregistrées en base dans `settings` (clé `navette`) et s'appliquent sans redéploiement.
- **`src/lib/navette.ts`** : constantes centralisées (`NAVETTE_DEFAULTS`, listes de statuts, moyens de paiement). Une valeur saisie dans les Paramètres l'emporte sur la constante.

Aucune de ces réponses ne remplace une confirmation de Cherif : elles permettent seulement de tester.

## Décisions d'architecture

| N° | Réponse retenue | Raison | Où la modifier |
|---|---|---|---|
| D1 — Chemins ou sous-domaines | **Chemins** : `/navette` (voyageurs), `/gestion-navette` (back-office), `/chauffeur/navette` (chauffeurs) | Aucun prérequis DNS. Les sous-domaines pourront pointer plus tard vers les mêmes chemins (réécriture dans `src/proxy.ts`) | `src/proxy.ts`, `next.config.ts` |
| D2 — Siège pour tout le trajet ou par tronçon | **Tout le trajet** : une place vendue reste occupée de la montée au terminus | Contrainte simple, garantie par un index unique en base, donc sans risque de double vente | `nav_booking_seats` (index `nav_booking_seats_active_idx`) ; passage au tronçon = nouvelle contrainte d'exclusion |
| D3 — Rôles en base ou dans le code | **Dans le code**, 4 nouveaux rôles : `navette_admin`, `navette_commercial`, `navette_agent`, `navette_exploitation`. La table `user_roles` (cumul de rôles) est **reportée** : un compte = un rôle | Droits versionnés et testés ; le cumul n'est pas nécessaire pour tester | `src/lib/domain.ts`, `src/lib/permissions.ts` |
| D4 — Registre financier séparé | **Non.** Les encaissements navette sont dans `nav_payment_transactions`, avec l'auteur, le moyen et la référence. Ils ne sont **pas encore reportés en comptabilité** | Éviter deux vérités comptables ; le report sera fait quand la navette ouvrira réellement | `src/server/navette/booking.ts` (`confirmByReconciliation`) |
| D5 — Périmètre CRM des rôles navette | Les rôles navette **ne voient pas le CRM principal** (location). Ils voient les voyageurs à travers leurs réservations navette. Les inscriptions créent tout de même une fiche client (source « navette ») | Moindre privilège ; un accès complet reste possible en ajoutant `customers.manage` au rôle | `src/lib/permissions.ts` |
| D6 — Scan sans réseau | **Vérification serveur obligatoire**, pas de mode hors connexion. Sans réseau, le scan échoue avec un message clair | §5.3 du cahier des charges ; un billet ne peut pas être validé deux fois | `src/server/navette/tickets.ts` |
| D7 — Application installable séparée | **Une application Navette indépendante** (PWA « SEN TRAJET Navette ») : manifest `public/navette/manifest.webmanifest` (`id` et `scope` `/navette`, `start_url` `/navette`), service worker `public/navette/sw.js` de portée `/navette`, lien vers ce manifest **uniquement** sur les pages `/navette`. Le cache ne contient que des fichiers statiques. Pages, réservations et billets passent toujours par le réseau (voir D6) | Le voyageur n'installe pas la location avec la navette. La portée est `/navette` et non `/navette/`, parce que Next.js redirige `/navette/` vers `/navette` : avec `/navette/`, la page de départ serait hors de la portée et le navigateur élargirait la portée à tout le site | `public/navette/`, `src/app/navette/layout.tsx`, `next.config.ts` (en-tête `Service-Worker-Allowed`) |
| D8 — Manifest du reste du site | **Inchangé** : `src/app/manifest.ts` (application « SENTRAJET PREMIUM », portée `/`, page de départ `/connexion`) sert l'équipe interne (back-office, chauffeurs) et reste exposé sur les autres pages. Les deux applications ont des identifiants distincts et s'installent séparément. Si les deux sont installées, les pages `/navette` sont rattachées à l'application Navette, dont la portée est la plus précise | Restreindre cette portée casserait l'installation des espaces internes, servis à la racine | Étape suivante : une application client « Location » aura besoin de sa propre portée (par exemple `/espace` ou un sous-domaine), d'un manifest dédié et du retrait du manifest interne des pages publiques |
| D9 — Longueur du code PIN | **4 chiffres** (cahier des charges), réglable à 6. Le changement ne s'applique qu'aux nouveaux codes : un code existant de 4 chiffres reste valable | Ne pas bloquer les comptes existants | Paramètres › Inscription et code PIN |

## Questions ouvertes

| N° | Réponse retenue pour le test | Raison | Où la modifier |
|---|---|---|---|
| Q1 — Autorisation DGTT | **Pas d'ouverture commerciale.** La version de test affiche un bandeau « environnement de test » sur toutes les pages navette | La confirmation réglementaire n'est pas fournie | `src/components/navette/brand.tsx` |
| Q2 — Capacité du véhicule | Un **véhicule fictif** « Véhicule de test (fictif) », immatriculation `TEST-0000`, 14 places. Pour un vrai véhicule, la **capacité autorisée** doit être saisie d'après le document officiel ; un départ ne peut jamais dépasser cette capacité | Aucune donnée réelle n'est inventée | Back-office › Navette › Véhicules |
| Q3 — Logo et opérateur | Marque textuelle « SEN TRAJET NAVETTE » et logo du site réutilisé. Pas de mention d'opérateur sur le billet | En attente du logo | `NAVETTE_BRAND` dans `src/lib/navette.ts`, `src/components/navette/brand.tsx` |
| Q4 — Arrêts et heures de passage | Arrêts et libellés **tels qu'écrits au §13**, différents selon le sens (9 à l'aller, 10 au retour). Hersent reste « Station Vert-Blanc / Station Seringue ». **Aucune heure de passage** n'est affichée | Rien n'est inventé ; tout est modifiable | Back-office › Navette › Lignes et arrêts |
| Q5 — Jours de service | **Tous les jours**, départs à 04h30 (Thiès → Dakar) et 17h30 (Dakar → Thiès) | Hypothèse la plus simple ; un départ peut être annulé individuellement | Back-office › Navette › Horaires (jours cochés par horaire) |
| Q6 — Sièges numérotés ou comptés | **Comptés**, avec un numéro attribué automatiquement (le plus petit libre). Le client ne choisit pas | Plus simple à l'embarquement ; le numéro sert au contrôle | `src/server/navette/booking.ts` |
| Q7 — Revente en cours de route, prix par tronçon | **Pas de revente** (voir D2). **Prix unique** quel que soit le tronçon, 3 000 FCFA par défaut, figé dès qu'une place est vendue | Chiffre du cahier des charges | Paramètres › Tarif de référence ; prix de chaque départ dans sa fiche |
| Q8 — Heure limite et verrou | Réservation fermée **60 min** avant le départ ; places bloquées **60 min** pour payer (jamais au-delà de l'heure limite). **4 places** au plus par réservation | Laisse le temps du rapprochement manuel | Paramètres › Réservation |
| Q9 — Annulation, remboursement, absence | Le client annule seul une réservation **non payée** jusqu'à **2 h** avant le départ. Une réservation payée est annulée par un agent ; le remboursement est noté « à traiter », **sans remboursement automatique**. Un absent perd sa place | Aucun remboursement ne doit être promis sans règle validée | Paramètres › Politiques affichées et « Annulation en ligne jusqu'à » |
| Q10 — Bagages et colis | **Un bagage à main** par passager, **pas de colis** | Prudence en attendant la règle | Paramètres › Bagages et colis |
| Q11 — Paiement | **Seul le rapprochement administratif du §14.1** est actif : le client paie par Wave, Orange Money ou virement, puis un agent (`navette.reconcile`) confirme avec la référence et le montant exact. Wave et Orange Money par API sont **préparés et affichés « non connectée »** ; leurs routes de notification répondent 503 | Aucune simulation présentée comme réelle | Paramètres › Paiement ; clés `NAVETTE_WAVE_*` et `NAVETTE_OM_*` (voir `.env.example`) |
| Q12 — Espèces | **Non autorisées** par défaut. Le moyen « Espèces en agence » existe mais n'est pas coché. Le chauffeur ne vend ni n'encaisse jamais | Traçabilité | Paramètres › Moyens acceptés |
| Q13 — Fournisseur SMS | **Aucun.** Aucun code n'est envoyé. L'inscription par téléphone + PIN crée un compte marqué « numéro non vérifié ». Elle est **ouverte hors production et fermée en production** | Ne pas inventer d'envoi de SMS | Paramètres › « Autoriser en production l'inscription sans vérification SMS » |
| Q14 — Recettes des voyages commerciaux | **Inchangé** : le chauffeur garde la saisie des recettes sur ses missions actuelles. L'espace chauffeur navette ne permet ni vente ni encaissement | Pas de régression sur l'existant | `src/app/chauffeur/navette` |
| Q15 — Domaine | Voir D1 : chemins sur le domaine actuel | `sen-trajet.com` non confirmé | `src/proxy.ts` |
| Q16 — Titulaires des profils | **Comptes de test** seulement (voir le guide de test). Un compte = un rôle (voir D3) | Noms non fournis | Back-office › Utilisateurs |
| Q17 — CRM complet pour les rôles navette | **Non** (voir D5) | Moindre privilège | `src/lib/permissions.ts` |
| Q18 — Entreprises clientes | **Reporté** : rien n'est construit pour les entreprises | Hors du périmètre de cette version | — |
| Q19 — Vue du responsable d'entreprise | **Reporté** (voir Q18) | — | — |
| Q20 — Durée de conservation | **À décider.** Aucune purge automatique n'est en place | Décision juridique (CDP) | — |
| Q21 — Créations de la section 7.2 | **Préproduction = déploiement Preview de Vercel.** Tant que Preview n'a pas sa propre base, la navette y tourne sur une **base en mémoire isolée** (voir ci-dessous) | Ne jamais écrire en production | Vercel › Settings › Environment Variables |

## Protection de la production

- `scripts/migrate.ts` journalise l'environnement et la référence du projet de base, jamais l'URL ni le mot de passe. Si le déploiement n'est pas la production et que la base est celle de production (`krlxtssllnsycrkwnzrm`), **aucune migration ni aucun seed** n'est appliqué. Le journal affiche « Preview pointe vers la base de production : migrations ignorées ».
- Dans ce cas, l'application de Preview ne se connecte pas à la production. Elle utilise une base PGlite **en mémoire**, chargée de données fictives. De plus, toute écriture navette vers la base de production hors production est refusée côté serveur (`assertNavetteWritable`).
- Les données de test (« Client Test Navette », numéros `70 000 01 0x`, véhicule `TEST-0000`) ne sont créées que dans une base locale, en mémoire ou de préproduction, et seulement avec `SEED_DEMO=1`.
- `/api/navette/diagnostic` (permission `settings.manage`) indique quelle base est réellement utilisée : type, référence du projet, production oui ou non.
