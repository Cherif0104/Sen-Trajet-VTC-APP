# SENTRAJET PREMIUM

Plateforme d'IMPULCIA AFRIQUE pour la marque **SENTRAJET PREMIUM — Executive Chauffeur & Mobility Services** (Sénégal, montants en FCFA).

Elle réunit dans une seule application Next.js :

- **Site public** : accueil, prestations, flotte, réservation et demande de devis, page « Devenir propriétaire », partenaires, FAQ, contact, mentions légales, SEO (sitemap, robots, métadonnées) et bouton WhatsApp.
- **Catalogue de flotte** (`/vehicules`) : familles et sous-catégories (pages `/vehicules/categorie/…` indexables), filtres avancés, fiche détaillée (galerie plein écran avec zoom, glisser et clavier, vidéos, photos réelles distinguées des illustrations, caractéristiques groupées, équipements par famille, formules tarifaires avec ce qui est inclus ou non, disponibilité et périodes réservées, avis clients vérifiés), comparateur jusqu'à 4 véhicules (`/vehicules/comparer`), données structurées `Car` avec note uniquement issue d'avis publiés.
- **Espace client** (`/espace`) : demandes, devis (PDF, acceptation ou refus), réservations, factures, avis sur les prestations terminées, notifications, profil particulier ou entreprise.
- **Espace propriétaire** (`/proprietaire`) : propositions de véhicules, documents, contrats, reversements.
- **Espace chauffeur** (`/chauffeur`) : missions affectées, démarrage et clôture avec kilométrage.
- **Back-office ERP/CRM** (`/admin`) : tableau de bord, demandes, devis, missions, clients, messages, véhicules, catégories, équipements, maintenance, chauffeurs, propriétaires et propositions, contrats, factures et paiements, finances et dépenses, rapports et exports (CSV, PDF), avis clients (modération et signalements), statistiques du catalogue (consultations, demandes et conversion par véhicule), contenus du site, partenaires, témoignages, utilisateurs et rôles, paramètres, journal d'audit.
- **Workflows** : page « À traiter » (prochaines étapes de chaque dossier, de la demande à l'encaissement), menu « Créer » et palette Ctrl K, envoi des devis, factures, demandes d'acompte et de paiement Wave par WhatsApp, demandes de validation ou de facturation confiées à un agent, génération des accès aux espaces client, propriétaire et chauffeur.

## SEN TRAJET NAVETTE (Dakar–Thiès, en test)

Navette à la place, en cours de construction sur la branche `cursor/navette-dakar-thies-1bf8` :

- **Voyageurs** (`/navette`) : application installable à part (PWA « SEN TRAJET Navette », portée `/navette`), avec :
  - une présentation au premier lancement ;
  - une connexion par téléphone et PIN en cases (4 chiffres, réglable à 6) ;
  - le choix du départ et des arrêts, le blocage des places et les consignes de paiement ;
  - des billets électroniques avec QR code signé, affichés en plein écran.
  - Pour régénérer les icônes : `node scripts/navette-icons.mjs`.
- **Back-office** (`/gestion-navette`) : départs, réservations, rapprochement des paiements, lignes et arrêts, horaires, véhicules, paramètres.
- **Chauffeurs** (`/chauffeur/navette`) : contrôle des billets à bord (caméra ou code), départ effectif, clôture avec absents. Pas de vente ni d'encaissement.

Seul le **rapprochement administratif** des paiements est actif ; Wave et Orange Money par API sont affichés « non connectée ». Aucun SMS n'est envoyé. Les réglages par défaut et leur justification sont dans [`docs/navette-defauts-retenus.md`](docs/navette-defauts-retenus.md), le parcours de test dans [`docs/guide-test-navette.md`](docs/guide-test-navette.md). En local, le voyageur de test est **70 000 01 01** (PIN **2468**) et les comptes `*.navette@demo.sentrajet.sn` utilisent `Demo2026!`.

Un déploiement hors production qui pointerait vers la base de production n'y applique aucune migration et tourne sur une base en mémoire isolée (voir `scripts/migrate.ts` et `src/server/db/index.ts`).

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Drizzle ORM, PostgreSQL (Supabase) en production, PGlite en local, pdf-lib pour les devis et factures, Resend pour les e-mails.

## Démarrer en local

```bash
npm install
npm run dev
```

L'application est servie sur http://localhost:43123.

Sans `DATABASE_URL`, une base PGlite est créée dans `.data/pglite`, migrée automatiquement et remplie de **données de démonstration** (clairement marquées « démo »). Elles ne sont jamais chargées en production.

| Rôle | E-mail | Mot de passe |
| --- | --- | --- |
| Super administrateur | admin@demo.sentrajet.sn | Demo2026! |
| Commercial | commercial@demo.sentrajet.sn | Demo2026! |
| Flotte | flotte@demo.sentrajet.sn | Demo2026! |
| Financier | finance@demo.sentrajet.sn | Demo2026! |
| Client particulier | client@demo.sentrajet.sn | Demo2026! |
| Client entreprise | entreprise@demo.sentrajet.sn | Demo2026! |
| Propriétaire | proprietaire@demo.sentrajet.sn | Demo2026! |
| Chauffeur | chauffeur@demo.sentrajet.sn | Demo2026! |

Réinitialiser la base locale : `npm run db:reset-local`.

## Scripts

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur de développement (port 43123) |
| `npm run build` / `npm start` | Build et serveur de production |
| `npm run typecheck` | Vérification TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Tests Vitest (base PGlite en mémoire) |
| `npm run db:generate` | Génère une migration après modification de `src/server/db/schema.ts` |
| `npm run db:migrate` | Applique les migrations sur `DATABASE_URL`, active le RLS et crée le super administrateur |

## Variables d'environnement

Voir [`.env.example`](.env.example). En production, renseigner au minimum `DATABASE_URL`, `NEXT_PUBLIC_SITE_URL`, `SEED_ADMIN_EMAIL` et `SEED_ADMIN_PASSWORD`. Le build Vercel (`npm run vercel-build`) applique les migrations avant `next build`.

## Sécurité

- Les permissions sont vérifiées côté serveur dans chaque page, Server Action et route API (`src/lib/permissions.ts`, `src/server/auth.ts`). Masquer un bouton n'accorde ni ne retire jamais un droit.
- Sessions par cookie HTTP-only, mots de passe hachés avec scrypt.
- Fichiers stockés en base et servis après contrôle d'accès (`/api/files/[id]`).
- Tables Supabase verrouillées : RLS activé sans politique, droits retirés aux rôles `anon` et `authenticated`. Seul le serveur accède aux données.
- Accès générés par l'équipe : le mot de passe initial est saisi dans Paramètres et conservé en base (jamais dans le code). Il doit être changé à la première connexion et expire au bout de 14 jours.
- Actions sensibles tracées dans le journal d'audit. Exports CSV protégés contre l'injection de formules.

## Contenus à fournir avant la mise en ligne commerciale

Le site n'affiche aucune information inventée. Ces éléments se saisissent dans le back-office (Contenus, Paramètres, Véhicules, Partenaires) :

- logo officiel, NINEA, RCCM, adresse, textes légaux (mentions, CGV, confidentialité) ;
- tarifs validés par véhicule, avec ce qu'ils couvrent (carburant, péages…) ; sans tarif validé, le site affiche « sur devis » ;
- caractéristiques réelles et photos des véhicules (une image non issue du véhicule exact est cochée « Illustration » et signalée comme telle) ;
- chiffres clés réels (masqués tant qu'ils sont vides) ;
- partenaires, avec autorisation écrite d'utiliser leur nom et leur logo ;
- clé Resend et domaine d'envoi vérifié pour les e-mails.
