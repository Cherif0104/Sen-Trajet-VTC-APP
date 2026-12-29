type Opt = { value: string; label: string };
const labelOf = (list: readonly Opt[], value: string | null | undefined) =>
  list.find((o) => o.value === value)?.label ?? value ?? "—";

export const ROLES = [
  { value: "super_admin", label: "Super administrateur" },
  { value: "admin", label: "Administrateur" },
  { value: "commercial", label: "Commercial" },
  { value: "flotte", label: "Gestionnaire de flotte" },
  { value: "financier", label: "Financier / comptable" },
  { value: "rh", label: "Ressources humaines" },
  { value: "mecanicien", label: "Mécanicien" },
  { value: "employe", label: "Personnel administratif" },
  { value: "client", label: "Client" },
  { value: "proprietaire", label: "Propriétaire partenaire" },
  { value: "chauffeur", label: "Chauffeur" },
  { value: "navette_admin", label: "Administrateur NAVETTE" },
  { value: "navette_commercial", label: "Responsable commercial NAVETTE" },
  { value: "navette_agent", label: "Agent NAVETTE (réservations et paiements)" },
  { value: "navette_exploitation", label: "Responsable exploitation NAVETTE" },
] as const;
export type Role = (typeof ROLES)[number]["value"];
export const STAFF_ROLES: Role[] = ["super_admin", "admin", "commercial", "flotte", "financier", "rh", "mecanicien", "employe"];
export const roleLabel = (v: string) => labelOf(ROLES, v);

export const ACCOUNT_TYPES = [
  { value: "particulier", label: "Particulier" },
  { value: "entreprise", label: "Entreprise" },
  { value: "organisation", label: "Organisation / ONG" },
  { value: "institution", label: "Institution" },
] as const;
export const CUSTOMER_STATUSES = [
  { value: "prospect", label: "Prospect", tone: "gold" },
  { value: "client", label: "Client", tone: "success" },
] as const;

export const accountTypeLabel = (v: string) => labelOf(ACCOUNT_TYPES, v);

export const SERVICES = [
  {
    slug: "location-avec-chauffeur",
    value: "location_chauffeur",
    title: "Location avec chauffeur",
    short: "Un chauffeur professionnel et un véhicule entretenu, à l'heure, à la journée ou sur plusieurs jours.",
    image: "/images/chauffeur.webp",
    points: [
      "Chauffeurs expérimentés, ponctuels et discrets",
      "Mise à disposition à l'heure, à la journée ou à la semaine",
      "Transferts aéroport AIBD, rendez-vous d'affaires, événements",
      "Véhicules propres, contrôlés avant chaque mission",
    ],
    audience: "Particuliers, cadres, délégations et visiteurs",
  },
  {
    slug: "location-corporate",
    value: "corporate",
    title: "Location corporate",
    short: "Des solutions de mobilité sur mesure pour les entreprises, institutions et organisations.",
    image: "/images/corporate.webp",
    points: [
      "Contrats de mise à disposition mensuels ou ponctuels",
      "Interlocuteur dédié et facturation entreprise",
      "Accueil de délégations et de partenaires",
      "Suivi des prestations depuis votre espace client",
    ],
    audience: "Entreprises, institutions, ambassades, ONG",
  },
  {
    slug: "groupes-et-minibus",
    value: "groupes",
    title: "Transport de groupes et minibus",
    short: "Minibus avec chauffeur pour séminaires, mariages, conférences, excursions et équipes.",
    image: "/images/groupes.webp",
    points: [
      "Navettes séminaires, conférences et événements",
      "Mariages, cérémonies et sorties de groupe",
      "Transport du personnel",
      "Coordination logistique sur plusieurs véhicules",
    ],
    audience: "Organisateurs d'événements, entreprises, familles",
  },
  {
    slug: "voyages-interurbains",
    value: "interurbain",
    title: "Voyages interurbains",
    short: "Des trajets confortables entre Dakar, Thiès, Tambacounda, Kédougou et les principales villes du Sénégal.",
    image: "/images/interurbain.webp",
    points: [
      "Dakar – Saint-Louis, Thiès, Touba",
      "Dakar – Tambacounda, Kédougou, Ziguinchor",
      "Aller simple, aller-retour ou circuit sur plusieurs jours",
      "Chauffeurs habitués aux longues distances",
    ],
    audience: "Voyageurs, familles, professionnels en déplacement",
  },
  {
    slug: "missions-terrain",
    value: "mission_terrain",
    title: "Missions terrain",
    short: "Pick-up et 4x4 avec chauffeur pour les missions en régions, chantiers et projets de développement.",
    image: "/images/mission-terrain.webp",
    points: [
      "Véhicules adaptés aux pistes et zones rurales",
      "Missions de plusieurs jours en régions",
      "ONG, bureaux d'études, projets et chantiers",
      "Planification avec votre équipe projet",
    ],
    audience: "ONG, bureaux d'études, projets, entreprises BTP",
  },
  {
    slug: "partenariat-proprietaires",
    value: "partenariat",
    title: "Partenariat propriétaires",
    short: "Confiez votre véhicule à SENTRAJET PREMIUM et suivez son exploitation en toute transparence.",
    image: "/images/partenariat.webp",
    points: [
      "Étude de votre véhicule et inspection",
      "Proposition de partenariat et contrat écrit",
      "Suivi de l'exploitation depuis votre espace propriétaire",
      "Reversements tracés selon les termes du contrat signé",
    ],
    audience: "Particuliers et entreprises propriétaires de véhicules",
  },
] as const;
export const SERVICE_OPTIONS: Opt[] = SERVICES.filter((s) => s.value !== "partenariat").map((s) => ({
  value: s.value,
  label: s.title,
}));
export const serviceLabel = (v: string) => SERVICES.find((s) => s.value === v)?.title ?? v;

export const INTERCITY_DESTINATIONS = [
  "Kédougou",
  "Tambacounda",
  "Thiès",
  "Touba",
  "Diourbel",
  "Saint-Louis",
  "Ziguinchor",
  "Dindéfelo",
  "Saraya",
  "Sabodala",
  "Bamako (Mali)",
  "Labé (Guinée)",
  "Conakry (Guinée)",
  "Nouakchott (Mauritanie)",
  "Abidjan (Côte d'Ivoire)",
];

export const REQUEST_STATUSES = [
  { value: "nouvelle", label: "Nouvelle demande", tone: "gold" },
  { value: "en_attente", label: "En attente de traitement", tone: "muted" },
  { value: "verification", label: "En cours de vérification", tone: "info" },
  { value: "devis_envoye", label: "Devis envoyé, en attente de réponse", tone: "info" },
  { value: "attente_client", label: "En attente d'informations du client", tone: "warning" },
  { value: "acceptee", label: "Acceptée", tone: "success" },
  { value: "confirmee", label: "Confirmée", tone: "success" },
  { value: "en_cours", label: "En cours d'exécution", tone: "info" },
  { value: "terminee", label: "Terminée", tone: "muted" },
  { value: "annulee", label: "Annulée", tone: "danger" },
  { value: "refusee", label: "Refusée", tone: "danger" },
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number]["value"];
export const RESERVATION_STATUSES: RequestStatus[] = ["acceptee", "confirmee", "en_cours", "terminee"];
export const OPEN_REQUEST_STATUSES: RequestStatus[] = ["nouvelle", "en_attente", "verification", "devis_envoye", "attente_client"];
export const requestStatusLabel = (v: string) => labelOf(REQUEST_STATUSES, v);

export const QUOTE_STATUSES = [
  { value: "brouillon", label: "Brouillon", tone: "muted" },
  { value: "envoye", label: "Envoyé", tone: "info" },
  { value: "negociation", label: "Contre-proposition du client", tone: "warning" },
  { value: "accepte", label: "Accepté", tone: "success" },
  { value: "refuse", label: "Refusé", tone: "danger" },
  { value: "expire", label: "Expiré", tone: "muted" },
] as const;
export const quoteStatusLabel = (v: string) => labelOf(QUOTE_STATUSES, v);

export const INVOICE_STATUSES = [
  { value: "brouillon", label: "Brouillon", tone: "muted" },
  { value: "emise", label: "Émise", tone: "info" },
  { value: "partielle", label: "Partiellement payée", tone: "warning" },
  { value: "payee", label: "Payée", tone: "success" },
  { value: "annulee", label: "Annulée", tone: "danger" },
] as const;
export const invoiceStatusLabel = (v: string) => labelOf(INVOICE_STATUSES, v);

export const PAYMENT_METHODS = [
  { value: "especes", label: "Espèces" },
  { value: "virement", label: "Virement bancaire" },
  { value: "wave", label: "Wave" },
  { value: "orange_money", label: "Orange Money" },
  { value: "cheque", label: "Chèque" },
  { value: "carte", label: "Carte bancaire" },
] as const;
export const paymentMethodLabel = (v: string) => labelOf(PAYMENT_METHODS, v);

/** Ce que couvre une demande de paiement adressée au client. */
export const PAYMENT_REQUEST_KINDS = [
  { value: "acompte", label: "Acompte" },
  { value: "solde", label: "Solde" },
  { value: "echeance", label: "Échéance" },
] as const;
export const paymentRequestKindLabel = (v: string) => labelOf(PAYMENT_REQUEST_KINDS, v);
export const PAYMENT_REQUEST_STATUSES = [
  { value: "demandee", label: "Demandé au client", tone: "info" },
  { value: "declaree", label: "Paiement déclaré, à vérifier", tone: "warning" },
  { value: "confirmee", label: "Paiement reçu", tone: "success" },
  { value: "rejetee", label: "Non reçu", tone: "danger" },
  { value: "annulee", label: "Remplacée", tone: "muted" },
] as const;

/** Nature d'un mouvement : encaissement client ou décaissement vers un propriétaire partenaire. */
export const PAYMENT_CATEGORIES = [
  { value: "acompte", label: "Acompte" },
  { value: "solde", label: "Solde" },
  { value: "echeance", label: "Échéance" },
  { value: "reversement", label: "Reversement" },
  { value: "avance", label: "Avance sur reversement" },
  { value: "traite", label: "Traite ou échéance convenue" },
  { value: "commission", label: "Commission" },
  { value: "caution", label: "Caution ou dépôt de garantie" },
] as const;
export const OWNER_PAYOUT_CATEGORIES = PAYMENT_CATEGORIES.filter((c) => ["reversement", "traite", "avance", "commission", "caution"].includes(c.value));
export const paymentCategoryLabel = (v: string | null | undefined) => (v ? labelOf(PAYMENT_CATEGORIES, v) : "");

export const EXPENSE_CATEGORIES = [
  { value: "carburant", label: "Carburant" },
  { value: "entretien", label: "Entretien et réparations" },
  { value: "assurance", label: "Assurance" },
  { value: "salaires", label: "Salaires et rémunérations" },
  { value: "avance_personnel", label: "Avance sur salaire (récupérable)" },
  { value: "note_de_frais", label: "Note de frais du personnel" },
  { value: "peage", label: "Péages" },
  { value: "stationnement", label: "Stationnement" },
  { value: "commission_coxeur", label: "Commission coxeur" },
  { value: "commission_intermediaire", label: "Commission intermédiaire (colis)" },
  { value: "bon_de_gare", label: "Bon et frais de gare" },
  { value: "frais_bagages", label: "Frais de bagages" },
  { value: "contravention", label: "Contravention" },
  { value: "restauration", label: "Restauration et frais de mission" },
  { value: "reversement", label: "Reversement propriétaire" },
  { value: "location_vehicule", label: "Location de véhicule (fournisseur)" },
  { value: "administratif", label: "Frais administratifs" },
  { value: "autre", label: "Autre" },
] as const;
export const expenseCategoryLabel = (v: string) => labelOf(EXPENSE_CATEGORIES, v);

export const COMMERCIAL_STATUSES = [
  { value: "disponible", label: "Disponible", tone: "success" },
  { value: "sur_demande", label: "Disponible sur réservation", tone: "success" },
  { value: "reserve", label: "Réservé", tone: "warning" },
  { value: "indisponible", label: "Indisponible", tone: "danger" },
  { value: "bientot", label: "Bientôt disponible", tone: "info" },
] as const;
export const commercialStatusLabel = (v: string) => labelOf(COMMERCIAL_STATUSES, v);

export const TECHNICAL_STATUSES = [
  { value: "operationnel", label: "Opérationnel", tone: "success" },
  { value: "a_inspecter", label: "À inspecter", tone: "warning" },
  { value: "en_maintenance", label: "En maintenance", tone: "warning" },
  { value: "immobilise", label: "Immobilisé", tone: "danger" },
] as const;
export const technicalStatusLabel = (v: string) => labelOf(TECHNICAL_STATUSES, v);

export const PUBLICATION_STATUSES = [
  { value: "brouillon", label: "Brouillon", tone: "muted" },
  { value: "a_valider", label: "À valider", tone: "warning" },
  { value: "publie", label: "Publié", tone: "success" },
  { value: "retire", label: "Retiré temporairement", tone: "muted" },
  { value: "archive", label: "Archivé", tone: "muted" },
] as const;
export const publicationStatusLabel = (v: string) => labelOf(PUBLICATION_STATUSES, v);

export const WITH_DRIVER = [
  { value: "inclus", label: "Avec chauffeur" },
  { value: "sur_demande", label: "Chauffeur sur demande" },
  { value: "sans", label: "Sans chauffeur" },
] as const;
export const withDriverLabel = (v: string) => labelOf(WITH_DRIVER, v);

export const TRANSMISSIONS = [
  { value: "manuelle", label: "Manuelle" },
  { value: "automatique", label: "Automatique" },
] as const;
export const FUELS = [
  { value: "essence", label: "Essence" },
  { value: "diesel", label: "Diesel" },
  { value: "hybride", label: "Hybride" },
  { value: "electrique", label: "Électrique" },
] as const;
export const optLabel = (list: readonly Opt[], v: string | null | undefined) => (v ? labelOf(list, v) : null);

export const MISSION_STATUSES = [
  { value: "planifiee", label: "Planifiée", tone: "info" },
  { value: "en_cours", label: "En cours", tone: "gold" },
  { value: "terminee", label: "Terminée", tone: "success" },
  { value: "annulee", label: "Annulée", tone: "danger" },
] as const;
export const missionStatusLabel = (v: string) => labelOf(MISSION_STATUSES, v);

export const MISSION_KINDS = [
  { value: "location", label: "Location avec chauffeur", tone: "info" },
  { value: "mise_a_disposition", label: "Mise à disposition / contrat entreprise", tone: "gold" },
  { value: "voyage_commercial", label: "Voyage commercial interurbain", tone: "success" },
] as const;
export const missionKindLabel = (v: string) => labelOf(MISSION_KINDS, v);

export const REVENUE_KINDS = [
  { value: "places", label: "Vente de places" },
  { value: "bagages", label: "Bagages des passagers" },
  { value: "colis", label: "Colis transportés" },
  { value: "prestation", label: "Prestation client" },
  { value: "autre", label: "Autre recette" },
] as const;
export const revenueKindLabel = (v: string) => labelOf(REVENUE_KINDS, v);

export const PARCEL_STATUSES = [
  { value: "enregistre", label: "Enregistré", tone: "info" },
  { value: "en_transit", label: "En route", tone: "gold" },
  { value: "arrive", label: "Arrivé, à remettre", tone: "warning" },
  { value: "livre", label: "Remis", tone: "success" },
  { value: "non_recupere", label: "Non récupéré", tone: "danger" },
  { value: "incident", label: "Incident (perdu, abîmé)", tone: "danger" },
] as const;
export const parcelStatusLabel = (v: string) => labelOf(PARCEL_STATUSES, v);

export const PARCEL_PAYMENT_STATUSES = [
  { value: "paye", label: "Payé au départ", tone: "success" },
  { value: "a_destination", label: "À payer par le destinataire", tone: "warning" },
  { value: "offert", label: "Gratuit / geste commercial", tone: "muted" },
] as const;
export const parcelPaymentLabel = (v: string) => labelOf(PARCEL_PAYMENT_STATUSES, v);

/** Catégories proposées en saisie rapide pendant une mission. */
export const MISSION_EXPENSE_CATEGORIES = ["carburant", "commission_coxeur", "commission_intermediaire", "bon_de_gare", "peage", "stationnement", "frais_bagages", "contravention", "restauration", "entretien", "autre"] as const;

export const DRIVER_STATUSES = [
  { value: "actif", label: "Actif", tone: "success" },
  { value: "indisponible", label: "Indisponible", tone: "warning" },
  { value: "inactif", label: "Inactif", tone: "muted" },
] as const;

export const MAINTENANCE_TYPES = [
  { value: "vidange", label: "Vidange" },
  { value: "revision", label: "Révision" },
  { value: "pneus", label: "Pneumatiques" },
  { value: "freins", label: "Freins" },
  { value: "visite_technique", label: "Visite technique" },
  { value: "assurance", label: "Renouvellement assurance" },
  { value: "reparation", label: "Réparation" },
  { value: "autre", label: "Autre" },
] as const;
export const maintenanceTypeLabel = (v: string) => labelOf(MAINTENANCE_TYPES, v);
export const MAINTENANCE_STATUSES = [
  { value: "planifie", label: "Planifié", tone: "info" },
  { value: "en_cours", label: "En cours", tone: "warning" },
  { value: "termine", label: "Terminé", tone: "success" },
  { value: "annule", label: "Annulé", tone: "muted" },
] as const;

export const SUBMISSION_STATUSES = [
  { value: "soumis", label: "Soumission reçue", tone: "gold" },
  { value: "en_revue", label: "En cours d'examen", tone: "info" },
  { value: "inspection", label: "Inspection planifiée", tone: "info" },
  { value: "proposition", label: "Proposition envoyée", tone: "warning" },
  { value: "contrat", label: "Contrat signé", tone: "success" },
  { value: "integre", label: "Intégré à la flotte", tone: "success" },
  { value: "suivi", label: "En exploitation", tone: "success" },
  { value: "refuse", label: "Non retenu", tone: "danger" },
] as const;
export const submissionStatusLabel = (v: string) => labelOf(SUBMISSION_STATUSES, v);

export const OWNER_STATUSES = [
  { value: "prospect", label: "Prospect", tone: "muted" },
  { value: "en_revue", label: "En revue", tone: "info" },
  { value: "actif", label: "Partenaire actif", tone: "success" },
  { value: "suspendu", label: "Suspendu", tone: "danger" },
] as const;

export const DOC_TYPES = [
  { value: "carte_grise", label: "Carte grise" },
  { value: "assurance", label: "Attestation d'assurance" },
  { value: "visite_technique", label: "Visite technique" },
  { value: "permis", label: "Permis de conduire" },
  { value: "piece_identite", label: "Pièce d'identité" },
  { value: "contrat", label: "Contrat" },
  { value: "photo", label: "Photo du véhicule" },
  { value: "contrat_travail", label: "Contrat de travail" },
  { value: "cv", label: "CV" },
  { value: "diplome", label: "Diplôme ou attestation de formation" },
  { value: "casier", label: "Extrait de casier judiciaire" },
  { value: "certificat_medical", label: "Certificat médical" },
  { value: "attestation", label: "Attestation (travail, résidence…)" },
  { value: "rib", label: "RIB ou coordonnées de paiement" },
  { value: "facture", label: "Facture ou reçu" },
  { value: "autre", label: "Autre document" },
] as const;
export const docTypeLabel = (v: string) => labelOf(DOC_TYPES, v);
export const DOC_STATUSES = [
  { value: "en_attente", label: "En attente", tone: "warning" },
  { value: "valide", label: "Validé", tone: "success" },
  { value: "refuse", label: "Refusé", tone: "danger" },
] as const;

export const CONTRACT_TYPES = [
  { value: "client", label: "Contrat de prestation client" },
  { value: "corporate", label: "Contrat corporate" },
  { value: "proprietaire", label: "Contrat d'exploitation (propriétaire partenaire)" },
  { value: "fournisseur", label: "Contrat fournisseur (location de véhicule…)" },
  { value: "acquisition", label: "Acquisition d'un véhicule (achat, vente échelonnée)" },
  { value: "travail", label: "Contrat de travail" },
] as const;
export const contractTypeLabel = (v: string) => labelOf(CONTRACT_TYPES, v);
export const CONTRACT_STATUSES = [
  { value: "brouillon", label: "Brouillon", tone: "muted" },
  { value: "envoye", label: "Envoyé pour signature", tone: "info" },
  { value: "signe", label: "Signé", tone: "success" },
  { value: "actif", label: "Actif", tone: "success" },
  { value: "termine", label: "Terminé", tone: "muted" },
  { value: "resilie", label: "Résilié", tone: "danger" },
] as const;

export const MESSAGE_STATUSES = [
  { value: "nouveau", label: "Nouveau", tone: "gold" },
  { value: "lu", label: "Lu", tone: "muted" },
  { value: "traite", label: "Traité", tone: "success" },
  { value: "archive", label: "Archivé", tone: "muted" },
] as const;

export const TESTIMONIAL_STATUSES = [
  { value: "en_attente", label: "En attente de validation", tone: "warning" },
  { value: "publie", label: "Publié", tone: "success" },
  { value: "refuse", label: "Refusé", tone: "danger" },
] as const;

export type Tone = "gold" | "muted" | "info" | "warning" | "success" | "danger";
export function toneOf(list: readonly { value: string; tone: string }[], value: string): Tone {
  return (list.find((o) => o.value === value)?.tone as Tone) ?? "muted";
}
export { labelOf };

export const SUPPLIER_CATEGORIES = [
  { value: "carburant", label: "Carburant" },
  { value: "garage", label: "Garage et mécanique" },
  { value: "pneus", label: "Pneumatiques" },
  { value: "pieces", label: "Pièces détachées" },
  { value: "assurance", label: "Assurance" },
  { value: "lavage", label: "Lavage et entretien" },
  { value: "vehicules", label: "Location ou mise à disposition de véhicules" },
  { value: "chauffeurs", label: "Chauffeurs indépendants" },
  { value: "hebergement", label: "Hébergement et restauration" },
  { value: "services", label: "Services et prestataires" },
  { value: "autre", label: "Autre" },
] as const;
export const supplierCategoryLabel = (v: string) => labelOf(SUPPLIER_CATEGORIES, v);

export const POST_KINDS = [
  { value: "actualite", label: "Actualité", tone: "info" },
  { value: "mission", label: "Mission réalisée", tone: "success" },
  { value: "offre", label: "Offre", tone: "gold" },
  { value: "annonce", label: "Annonce partenaire", tone: "warning" },
  { value: "guide", label: "Guide pratique", tone: "muted" },
] as const;
export type PostKind = (typeof POST_KINDS)[number]["value"];
export const postKindLabel = (v: string) => labelOf(POST_KINDS, v);

export const DESTINATION_KINDS = [
  { value: "ville", label: "Ville et région" },
  { value: "localite", label: "Localité de l'Est" },
  { value: "international", label: "Trajet transfrontalier" },
] as const;
export const destinationKindLabel = (v: string) => labelOf(DESTINATION_KINDS, v);

export const PAYABLE_KINDS = [
  { value: "loyer", label: "Loyer" },
  { value: "forfait", label: "Forfait propriétaire" },
  { value: "caution", label: "Caution" },
  { value: "penalite", label: "Pénalité" },
  { value: "autre", label: "Autre" },
] as const;
export const payableKindLabel = (v: string) => labelOf(PAYABLE_KINDS, v);
export const PAYABLE_STATUSES = [
  { value: "a_payer", label: "À payer", tone: "warning" },
  { value: "paye", label: "Payé", tone: "success" },
  { value: "annule", label: "Annulé", tone: "muted" },
] as const;

export const VEHICLE_OWNERSHIP = [
  { value: "propre", label: "Propriété de SENTRAJET PREMIUM" },
  { value: "location_fournisseur", label: "Loueur indépendant (société de location)" },
  { value: "proprietaire_partenaire", label: "Propriétaire partenaire (particulier ou entreprise)" },
] as const;
export const vehicleOwnershipLabel = (v: string) => labelOf(VEHICLE_OWNERSHIP, v);

/* ───────── Ressources humaines ───────── */

export const EMPLOYEE_POSITIONS = [
  { value: "direction", label: "Direction" },
  { value: "chauffeur", label: "Chauffeur" },
  { value: "commercial", label: "Commercial" },
  { value: "gestionnaire_flotte", label: "Gestionnaire de flotte" },
  { value: "mecanicien", label: "Mécanicien" },
  { value: "comptable", label: "Comptable / financier" },
  { value: "rh", label: "Ressources humaines" },
  { value: "administratif", label: "Administratif / assistanat" },
  { value: "autre", label: "Autre poste" },
] as const;
export const employeePositionLabel = (v: string) => labelOf(EMPLOYEE_POSITIONS, v);

export const EMPLOYMENT_TYPES = [
  { value: "cdi", label: "CDI" },
  { value: "cdd", label: "CDD" },
  { value: "stage", label: "Stage" },
  { value: "journalier", label: "Journalier" },
  { value: "prestataire", label: "Prestataire" },
] as const;
export const employmentTypeLabel = (v: string) => labelOf(EMPLOYMENT_TYPES, v);

export const EMPLOYEE_STATUSES = [
  { value: "actif", label: "En poste", tone: "success" },
  { value: "essai", label: "Période d'essai", tone: "info" },
  { value: "conge", label: "En congé", tone: "warning" },
  { value: "suspendu", label: "Suspendu", tone: "danger" },
  { value: "sorti", label: "Sorti des effectifs", tone: "muted" },
] as const;

export const VALIDATION_STATUSES = [
  { value: "en_attente", label: "En attente de validation", tone: "warning" },
  { value: "valide", label: "Validé", tone: "success" },
  { value: "rejete", label: "Refusé", tone: "danger" },
] as const;

export const LEAVE_TYPES = [
  { value: "conge_annuel", label: "Congé annuel" },
  { value: "maladie", label: "Maladie" },
  { value: "permission", label: "Permission exceptionnelle" },
  { value: "sans_solde", label: "Congé sans solde" },
  { value: "maternite_paternite", label: "Maternité / paternité" },
  { value: "autre", label: "Autre absence" },
] as const;
export const leaveTypeLabel = (v: string) => labelOf(LEAVE_TYPES, v);

export const REQUEST_STATUSES_HR = [
  { value: "en_attente", label: "En attente", tone: "warning" },
  { value: "approuve", label: "Approuvé", tone: "success" },
  { value: "rejete", label: "Refusé", tone: "danger" },
  { value: "annule", label: "Annulé", tone: "muted" },
  { value: "verse", label: "Versé", tone: "info" },
  { value: "deduit", label: "Déduit de la paie", tone: "muted" },
] as const;

export const PAYSLIP_STATUSES = [
  { value: "brouillon", label: "Brouillon", tone: "muted" },
  { value: "a_valider", label: "À valider", tone: "warning" },
  { value: "valide", label: "Validé, à payer", tone: "info" },
  { value: "paye", label: "Payé", tone: "success" },
  { value: "annule", label: "Annulé", tone: "muted" },
] as const;

export const EXPENSE_STATUSES = [
  { value: "a_valider", label: "À valider", tone: "warning" },
  { value: "validee", label: "Validée", tone: "success" },
  { value: "rejetee", label: "Refusée", tone: "danger" },
  { value: "sans_justificatif", label: "Justificatif manquant", tone: "danger" },
] as const;

export const expenseStatusLabel = (v: string) => labelOf(EXPENSE_STATUSES, v);

export const APPROVAL_KINDS = [
  { value: "expense", label: "Dépense" },
  { value: "leave", label: "Congé ou absence" },
  { value: "advance", label: "Avance sur salaire" },
  { value: "payslip", label: "Bulletin de paie" },
  { value: "employee_create", label: "Nouvelle fiche RH" },
  { value: "employee_change", label: "Modification de fiche RH" },
  { value: "quote_validation", label: "Validation de devis" },
  { value: "billing_request", label: "Facture à établir" },
] as const;
export const approvalKindLabel = (v: string) => labelOf(APPROVAL_KINDS, v);

export const VEHICLE_CONDITIONS = [
  { value: "neuf", label: "Neuf" },
  { value: "tres_bon", label: "Très bon état" },
  { value: "bon", label: "Bon état" },
  { value: "moyen", label: "État moyen" },
  { value: "a_reviser", label: "À réviser" },
] as const;
export const vehicleConditionLabel = (v: string) => labelOf(VEHICLE_CONDITIONS, v);

export const CONTRACT_EVENT_KINDS = [
  { value: "avenant", label: "Avenant" },
  { value: "etat_des_lieux", label: "État des lieux / remise du véhicule" },
  { value: "relance", label: "Relance ou mise en demeure" },
  { value: "renouvellement", label: "Renouvellement" },
  { value: "resiliation", label: "Résiliation ou préavis" },
  { value: "note", label: "Note de suivi" },
] as const;
export const contractEventKindLabel = (v: string) => labelOf(CONTRACT_EVENT_KINDS, v);

/** Contrat attendu selon l'origine du véhicule. */
export const CONTRACT_FOR_OWNERSHIP: Record<string, string> = {
  propre: "acquisition",
  location_fournisseur: "fournisseur",
  proprietaire_partenaire: "proprietaire",
};
