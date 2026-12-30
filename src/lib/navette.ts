import { z } from "zod";

/**
 * SEN TRAJET NAVETTE — constantes partagées (serveur et écrans).
 * Les valeurs par défaut ci-dessous sont celles retenues dans `docs/navette-defauts-retenus.md` ;
 * celles marquées « paramètre » se modifient sans code depuis /gestion-navette/parametres
 * (table `settings`, clé `navette`).
 */

export const NAVETTE_BRAND = {
  name: "SEN TRAJET NAVETTE",
  service: "Navette Dakar–Thiès",
  tagline: "Une solution SEN TRAJET",
} as const;

export const DIRECTIONS = [
  { value: "aller", label: "Thiès → Dakar" },
  { value: "retour", label: "Dakar → Thiès" },
] as const;
export type Direction = (typeof DIRECTIONS)[number]["value"];
export const directionLabel = (d: string) => DIRECTIONS.find((x) => x.value === d)?.label ?? d;

export const DEPARTURE_STATUSES = [
  { value: "brouillon", label: "Brouillon", tone: "muted" },
  { value: "planifie", label: "Planifié (non ouvert)", tone: "info" },
  { value: "ouvert", label: "Ouvert à la réservation", tone: "success" },
  { value: "complet", label: "Complet", tone: "warning" },
  { value: "embarquement", label: "Embarquement", tone: "gold" },
  { value: "en_cours", label: "En route", tone: "gold" },
  { value: "termine", label: "Terminé", tone: "muted" },
  { value: "annule", label: "Annulé", tone: "danger" },
] as const;
/** Statuts où un client peut encore réserver (sous réserve de l'heure limite). */
export const BOOKABLE_DEPARTURE_STATUSES = ["ouvert"] as const;
/** Statuts où le chauffeur contrôle les billets. */
export const BOARDING_DEPARTURE_STATUSES = ["ouvert", "complet", "embarquement", "en_cours"] as const;

export const BOOKING_STATUSES = [
  { value: "en_attente_paiement", label: "En attente de paiement", tone: "warning" },
  { value: "confirmee", label: "Confirmée", tone: "success" },
  { value: "effectuee", label: "Voyage effectué", tone: "muted" },
  { value: "expiree", label: "Expirée (non payée à temps)", tone: "muted" },
  { value: "annulee", label: "Annulée", tone: "danger" },
] as const;

export const TICKET_STATUSES = [
  { value: "valide", label: "Valide", tone: "success" },
  { value: "utilise", label: "Utilisé (embarqué)", tone: "info" },
  { value: "absent", label: "Absent", tone: "warning" },
  { value: "annule", label: "Annulé", tone: "danger" },
] as const;

/** Résultats possibles d'un contrôle de billet (§12.2). */
export const VALIDATION_RESULTS = [
  { value: "valide", label: "Billet valide : embarquement enregistré", tone: "success" },
  { value: "deja_utilise", label: "Billet déjà utilisé", tone: "danger" },
  { value: "annule", label: "Billet annulé", tone: "danger" },
  { value: "inexistant", label: "Billet inexistant ou QR non reconnu", tone: "danger" },
  { value: "mauvais_depart", label: "Billet d'un autre départ", tone: "danger" },
  { value: "non_confirme", label: "Réservation non confirmée", tone: "warning" },
] as const;
export type ValidationResult = (typeof VALIDATION_RESULTS)[number]["value"];

export const PAYMENT_TX_STATUSES = [
  { value: "en_attente", label: "En attente", tone: "warning" },
  { value: "confirme", label: "Confirmé", tone: "success" },
  { value: "echoue", label: "Échoué", tone: "danger" },
  { value: "annule", label: "Annulé", tone: "muted" },
] as const;

/** Moyens qu'un agent peut déclarer lors d'un rapprochement administratif (§14.1). */
export const RECONCILIATION_METHODS = [
  { value: "wave", label: "Wave" },
  { value: "orange_money", label: "Orange Money" },
  { value: "free_money", label: "Free Money" },
  { value: "virement", label: "Virement bancaire" },
  { value: "especes_agence", label: "Espèces au guichet (agent, jamais le chauffeur)" },
] as const;
export type ReconciliationMethod = (typeof RECONCILIATION_METHODS)[number]["value"];

/** Prestataires dont l'intégration directe est prévue mais pas encore branchée. */
export const PAYMENT_PROVIDERS = [
  { value: "wave", label: "Wave Business" },
  { value: "orange_money", label: "Orange Money" },
] as const;

const time = z.string().regex(/^[0-2]\d:[0-5]\d$/, "Heure au format HH:MM");

export const navetteSettingsSchema = z.object({
  /** Q8 — durée pendant laquelle les places restent bloquées en attendant le paiement. */
  holdMinutes: z.number().int().min(5).max(24 * 60),
  /** Q8 — la réservation en ligne ferme ce nombre de minutes avant le départ. */
  bookingCutoffMinutes: z.number().int().min(0).max(24 * 60),
  /** Nombre maximum de places par réservation. */
  maxSeatsPerBooking: z.number().int().min(1).max(20),
  /** Hypothèse : durée d'un trajet, pour détecter les conflits de véhicule et de chauffeur. */
  tripDurationMinutes: z.number().int().min(30).max(600),
  /** Battement minimum entre deux départs d'un même véhicule ou chauffeur. */
  turnaroundMinutes: z.number().int().min(0).max(600),
  /** §13 — tarif de référence par place et par trajet, repris dans les nouveaux horaires. */
  defaultPrice: z.number().int().min(0).max(1_000_000),
  /** Nombre de jours générés à l'avance par défaut. */
  generationDays: z.number().int().min(1).max(60),
  /** Q12 et Q11 — moyens acceptés lors du rapprochement administratif. */
  reconciliationMethods: z.array(z.enum(RECONCILIATION_METHODS.map((m) => m.value) as [ReconciliationMethod, ...ReconciliationMethod[]])).min(1),
  /** Consignes de paiement affichées au client tant qu'aucun prestataire n'est connecté. */
  paymentInstructions: z.string().max(1200),
  /** Numéro Wave / Orange Money affiché au client (vide = rien d'affiché). */
  paymentNumber: z.string().max(40),
  /** Q9 — le client peut annuler lui-même une réservation non payée jusqu'à ce délai avant le départ. */
  clientCancelUntilMinutes: z.number().int().min(0).max(7 * 24 * 60),
  /** Q9 — règles affichées au client (annulation, remboursement, absence). */
  cancellationPolicy: z.string().max(1500),
  /** Q10 — règles de bagages affichées au client. */
  luggagePolicy: z.string().max(800),
  /** Contact assistance affiché au client. */
  supportPhone: z.string().max(40),
  /** §13.1 — heures de référence proposées à la création des horaires. */
  referenceTimes: z.object({ aller: time, retour: time }),
  /**
   * §6.1 et Q13 — sans fournisseur SMS, l'inscription par téléphone crée un compte « non vérifié ».
   * Hors production : autorisée. En production : fermée tant que ce paramètre est faux.
   */
  allowUnverifiedPhoneSignupInProduction: z.boolean(),
  /**
   * §5.1 — longueur des nouveaux codes PIN (4 par défaut). Un passage à 6 ne s'applique qu'aux codes
   * créés ou changés ensuite : les codes existants restent valables à la connexion.
   */
  pinLength: z.union([z.literal(4), z.literal(6)]),
});
export type NavetteSettings = z.infer<typeof navetteSettingsSchema>;

export const NAVETTE_DEFAULTS: NavetteSettings = {
  holdMinutes: 60,
  bookingCutoffMinutes: 60,
  maxSeatsPerBooking: 4,
  tripDurationMinutes: 150,
  turnaroundMinutes: 30,
  defaultPrice: 3000,
  generationDays: 14,
  reconciliationMethods: ["wave", "orange_money", "virement"],
  paymentInstructions:
    "Payez le montant exact par Wave ou Orange Money au numéro indiqué, en mettant la référence de votre réservation en commentaire. Un agent SEN TRAJET vérifie la réception et confirme votre réservation : votre billet apparaît alors dans « Mes billets ».",
  paymentNumber: "",
  clientCancelUntilMinutes: 120,
  cancellationPolicy:
    "Vous pouvez annuler vous-même une réservation non payée jusqu'à 2 heures avant le départ. Pour une réservation déjà payée, contactez l'assistance : l'annulation et un éventuel remboursement sont traités au cas par cas par un agent. Un passager absent au départ perd sa place.",
  luggagePolicy: "Un bagage à main par passager. Pas de colis transportés dans la navette pour le moment.",
  supportPhone: "",
  referenceTimes: { aller: "04:30", retour: "17:30" },
  allowUnverifiedPhoneSignupInProduction: false,
  pinLength: 4,
};

export function mergeNavetteSettings(raw: unknown): NavetteSettings {
  const base = { ...NAVETTE_DEFAULTS };
  if (!raw || typeof raw !== "object") return base;
  const out: Record<string, unknown> = { ...base };
  const shape = navetteSettingsSchema.shape as Record<string, z.ZodType>;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(k in shape)) continue;
    const parsed = shape[k].safeParse(v);
    if (parsed.success) out[k] = parsed.data;
  }
  return out as NavetteSettings;
}

/** Normalise un numéro sénégalais en « +221XXXXXXXXX » (mobiles 70/71/75/76/77/78, fixes 33). */
export function normalizeSenegalPhone(input: string): string | null {
  let d = input.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 12 && d.startsWith("221")) d = d.slice(3);
  if (!/^(7[015678]|33)\d{7}$/.test(d)) return null;
  return `+221${d}`;
}

export function formatSenegalPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const m = /^\+221(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(e164);
  return m ? `+221 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164;
}

/** Adresse technique d'un compte créé par téléphone, sans e-mail : jamais utilisée pour un envoi. */
export const phoneOnlyEmail = (e164: string) => `tel.${e164.replace(/\D/g, "")}@navette.invalid`;
export const isTechnicalEmail = (email: string) => email.toLowerCase().endsWith(".invalid");

/** Dakar est en UTC+0 toute l'année : une heure locale « HH:MM » d'une date « AAAA-MM-JJ » est l'instant UTC. */
export function dakarInstant(serviceDate: string, hhmm: string): Date {
  return new Date(`${serviceDate}T${hhmm}:00Z`);
}

/** Jour ISO (1 = lundi … 7 = dimanche) d'une date « AAAA-MM-JJ ». */
export function isoWeekday(serviceDate: string): number {
  const d = new Date(`${serviceDate}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export function addDays(serviceDate: string, days: number): string {
  const d = new Date(`${serviceDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const todayDakar = (now = new Date()) => now.toISOString().slice(0, 10);

export function ftime(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return `${String(d.getUTCHours()).padStart(2, "0")}h${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export function fday(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value.length === 10 ? `${value}T12:00:00Z` : value) : value;
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(d);
}

/** Étiquette courte d'un jour de service : « Aujourd'hui », « Demain » ou « jeu. 31 déc. ». */
export function dayChip(serviceDate: string, today: string): string {
  if (serviceDate === today) return "Aujourd'hui";
  if (serviceDate === addDays(today, 1)) return "Demain";
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${serviceDate}T12:00:00Z`));
}

/** Villes de départ et d'arrivée d'un sens. */
export function directionCities(direction: string): { from: string; to: string } {
  return direction === "retour" ? { from: "Dakar", to: "Thiès" } : { from: "Thiès", to: "Dakar" };
}
