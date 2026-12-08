/** Référentiels du catalogue de flotte : partagés par le site, le back-office et les tests. */

type Opt = { value: string; label: string };
const label = (list: readonly Opt[], v: string | null | undefined) => (v ? (list.find((o) => o.value === v)?.label ?? null) : null);

export const BODY_TYPES = [
  { value: "citadine", label: "Citadine" },
  { value: "compacte", label: "Compacte" },
  { value: "berline", label: "Berline" },
  { value: "break", label: "Break" },
  { value: "suv", label: "SUV" },
  { value: "4x4", label: "4x4 tout-terrain" },
  { value: "pick-up", label: "Pick-up" },
  { value: "monospace", label: "Monospace" },
  { value: "van", label: "Van" },
  { value: "minibus", label: "Minibus" },
  { value: "midibus", label: "Midibus" },
  { value: "autocar", label: "Autocar" },
  { value: "fourgonnette", label: "Fourgonnette" },
  { value: "fourgon", label: "Fourgon" },
  { value: "camion", label: "Camion" },
] as const;
export const bodyTypeLabel = (v: string | null | undefined) => label(BODY_TYPES, v);

export const DRIVETRAINS = [
  { value: "4x2", label: "4x2" },
  { value: "4x4", label: "4x4" },
  { value: "traction", label: "Traction" },
  { value: "propulsion", label: "Propulsion" },
] as const;
export const drivetrainLabel = (v: string | null | undefined) => label(DRIVETRAINS, v);

export const COMFORT_LEVELS = [
  { value: "standard", label: "Standard" },
  { value: "confort", label: "Confort" },
  { value: "business", label: "Business" },
  { value: "premium", label: "Premium" },
  { value: "luxe", label: "Luxe / VIP" },
] as const;
export const comfortLevelLabel = (v: string | null | undefined) => label(COMFORT_LEVELS, v);
export const comfortRank = (v: string | null | undefined) => COMFORT_LEVELS.findIndex((c) => c.value === v);

export const FEATURE_GROUPS = [
  { value: "confort", label: "Confort" },
  { value: "technologie", label: "Technologie" },
  { value: "securite", label: "Sécurité" },
  { value: "praticite", label: "Praticité" },
] as const;
export const featureGroupLabel = (v: string | null | undefined) => label(FEATURE_GROUPS, v) ?? "Autres";

/** Vues d'une galerie complète, dans l'ordre de présentation. */
export const VEHICLE_VIEWS = [
  { value: "avant", label: "Vue avant", side: "exterieur" },
  { value: "trois-quarts-avant", label: "Trois quarts avant", side: "exterieur" },
  { value: "lateral-gauche", label: "Profil gauche", side: "exterieur" },
  { value: "lateral-droit", label: "Profil droit", side: "exterieur" },
  { value: "trois-quarts-arriere", label: "Trois quarts arrière", side: "exterieur" },
  { value: "arriere", label: "Vue arrière", side: "exterieur" },
  { value: "interieur", label: "Vue générale de l'intérieur", side: "interieur" },
  { value: "habitacle-avant", label: "Habitacle avant", side: "interieur" },
  { value: "tableau-de-bord", label: "Tableau de bord", side: "interieur" },
  { value: "sieges", label: "Sièges conducteur et passagers", side: "interieur" },
  { value: "rang-2", label: "Deuxième rangée", side: "interieur" },
  { value: "rang-3", label: "Troisième rangée", side: "interieur" },
  { value: "bagages", label: "Espace bagages", side: "interieur" },
  { value: "coffre-ouvert", label: "Coffre ouvert", side: "interieur" },
  { value: "equipements", label: "Détail des équipements", side: "interieur" },
] as const;
export type VehicleView = (typeof VEHICLE_VIEWS)[number]["value"];
export const vehicleViewLabel = (v: string | null | undefined) => label(VEHICLE_VIEWS, v);
export const viewSide = (v: string | null | undefined) => VEHICLE_VIEWS.find((x) => x.value === v)?.side ?? null;

/** Ce que couvre un tarif affiché : chaque élément doit être précisé avant publication d'un prix. */
export const PRICE_INCLUDE_ITEMS = [
  { value: "chauffeur", label: "Chauffeur" },
  { value: "carburant", label: "Carburant" },
  { value: "peages", label: "Péages" },
  { value: "stationnement", label: "Stationnement" },
  { value: "deplacement", label: "Frais de déplacement hors Dakar" },
  { value: "hebergement", label: "Hébergement et repas du chauffeur" },
] as const;
export type PriceIncludes = Record<string, "inclus" | "exclu">;
export const missingIncludes = (inc: PriceIncludes) => PRICE_INCLUDE_ITEMS.filter((i) => inc[i.value] !== "inclus" && inc[i.value] !== "exclu");

export const PRICE_FORMULAS = [
  { key: "priceHour", label: "Heure", unit: "/ heure" },
  { key: "priceHalfDay", label: "Demi-journée", unit: "/ demi-journée" },
  { key: "priceDay", label: "Journée", unit: "/ jour" },
  { key: "priceWeek", label: "Semaine", unit: "/ semaine" },
  { key: "priceMonth", label: "Mois", unit: "/ mois" },
  { key: "priceTrip", label: "Forfait trajet", unit: "à partir de" },
] as const;
export type PriceKey = (typeof PRICE_FORMULAS)[number]["key"];

export const UNAVAILABILITY_REASONS = [
  { value: "maintenance", label: "Maintenance" },
  { value: "reserve", label: "Réservé" },
  { value: "client_pro", label: "Affecté à un client professionnel" },
  { value: "autre", label: "Autre" },
] as const;
export const unavailabilityReasonLabel = (v: string | null | undefined) => label(UNAVAILABILITY_REASONS, v);

/** Note du véhicule (moyenne de ces critères), distincte du service et du chauffeur. */
export const REVIEW_CRITERIA = [
  { value: "seats", label: "Confort des sièges" },
  { value: "cleanliness", label: "Propreté intérieure" },
  { value: "condition", label: "État général" },
  { value: "aircon", label: "Climatisation" },
  { value: "space", label: "Espace intérieur" },
  { value: "ride", label: "Confort de conduite" },
  { value: "value", label: "Rapport qualité-prix" },
] as const;
export type ReviewCriterion = (typeof REVIEW_CRITERIA)[number]["value"];

export const REVIEW_STATUSES = [
  { value: "en_attente", label: "À modérer", tone: "warning" },
  { value: "publie", label: "Publié", tone: "success" },
  { value: "rejete", label: "Refusé", tone: "danger" },
] as const;

/** Disponibilité affichée au public, calculée à partir du back-office. */
export const AVAILABILITY = [
  { value: "disponible", label: "Disponible", tone: "success" },
  { value: "sur_reservation", label: "Disponible sur réservation", tone: "success" },
  { value: "en_mission", label: "En mission", tone: "info" },
  { value: "reserve", label: "Réservé", tone: "warning" },
  { value: "maintenance", label: "En maintenance", tone: "warning" },
  { value: "indisponible", label: "Indisponible", tone: "danger" },
  { value: "bientot", label: "Bientôt disponible", tone: "info" },
] as const;
export type Availability = (typeof AVAILABILITY)[number]["value"];
export const availabilityLabel = (v: string) => label(AVAILABILITY, v) ?? v;
export const availabilityTone = (v: string) => AVAILABILITY.find((a) => a.value === v)?.tone ?? "muted";

type AvailabilityInput = {
  commercialStatus: string;
  technicalStatus: string;
  availableFrom?: string | null;
  /** Mission en cours maintenant. */
  onMission?: boolean;
  /** Période d'indisponibilité ou réservation couvrant aujourd'hui. */
  blockedToday?: { reason: string } | null;
};

/** Ordre de priorité : immobilisation technique, mission en cours, blocage du jour, puis statut commercial. */
export function computeAvailability(v: AvailabilityInput, today = new Date().toISOString().slice(0, 10)): Availability {
  if (v.technicalStatus === "en_maintenance" || v.technicalStatus === "immobilise") return "maintenance";
  if (v.onMission) return "en_mission";
  if (v.blockedToday) return v.blockedToday.reason === "maintenance" ? "maintenance" : v.blockedToday.reason === "autre" ? "indisponible" : "reserve";
  if (v.commercialStatus === "indisponible") return "indisponible";
  if (v.commercialStatus === "reserve") return "reserve";
  if (v.commercialStatus === "bientot" || (v.availableFrom && v.availableFrom > today)) return "bientot";
  if (v.commercialStatus === "disponible") return "disponible";
  return "sur_reservation";
}

/** Réservable pour une date future : une mission ou une réservation du jour n'empêche pas une autre période. */
export const isBookable = (a: Availability) => a === "disponible" || a === "sur_reservation" || a === "bientot" || a === "en_mission" || a === "reserve";

/** Deux périodes [début, fin] se chevauchent (dates ISO ou instants). */
export const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) => aStart < bEnd && bStart < aEnd;

/** Une URL de vidéo acceptée : YouTube, Vimeo ou fichier MP4 en HTTPS. */
export function videoEmbed(url: string): { kind: "iframe" | "video"; src: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "");
  if (host === "youtube.com" || host === "m.youtube.com") {
    const id = u.searchParams.get("v") ?? (u.pathname.startsWith("/shorts/") ? u.pathname.split("/")[2] : null);
    return id && /^[\w-]{6,20}$/.test(id) ? { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${id}` } : null;
  }
  if (host === "youtu.be") {
    const id = u.pathname.slice(1);
    return /^[\w-]{6,20}$/.test(id) ? { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${id}` } : null;
  }
  if (host === "vimeo.com") {
    const id = u.pathname.split("/").filter(Boolean)[0];
    return id && /^\d+$/.test(id) ? { kind: "iframe", src: `https://player.vimeo.com/video/${id}?dnt=1` } : null;
  }
  if (/\.mp4$/i.test(u.pathname)) return { kind: "video", src: u.toString() };
  return null;
}

/** Statistiques d'avis à partir des avis publiés uniquement. */
export function reviewSummary(reviews: { vehicleRating: number; serviceRating: number | null; driverRating: number | null; ratings: Partial<Record<string, number>>; verified: boolean }[]) {
  const count = reviews.length;
  if (!count) return null;
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
  const distribution = [5, 4, 3, 2, 1].map((star) => ({ star, count: reviews.filter((r) => Math.round(r.vehicleRating) === star).length }));
  return {
    count,
    verified: reviews.filter((r) => r.verified).length,
    vehicle: avg(reviews.map((r) => r.vehicleRating))!,
    service: avg(reviews.map((r) => r.serviceRating).filter((x): x is number => x !== null)),
    driver: avg(reviews.map((r) => r.driverRating).filter((x): x is number => x !== null)),
    criteria: REVIEW_CRITERIA.map((c) => ({ ...c, avg: avg(reviews.map((r) => r.ratings[c.value]).filter((x): x is number => typeof x === "number")) })),
    distribution,
  };
}
