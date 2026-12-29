import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  doublePrecision,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { OfficialContent, OfficialRecipient } from "@/lib/official-documents";

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v)),
});

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export type VehicleVideo = { url: string; title?: string | null };
export type LineItem = { label: string; quantity: number; unitPrice: number };
/** Une étape de la négociation d'un devis : proposition du client ou contre-proposition de l'agence (montant TTC). */
export type NegotiationStep = { at: string; side: "client" | "agence"; byName: string | null; amount: number; previousTotal: number; message: string | null };
/** Version précédente d'un devis ou d'une facture modifié après envoi. */
export type DocRevision = { at: string; by: string | null; byName: string | null; reason: string | null; previous: { items: LineItem[]; subtotal: number; discountAmount: number; taxRate: number; total: number; notes: string | null } };

/* ───────── Comptes & accès ───────── */

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    role: text("role").notNull().default("client"),
    accountType: text("account_type").notNull().default("particulier"),
    companyName: text("company_name"),
    companyId: text("company_id"),
    jobTitle: text("job_title"),
    address: text("address"),
    city: text("city"),
    status: text("status").notNull().default("actif"),
    /** Accès créé par l'équipe avec un mot de passe initial : à remplacer à la première connexion. */
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    /** Navette : téléphone normalisé « +221… », identifiant de connexion par PIN. */
    phoneE164: text("phone_e164"),
    /** Vide tant que le numéro n'a pas été prouvé par un code SMS (aucun fournisseur SMS branché à ce jour). */
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    pinHash: text("pin_hash"),
    pinFailedCount: integer("pin_failed_count").notNull().default(0),
    pinLockedUntil: timestamp("pin_locked_until", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email), uniqueIndex("users_phone_e164_idx").on(t.phoneE164).where(sql`${t.phoneE164} is not null`)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const counters = pgTable(
  "counters",
  {
    key: text("key").notNull(),
    year: integer("year").notNull(),
    value: integer("value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.year] })],
);

/* ───────── Fichiers ───────── */

export const files = pgTable(
  "files",
  {
    id: id(),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    isPublic: boolean("is_public").notNull().default(false),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("files_entity_idx").on(t.entityType, t.entityId)],
);

export const documents = pgTable(
  "documents",
  {
    id: id(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    docType: text("doc_type").notNull(),
    label: text("label"),
    expiresAt: date("expires_at"),
    status: text("status").notNull().default("en_attente"),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("documents_entity_idx").on(t.entityType, t.entityId)],
);

/* ───────── Catalogue ───────── */

export const categories = pgTable("categories", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** Famille de rattachement : une catégorie sans parent est une famille (Tourisme, SUV, Minibus…). */
  parentId: uuid("parent_id").references((): AnyPgColumn => categories.id, { onDelete: "set null" }),
  description: text("description"),
  image: text("image"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const features = pgTable("features", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  icon: text("icon"),
  /** confort | technologie | securite | praticite */
  group: text("group").notNull().default("confort"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});

export const owners = pgTable("owners", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  fullName: text("full_name").notNull(),
  email: text("email"),
  phone: text("phone"),
  companyName: text("company_name"),
  address: text("address"),
  city: text("city"),
  status: text("status").notNull().default("prospect"),
  payoutDetails: text("payout_details"),
  /** Taux propres au partenaire ; vides, ceux des paramètres s'appliquent selon la nature du paiement. */
  vatRate: integer("vat_rate"),
  withholdingPct: integer("withholding_pct"),
  photoFileId: uuid("photo_file_id"),
  notes: text("notes"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const vehicles = pgTable(
  "vehicles",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    brand: text("brand").notNull(),
    model: text("model").notNull(),
    version: text("version"),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    ownerId: uuid("owner_id").references(() => owners.id, { onDelete: "set null" }),
    year: integer("year"),
    transmission: text("transmission"),
    fuel: text("fuel"),
    seats: integer("seats"),
    doors: integer("doors"),
    luggage: text("luggage"),
    color: text("color"),
    plate: text("plate"),
    mileage: integer("mileage"),
    shortDescription: text("short_description"),
    description: text("description"),
    usages: text("usages"),
    priceDay: integer("price_day"),
    priceWeek: integer("price_week"),
    priceMonth: integer("price_month"),
    pricesValidated: boolean("prices_validated").notNull().default(false),
    withDriver: text("with_driver").notNull().default("sur_demande"),
    commercialStatus: text("commercial_status").notNull().default("sur_demande"),
    technicalStatus: text("technical_status").notNull().default("operationnel"),
    publicationStatus: text("publication_status").notNull().default("brouillon"),
    featured: boolean("featured").notNull().default(false),
    coverImage: text("cover_image"),
    ownership: text("ownership").notNull().default("propre"),
    supplierId: uuid("supplier_id").references((): AnyPgColumn => suppliers.id, { onDelete: "set null" }),
    vin: text("vin"),
    firstRegistrationDate: date("first_registration_date"),
    inspectionExpiresAt: date("inspection_expires_at"),
    insuranceExpiresAt: date("insurance_expires_at"),
    hasGps: boolean("has_gps").notNull().default(false),
    condition: text("condition"),
    conditionNotes: text("condition_notes"),
    customFeatures: jsonb("custom_features").$type<string[]>().notNull().default([]),
    /* Fiche détaillée : rien n'est affiché tant que ce n'est pas renseigné. */
    circulationYear: integer("circulation_year"),
    bodyType: text("body_type"),
    engine: text("engine"),
    drivetrain: text("drivetrain"),
    interiorColor: text("interior_color"),
    driversCount: integer("drivers_count").notNull().default(1),
    luggageCount: integer("luggage_count"),
    trunkCapacity: text("trunk_capacity"),
    payloadKg: integer("payload_kg"),
    cargoVolumeM3: doublePrecision("cargo_volume_m3"),
    lengthMm: integer("length_mm"),
    widthMm: integer("width_mm"),
    heightMm: integer("height_mm"),
    weightKg: integer("weight_kg"),
    comfortLevel: text("comfort_level"),
    serviceTypes: jsonb("service_types").$type<string[]>().notNull().default([]),
    videos: jsonb("videos").$type<VehicleVideo[]>().notNull().default([]),
    /* Formules de mise à disposition (toujours avec chauffeur). */
    priceHour: integer("price_hour"),
    priceHalfDay: integer("price_half_day"),
    priceTrip: integer("price_trip"),
    pricesHidden: boolean("prices_hidden").notNull().default(false),
    minDuration: text("min_duration"),
    includedKm: integer("included_km"),
    extraKmPrice: integer("extra_km_price"),
    overageTerms: text("overage_terms"),
    bookingTerms: text("booking_terms"),
    depositPct: integer("deposit_pct"),
    extraFees: text("extra_fees"),
    priceIncludes: jsonb("price_includes").$type<Record<string, "inclus" | "exclu">>().notNull().default({}),
    availableFrom: date("available_from"),
    /** Navette : nombre de passagers autorisé par les documents officiels. Vide = aucun départ vendable. */
    authorizedCapacity: integer("authorized_capacity"),
    /** Document justifiant la capacité (carte grise, homologation…). */
    capacitySource: text("capacity_source"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("vehicles_pub_idx").on(t.publicationStatus), check("vehicles_authorized_capacity_chk", sql`${t.authorizedCapacity} is null or ${t.authorizedCapacity} between 1 and 80`)],
);

export const vehicleFeatures = pgTable(
  "vehicle_features",
  {
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    featureId: uuid("feature_id")
      .notNull()
      .references(() => features.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.vehicleId, t.featureId] })],
);

export const vehicleImages = pgTable("vehicle_images", {
  id: id(),
  vehicleId: uuid("vehicle_id")
    .notNull()
    .references(() => vehicles.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  alt: text("alt"),
  caption: text("caption"),
  /** Vue photographiée (avant, arrière, tableau de bord…), voir VEHICLE_VIEWS. */
  view: text("view"),
  /** Visuel de présentation : ne montre pas le véhicule réellement disponible. */
  isIllustration: boolean("is_illustration").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});

/** Périodes où le véhicule ne peut pas être proposé (hors missions, déjà connues par ailleurs). */
export const vehicleUnavailability = pgTable(
  "vehicle_unavailability",
  {
    id: id(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    reason: text("reason").notNull().default("autre"),
    customerId: uuid("customer_id").references((): AnyPgColumn => customers.id, { onDelete: "set null" }),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("vehicle_unavailability_vehicle_idx").on(t.vehicleId, t.startDate)],
);

export type ReviewRatings = Partial<Record<"seats" | "cleanliness" | "condition" | "aircon" | "space" | "ride" | "value", number>>;

/** Avis vérifiés : un seul par mission terminée, déposé par le client de la mission. */
export const vehicleReviews = pgTable(
  "vehicle_reviews",
  {
    id: id(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    missionId: uuid("mission_id").references((): AnyPgColumn => missions.id, { onDelete: "set null" }),
    customerId: uuid("customer_id").references((): AnyPgColumn => customers.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    authorName: text("author_name").notNull(),
    ratings: jsonb("ratings").$type<ReviewRatings>().notNull().default({}),
    vehicleRating: doublePrecision("vehicle_rating").notNull(),
    serviceRating: integer("service_rating"),
    driverRating: integer("driver_rating"),
    comment: text("comment"),
    verified: boolean("verified").notNull().default(true),
    status: text("status").notNull().default("en_attente"),
    reportCount: integer("report_count").notNull().default(0),
    lastReportReason: text("last_report_reason"),
    moderatedBy: uuid("moderated_by").references(() => users.id, { onDelete: "set null" }),
    moderatedAt: timestamp("moderated_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("vehicle_reviews_mission_idx").on(t.missionId), index("vehicle_reviews_vehicle_idx").on(t.vehicleId, t.status)],
);

/** Consultations agrégées par jour : une fiche véhicule ou une catégorie. */
export const catalogViews = pgTable(
  "catalog_views",
  {
    day: date("day").notNull(),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    views: integer("views").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.kind, t.key] })],
);

/** Paramètres de coût d'un véhicule pour le simulateur de devis (saisis par la direction). */
export const pricingProfiles = pgTable("pricing_profiles", {
  id: id(),
  vehicleId: uuid("vehicle_id")
    .notNull()
    .unique()
    .references(() => vehicles.id, { onDelete: "cascade" }),
  vehicleCostPerDay: integer("vehicle_cost_per_day").notNull(),
  driverCostPerDay: integer("driver_cost_per_day").notNull().default(0),
  fuelCostPerKm: doublePrecision("fuel_cost_per_km").notNull(),
  maintenanceCostPerKm: doublePrecision("maintenance_cost_per_km").notNull().default(0),
  includedKmPerDayDakar: integer("included_km_per_day_dakar"),
  includedKmPerDayOutside: integer("included_km_per_day_outside"),
  extraKmPrice: integer("extra_km_price"),
  /** Prix de vente HT d'une journée de location sèche (sans carburant), à Dakar et hors Dakar. */
  dayPriceDakar: integer("day_price_dakar"),
  dayPriceOutside: integer("day_price_outside"),
  minMarginPct: integer("min_margin_pct").notNull().default(20),
  targetMarginPct: integer("target_margin_pct").notNull().default(30),
  notes: text("notes"),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Prix observés sur le marché, saisis par l'équipe avec leur source : base de l'évaluateur de devis. */
export const marketRates = pgTable("market_rates", {
  id: id(),
  label: text("label").notNull(),
  unit: text("unit").notNull(),
  origin: text("origin"),
  destination: text("destination"),
  vehicleType: text("vehicle_type"),
  minPrice: integer("min_price").notNull(),
  maxPrice: integer("max_price").notNull(),
  proDiscountPct: integer("pro_discount_pct").notNull().default(10),
  source: text("source"),
  observedAt: date("observed_at"),
  notes: text("notes"),
  active: boolean("active").notNull().default(true),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ───────── CRM & demandes ───────── */

export const customers = pgTable(
  "customers",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    type: text("type").notNull().default("particulier"),
    fullName: text("full_name").notNull(),
    companyName: text("company_name"),
    email: text("email"),
    phone: text("phone"),
    /** 9 derniers chiffres du téléphone, pour reconnaître une même personne quel que soit le format saisi. */
    phoneKey: text("phone_key").generatedAlwaysAs(
      sql`case when length(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')) >= 9 then right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) end`,
    ),
    city: text("city"),
    address: text("address"),
    source: text("source").notNull().default("site"),
    /** « prospect » tant qu'aucun devis n'est accepté ni aucune facture émise, puis « client ». */
    status: text("status").notNull().default("prospect"),
    photoFileId: uuid("photo_file_id"),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("customers_email_idx").on(t.email), index("customers_phone_idx").on(t.phone), index("customers_phone_key_idx").on(t.phoneKey)],
);

export const requests = pgTable(
  "requests",
  {
    id: id(),
    reference: text("reference").notNull().unique(),
    kind: text("kind").notNull().default("reservation"),
    serviceType: text("service_type").notNull(),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    startDate: date("start_date"),
    startTime: text("start_time"),
    endDate: date("end_date"),
    endTime: text("end_time"),
    pickup: text("pickup"),
    destination: text("destination"),
    passengers: integer("passengers"),
    duration: text("duration"),
    withDriver: boolean("with_driver").notNull().default(true),
    details: text("details"),
    contactName: text("contact_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    accountType: text("account_type").notNull().default("particulier"),
    companyName: text("company_name"),
    companyRole: text("company_role"),
    billingInfo: text("billing_info"),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    status: text("status").notNull().default("nouvelle"),
    assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }),
    internalNotes: text("internal_notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("requests_status_idx").on(t.status),
    index("requests_customer_idx").on(t.customerId),
    index("requests_user_idx").on(t.userId),
  ],
);

export const requestHistory = pgTable(
  "request_history",
  {
    id: id(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    note: text("note"),
    byUserId: uuid("by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("request_history_req_idx").on(t.requestId)],
);

export const quotes = pgTable("quotes", {
  id: id(),
  number: text("number").notNull().unique(),
  requestId: uuid("request_id").references(() => requests.id, { onDelete: "set null" }),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  status: text("status").notNull().default("brouillon"),
  items: jsonb("items").$type<LineItem[]>().notNull().default([]),
  subtotal: integer("subtotal").notNull().default(0),
  taxRate: integer("tax_rate").notNull().default(18),
  taxAmount: integer("tax_amount").notNull().default(0),
  total: integer("total").notNull().default(0),
  validUntil: date("valid_until"),
  notes: text("notes"),
  /** Remise sur le total HT : pourcentage (null si montant fixe) et montant déduit. Le total HT est net de remise. */
  discountPct: doublePrecision("discount_pct"),
  discountAmount: integer("discount_amount").notNull().default(0),
  discountLabel: text("discount_label"),
  revisions: jsonb("revisions").$type<DocRevision[]>().notNull().default([]),
  negotiation: jsonb("negotiation").$type<NegotiationStep[]>().notNull().default([]),
  /** Acompte demandé à la commande, TTC : pourcentage du total (null si montant fixe) et montant. */
  depositPct: doublePrecision("deposit_pct"),
  depositAmount: integer("deposit_amount").notNull().default(0),
  /** Lien envoyé au client (WhatsApp, e-mail) : seul un devis envoyé est servi. */
  shareToken: text("share_token").unique().$defaultFn(() => crypto.randomUUID().replaceAll("-", "")),
  validatedBy: uuid("validated_by").references(() => users.id, { onDelete: "set null" }),
  validatedAt: timestamp("validated_at", { withTimezone: true }),
  /** Paramètres et résultat du simulateur tarifaire, pour comparer plus tard le devis au réel. */
  pricing: jsonb("pricing").$type<Record<string, unknown>>(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ───────── Exploitation ───────── */

export const drivers = pgTable("drivers", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  fullName: text("full_name").notNull(),
  phone: text("phone"),
  email: text("email"),
  employeeId: uuid("employee_id").references((): AnyPgColumn => employees.id, { onDelete: "set null" }),
  licenseNumber: text("license_number"),
  licenseExpiry: date("license_expiry"),
  languages: text("languages"),
  status: text("status").notNull().default("actif"),
  notes: text("notes"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const missions = pgTable(
  "missions",
  {
    id: id(),
    reference: text("reference").notNull().unique(),
    kind: text("kind").notNull().default("location"),
    requestId: uuid("request_id").references(() => requests.id, { onDelete: "set null" }),
    quoteId: uuid("quote_id").references((): AnyPgColumn => quotes.id, { onDelete: "set null" }),
    contractId: uuid("contract_id").references((): AnyPgColumn => contracts.id, { onDelete: "set null" }),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    driverId: uuid("driver_id").references(() => drivers.id, { onDelete: "set null" }),
    startAt: timestamp("start_at", { withTimezone: true }),
    endAt: timestamp("end_at", { withTimezone: true }),
    pickup: text("pickup"),
    destination: text("destination"),
    status: text("status").notNull().default("planifiee"),
    mileageStart: integer("mileage_start"),
    mileageEnd: integer("mileage_end"),
    plannedKm: integer("planned_km"),
    expectedRevenue: integer("expected_revenue"),
    passengers: integer("passengers"),
    notes: text("notes"),
    incidents: text("incidents"),
    closingReport: text("closing_report"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: uuid("closed_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("missions_start_idx").on(t.startAt)],
);

/** Colis commerciaux confiés pendant un départ. Pas d'étiquette : photo + téléphones suffisent. */
export const parcels = pgTable(
  "parcels",
  {
    id: id(),
    reference: text("reference").notNull().unique(),
    missionId: uuid("mission_id")
      .notNull()
      .references(() => missions.id, { onDelete: "restrict" }),
    senderName: text("sender_name"),
    senderPhone: text("sender_phone").notNull(),
    recipientName: text("recipient_name"),
    recipientPhone: text("recipient_phone").notNull(),
    pickupPoint: text("pickup_point"),
    destinationCity: text("destination_city").notNull(),
    destinationDetail: text("destination_detail"),
    destLat: doublePrecision("dest_lat"),
    destLng: doublePrecision("dest_lng"),
    description: text("description"),
    pieces: integer("pieces").notNull().default(1),
    price: integer("price").notNull().default(0),
    paymentStatus: text("payment_status").notNull().default("paye"),
    paymentMethod: text("payment_method").notNull().default("especes"),
    intermediaryName: text("intermediary_name"),
    intermediaryPhone: text("intermediary_phone"),
    intermediaryCommission: integer("intermediary_commission").notNull().default(0),
    photoFileId: uuid("photo_file_id").references(() => files.id, { onDelete: "set null" }),
    proofFileId: uuid("proof_file_id").references(() => files.id, { onDelete: "set null" }),
    status: text("status").notNull().default("enregistre"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    deliveredTo: text("delivered_to"),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("parcels_mission_idx").on(t.missionId), index("parcels_recipient_phone_idx").on(t.recipientPhone), index("parcels_sender_phone_idx").on(t.senderPhone)],
);

export const parcelEvents = pgTable("parcel_events", {
  id: id(),
  parcelId: uuid("parcel_id")
    .notNull()
    .references(() => parcels.id, { onDelete: "cascade" }),
  status: text("status").notNull(),
  note: text("note"),
  byUserId: uuid("by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** Recettes encaissées pendant une mission : places, bagages, colis, prestation. */
export const missionRevenues = pgTable(
  "mission_revenues",
  {
    id: id(),
    missionId: uuid("mission_id")
      .notNull()
      .references(() => missions.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    parcelId: uuid("parcel_id").references((): AnyPgColumn => parcels.id, { onDelete: "set null" }),
    label: text("label"),
    quantity: integer("quantity").notNull().default(1),
    unitPrice: integer("unit_price").notNull(),
    amount: integer("amount").notNull(),
    paymentMethod: text("payment_method").notNull().default("especes"),
    paymentReference: text("payment_reference"),
    collectedBy: text("collected_by"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("mission_revenues_mission_idx").on(t.missionId)],
);

export const maintenance = pgTable("maintenance", {
  id: id(),
  vehicleId: uuid("vehicle_id")
    .notNull()
    .references(() => vehicles.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  status: text("status").notNull().default("planifie"),
  scheduledDate: date("scheduled_date"),
  dueMileage: integer("due_mileage"),
  completedDate: date("completed_date"),
  cost: integer("cost"),
  provider: text("provider"),
  supplierId: uuid("supplier_id").references((): AnyPgColumn => suppliers.id, { onDelete: "set null" }),
  /** Dépense « entretien » créée à la clôture de l'intervention. */
  expenseId: uuid("expense_id").references((): AnyPgColumn => expenses.id, { onDelete: "set null" }),
  /** Blocage du planning pendant l'intervention. */
  unavailabilityId: uuid("unavailability_id").references((): AnyPgColumn => vehicleUnavailability.id, { onDelete: "set null" }),
  notes: text("notes"),
  createdAt: createdAt(),
});

/* ───────── Propriétaires partenaires ───────── */

export const ownerSubmissions = pgTable("owner_submissions", {
  id: id(),
  reference: text("reference").notNull().unique(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => owners.id, { onDelete: "cascade" }),
  brand: text("brand").notNull(),
  model: text("model").notNull(),
  year: integer("year"),
  plate: text("plate"),
  mileage: integer("mileage"),
  fuel: text("fuel"),
  transmission: text("transmission"),
  seats: integer("seats"),
  condition: text("condition"),
  availability: text("availability"),
  ownerConditions: text("owner_conditions"),
  status: text("status").notNull().default("soumis"),
  inspectionDate: date("inspection_date"),
  proposal: text("proposal"),
  adminNotes: text("admin_notes"),
  vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const submissionHistory = pgTable("submission_history", {
  id: id(),
  submissionId: uuid("submission_id")
    .notNull()
    .references(() => ownerSubmissions.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  note: text("note"),
  byUserId: uuid("by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/* ───────── Contrats & finances ───────── */

export const contracts = pgTable("contracts", {
  id: id(),
  number: text("number").notNull().unique(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  ownerId: uuid("owner_id").references(() => owners.id, { onDelete: "set null" }),
  supplierId: uuid("supplier_id").references((): AnyPgColumn => suppliers.id, { onDelete: "set null" }),
  vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
  requestId: uuid("request_id").references(() => requests.id, { onDelete: "set null" }),
  startDate: date("start_date"),
  endDate: date("end_date"),
  amount: integer("amount"),
  deposit: integer("deposit"),
  paymentDay: integer("payment_day"),
  latePenaltyPerDay: integer("late_penalty_per_day"),
  usageZone: text("usage_zone"),
  noticeDays: integer("notice_days"),
  employeeId: uuid("employee_id").references((): AnyPgColumn => employees.id, { onDelete: "set null" }),
  terms: text("terms"),
  status: text("status").notNull().default("brouillon"),
  sharedWithParty: boolean("shared_with_party").notNull().default(false),
  fileId: uuid("file_id").references(() => files.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const invoices = pgTable("invoices", {
  id: id(),
  number: text("number").notNull().unique(),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  requestId: uuid("request_id").references(() => requests.id, { onDelete: "set null" }),
  quoteId: uuid("quote_id").references(() => quotes.id, { onDelete: "set null" }),
  status: text("status").notNull().default("brouillon"),
  items: jsonb("items").$type<LineItem[]>().notNull().default([]),
  subtotal: integer("subtotal").notNull().default(0),
  taxRate: integer("tax_rate").notNull().default(18),
  taxAmount: integer("tax_amount").notNull().default(0),
  total: integer("total").notNull().default(0),
  amountPaid: integer("amount_paid").notNull().default(0),
  issuedAt: date("issued_at"),
  dueAt: date("due_at"),
  notes: text("notes"),
  /** Remise sur le total HT : pourcentage (null si montant fixe) et montant déduit. Le total HT est net de remise. */
  discountPct: doublePrecision("discount_pct"),
  discountAmount: integer("discount_amount").notNull().default(0),
  discountLabel: text("discount_label"),
  revisions: jsonb("revisions").$type<DocRevision[]>().notNull().default([]),
  /** Prestation (mission) facturée : une seule facture active par mission. */
  missionId: uuid("mission_id").references((): AnyPgColumn => missions.id, { onDelete: "set null" }),
  /** Jeton aléatoire du lien de téléchargement envoyé au client. */
  shareToken: text("share_token").unique(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  /** Échéancier de paiement accordé au client : tranches successives, soldées dans l'ordre. */
  schedule: jsonb("schedule").$type<{ dueDate: string; amount: number }[]>().notNull().default([]),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("invoices_active_mission_idx").on(t.missionId).where(sql`${t.status} <> 'annulee' and ${t.missionId} is not null`),
  uniqueIndex("invoices_active_quote_idx").on(t.quoteId).where(sql`${t.status} <> 'annulee' and ${t.quoteId} is not null`),
]);

export const payments = pgTable("payments", {
  id: id(),
  direction: text("direction").notNull().default("encaissement"),
  invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  quoteId: uuid("quote_id").references(() => quotes.id, { onDelete: "set null" }),
  ownerId: uuid("owner_id").references(() => owners.id, { onDelete: "set null" }),
  contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "set null" }),
  /** Montant réellement versé ou reçu. */
  amount: integer("amount").notNull(),
  /** Paiement à un partenaire : montant convenu avant TVA et retenue (vide = égal au montant versé). */
  baseAmount: integer("base_amount"),
  taxAmount: integer("tax_amount").notNull().default(0),
  withholdingAmount: integer("withholding_amount").notNull().default(0),
  method: text("method").notNull(),
  reference: text("reference"),
  paidAt: date("paid_at").notNull(),
  notes: text("notes"),
  /** Nature : acompte, solde, échéance (client) ; avance, reversement, caution (propriétaire). */
  category: text("category"),
  proofFileId: uuid("proof_file_id").references(() => files.id, { onDelete: "set null" }),
  /** Numéro du reçu, attribué à la première édition et définitif ensuite. */
  receiptNumber: text("receipt_number").unique(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/**
 * Demande de paiement adressée au client (acompte, solde, échéance) et déclaration de paiement du
 * client avec son justificatif. Rien n'est encaissé tant que l'équipe n'a pas confirmé la réception.
 */
export const paymentRequests = pgTable(
  "payment_requests",
  {
    id: id(),
    quoteId: uuid("quote_id").references(() => quotes.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    amount: integer("amount").notNull(),
    /** demandee → declaree → confirmee | rejetee ; annulee si une nouvelle demande la remplace. */
    status: text("status").notNull().default("demandee"),
    message: text("message"),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
    declaredAt: timestamp("declared_at", { withTimezone: true }),
    declaredBy: uuid("declared_by").references(() => users.id, { onDelete: "set null" }),
    declaredAmount: integer("declared_amount"),
    method: text("method"),
    transactionRef: text("transaction_ref"),
    paidOn: date("paid_on"),
    proofFileId: uuid("proof_file_id").references(() => files.id, { onDelete: "set null" }),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("payment_requests_quote_idx").on(t.quoteId), index("payment_requests_invoice_idx").on(t.invoiceId), index("payment_requests_status_idx").on(t.status)],
);

export const suppliers = pgTable("suppliers", {
  id: id(),
  name: text("name").notNull(),
  category: text("category").notNull().default("autre"),
  contactName: text("contact_name"),
  phone: text("phone"),
  email: text("email"),
  city: text("city"),
  address: text("address"),
  ninea: text("ninea"),
  rccm: text("rccm"),
  paymentTerms: text("payment_terms"),
  /** TVA facturée par ce loueur sur ses échéances ; vide = taux des paramètres (0 % par défaut). */
  vatRate: integer("vat_rate"),
  /** Retenue à la source sur ses loyers ; vide = taux des paramètres (0 % par défaut). */
  withholdingPct: integer("withholding_pct"),
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const payables = pgTable(
  "payables",
  {
    id: id(),
    /** Échéance due à un fournisseur loueur, ou à un propriétaire partenaire (forfait du contrat). */
    supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id").references(() => owners.id, { onDelete: "cascade" }),
    contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("loyer"),
    label: text("label").notNull(),
    dueDate: date("due_date").notNull(),
    amount: integer("amount").notNull(),
    status: text("status").notNull().default("a_payer"),
    paidAt: date("paid_at"),
    method: text("method"),
    expenseId: uuid("expense_id").references((): AnyPgColumn => expenses.id, { onDelete: "set null" }),
    /** Versement au propriétaire enregistré au règlement d'une échéance de contrat propriétaire. */
    paymentId: uuid("payment_id").references((): AnyPgColumn => payments.id, { onDelete: "set null" }),
    /** Retenue à la source déduite du versement au loueur, à reverser à l'administration fiscale. */
    withholdingAmount: integer("withholding_amount").notNull().default(0),
    /** Motif d'un règlement sans pièce, d'une annulation ou d'un rétablissement. */
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("payables_due_idx").on(t.status, t.dueDate)],
);

export const expenses = pgTable("expenses", {
  id: id(),
  category: text("category").notNull(),
  vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
  label: text("label").notNull(),
  amountHt: integer("amount_ht").notNull(),
  taxAmount: integer("tax_amount").notNull().default(0),
  amountTtc: integer("amount_ttc").notNull(),
  spentAt: date("spent_at").notNull(),
  supplier: text("supplier"),
  supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  employeeId: uuid("employee_id").references((): AnyPgColumn => employees.id, { onDelete: "set null" }),
  missionId: uuid("mission_id").references((): AnyPgColumn => missions.id, { onDelete: "set null" }),
  parcelId: uuid("parcel_id").references((): AnyPgColumn => parcels.id, { onDelete: "set null" }),
  paidBy: text("paid_by"),
  paymentMethod: text("payment_method"),
  paymentReference: text("payment_reference"),
  proofUrl: text("proof_url"),
  status: text("status").notNull().default("a_valider"),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const contractEvents = pgTable(
  "contract_events",
  {
    id: id(),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("note"),
    eventDate: date("event_date").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    fileId: uuid("file_id").references(() => files.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("contract_events_idx").on(t.contractId)],
);

/* ───────── Ressources humaines ───────── */

export const departments = pgTable("departments", {
  id: id(),
  name: text("name").notNull(),
  code: text("code"),
  description: text("description"),
  headEmployeeId: uuid("head_employee_id").references((): AnyPgColumn => employees.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const employees = pgTable(
  "employees",
  {
    id: id(),
    matricule: text("matricule").notNull(),
    fullName: text("full_name").notNull(),
    photoFileId: uuid("photo_file_id"),
    position: text("position").notNull().default("autre"),
    jobTitle: text("job_title"),
    departmentId: uuid("department_id").references(() => departments.id, { onDelete: "set null" }),
    managerId: uuid("manager_id").references((): AnyPgColumn => employees.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    employmentType: text("employment_type").notNull().default("cdi"),
    hireDate: date("hire_date"),
    trialEndDate: date("trial_end_date"),
    endDate: date("end_date"),
    status: text("status").notNull().default("actif"),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    city: text("city"),
    birthDate: date("birth_date"),
    birthPlace: text("birth_place"),
    nationalId: text("national_id"),
    emergencyContact: text("emergency_contact"),
    baseSalary: integer("base_salary"),
    allowances: integer("allowances"),
    salaryPaymentMethod: text("salary_payment_method"),
    salaryAccount: text("salary_account"),
    notes: text("notes"),
    validationStatus: text("validation_status").notNull().default("valide"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("employees_matricule_idx").on(t.matricule), index("employees_manager_idx").on(t.managerId), index("employees_user_idx").on(t.userId)],
);

export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: id(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    type: text("type").notNull().default("conge_annuel"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    days: integer("days").notNull(),
    reason: text("reason"),
    status: text("status").notNull().default("en_attente"),
    fileId: uuid("file_id").references(() => files.id, { onDelete: "set null" }),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("leave_employee_idx").on(t.employeeId)],
);

export const salaryAdvances = pgTable("salary_advances", {
  id: id(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => employees.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  reason: text("reason"),
  status: text("status").notNull().default("en_attente"),
  paidAt: date("paid_at"),
  method: text("method"),
  reference: text("reference"),
  expenseId: uuid("expense_id"),
  payslipId: uuid("payslip_id"),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const payslips = pgTable(
  "payslips",
  {
    id: id(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    period: text("period").notNull(),
    baseSalary: integer("base_salary").notNull().default(0),
    allowances: integer("allowances").notNull().default(0),
    bonuses: integer("bonuses").notNull().default(0),
    deductions: integer("deductions").notNull().default(0),
    advances: integer("advances").notNull().default(0),
    netPay: integer("net_pay").notNull().default(0),
    status: text("status").notNull().default("brouillon"),
    paidAt: date("paid_at"),
    method: text("method"),
    reference: text("reference"),
    expenseId: uuid("expense_id"),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("payslips_emp_period_idx").on(t.employeeId, t.period)],
);

/** Circuit de validation hiérarchique (N+1) commun à toutes les demandes. */
export const approvals = pgTable(
  "approvals",
  {
    id: id(),
    kind: text("kind").notNull(),
    entityId: uuid("entity_id").notNull(),
    title: text("title").notNull(),
    amount: integer("amount"),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
    approverUserId: uuid("approver_user_id").references(() => users.id, { onDelete: "set null" }),
    approverLabel: text("approver_label"),
    status: text("status").notNull().default("en_attente"),
    comment: text("comment"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("approvals_approver_idx").on(t.approverUserId, t.status), index("approvals_entity_idx").on(t.kind, t.entityId)],
);

/* ───────── Contenus & communication ───────── */

export const partners = pgTable("partners", {
  id: id(),
  name: text("name").notNull(),
  sector: text("sector"),
  website: text("website"),
  logoUrl: text("logo_url"),
  authorizationConfirmed: boolean("authorization_confirmed").notNull().default(false),
  isPublished: boolean("is_published").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});

export const posts = pgTable(
  "posts",
  {
    id: id(),
    slug: text("slug").notNull(),
    kind: text("kind").notNull().default("actualite"),
    title: text("title").notNull(),
    excerpt: text("excerpt").notNull(),
    body: text("body").notNull().default(""),
    coverUrl: text("cover_url"),
    sponsor: text("sponsor"),
    ctaLabel: text("cta_label"),
    ctaHref: text("cta_href"),
    isPublished: boolean("is_published").notNull().default(false),
    isFeatured: boolean("is_featured").notNull().default(false),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    expiresAt: date("expires_at"),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("posts_slug_idx").on(t.slug)],
);

export const destinations = pgTable(
  "destinations",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    region: text("region"),
    kind: text("kind").notNull().default("ville"),
    headline: text("headline").notNull(),
    intro: text("intro").notNull(),
    body: text("body").notNull().default(""),
    useCases: jsonb("use_cases").$type<string[]>().notNull().default([]),
    nearby: jsonb("nearby").$type<string[]>().notNull().default([]),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    isPublished: boolean("is_published").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("destinations_slug_idx").on(t.slug)],
);

export const testimonials = pgTable("testimonials", {
  id: id(),
  authorName: text("author_name").notNull(),
  authorRole: text("author_role"),
  company: text("company"),
  content: text("content").notNull(),
  rating: integer("rating"),
  status: text("status").notNull().default("en_attente"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const messages = pgTable("messages", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull().default("nouveau"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    audience: text("audience"),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId), index("notifications_aud_idx").on(t.audience)],
);

export const emailOutbox = pgTable("email_outbox", {
  id: id(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  html: text("html").notNull(),
  status: text("status").notNull().default("en_attente"),
  error: text("error"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    details: jsonb("details"),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt)],
);

/* ───────── Comptabilité ───────── */

/** Soldes d'ouverture (à-nouveaux) saisis au démarrage : caisse, banque, capital… */
export const accountingOpenings = pgTable("accounting_openings", {
  id: id(),
  accountCode: text("account_code").notNull(),
  label: text("label").notNull(),
  debit: integer("debit").notNull().default(0),
  credit: integer("credit").notNull().default(0),
  entryDate: date("entry_date").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** Mois clôturés : les écritures sont figées dans l'instantané et les opérations datées du mois sont verrouillées. */
export const accountingClosures = pgTable("accounting_closures", {
  id: id(),
  period: text("period").notNull().unique(),
  snapshot: jsonb("snapshot").notNull(),
  closedBy: uuid("closed_by").references(() => users.id, { onDelete: "set null" }),
  closedAt: createdAt(),
});


/** Documents officiels : propositions de partenariat ou de contrat, demandes d'agrément ou de cotation, courriers. */
export const officialDocuments = pgTable(
  "official_documents",
  {
    id: id(),
    /** Numéro provisoire tant que le document est en brouillon ; numéro officiel attribué à l'émission. */
    number: text("number").notNull().unique(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("brouillon"),
    supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
    ownerId: uuid("owner_id").references(() => owners.id, { onDelete: "set null" }),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "set null" }),
    vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    recipient: jsonb("recipient").$type<OfficialRecipient>().notNull(),
    content: jsonb("content").$type<OfficialContent>().notNull(),
    documentDate: date("document_date").notNull(),
    place: text("place"),
    notes: text("notes"),
    shareToken: text("share_token").unique(),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("official_documents_kind_idx").on(t.kind, t.status)],
);

/** Pièces du dossier entreprise (registre de commerce, NINEA, statuts, attestations…) partageables par lien. */
export const companyFiles = pgTable("company_files", {
  id: id(),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  category: text("category").notNull().default("autre"),
  /** Visible par les destinataires des liens de partage. */
  isShared: boolean("is_shared").notNull().default(true),
  uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** Lien d'accès au dossier entreprise, nominatif, à durée limitée et révocable. */
export const companyShareLinks = pgTable(
  "company_share_links",
  {
    id: id(),
    token: text("token").notNull().unique(),
    recipient: text("recipient").notNull(),
    includeBank: boolean("include_bank").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    viewCount: integer("view_count").notNull().default(0),
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("company_share_links_created_idx").on(t.createdAt)],
);

/* ───────── SEN TRAJET NAVETTE ───────── */

/** Ligne régulière (ex. Navette Thiès ↔ Dakar). Le sens est porté par les arrêts et les départs. */
export const navLines = pgTable("nav_lines", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  /** Libellés des deux sens, affichés au client. */
  outboundLabel: text("outbound_label").notNull(),
  returnLabel: text("return_label").notNull(),
  status: text("status").notNull().default("active"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const navStops = pgTable("nav_stops", {
  id: id(),
  name: text("name").notNull(),
  zone: text("zone"),
  instructions: text("instructions"),
  /** « regulier » ou « appoint » (arrêt d'appoint, seulement s'il est configuré). */
  kind: text("kind").notNull().default("regulier"),
  status: text("status").notNull().default("actif"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Arrêts d'une ligne, ordonnés par sens (les itinéraires aller et retour diffèrent). */
export const navLineStops = pgTable(
  "nav_line_stops",
  {
    id: id(),
    lineId: uuid("line_id")
      .notNull()
      .references(() => navLines.id, { onDelete: "cascade" }),
    direction: text("direction").notNull(),
    stopId: uuid("stop_id")
      .notNull()
      .references(() => navStops.id, { onDelete: "restrict" }),
    position: integer("position").notNull(),
    /** Minutes après l'heure de départ ; vide tant que l'heure de passage n'est pas validée. */
    offsetMinutes: integer("offset_minutes"),
    pickup: boolean("pickup").notNull().default(true),
    dropoff: boolean("dropoff").notNull().default(true),
  },
  (t) => [
    uniqueIndex("nav_line_stops_pos_idx").on(t.lineId, t.direction, t.position),
    uniqueIndex("nav_line_stops_stop_idx").on(t.lineId, t.direction, t.stopId),
    check("nav_line_stops_direction_chk", sql`${t.direction} in ('aller', 'retour')`),
  ],
);

/** Horaire récurrent : sert à générer les départs sans ressaisie. */
export const navSchedules = pgTable(
  "nav_schedules",
  {
    id: id(),
    lineId: uuid("line_id")
      .notNull()
      .references(() => navLines.id, { onDelete: "cascade" }),
    direction: text("direction").notNull(),
    /** Heure de départ à Dakar (UTC+0), « HH:MM ». */
    departureTime: text("departure_time").notNull(),
    /** Jours de service ISO (1 = lundi … 7 = dimanche), ex. « 123456 ». */
    weekdays: text("weekdays").notNull().default("1234567"),
    price: integer("price").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("nav_schedules_time_idx").on(t.lineId, t.direction, t.departureTime),
    check("nav_schedules_price_chk", sql`${t.price} >= 0`),
    check("nav_schedules_time_chk", sql`${t.departureTime} ~ '^[0-2][0-9]:[0-5][0-9]$'`),
  ],
);

/** Instance de voyage : un départ daté, avec sa capacité et son prix figés. */
export const navDepartures = pgTable(
  "nav_departures",
  {
    id: id(),
    reference: text("reference").notNull().unique(),
    lineId: uuid("line_id")
      .notNull()
      .references(() => navLines.id, { onDelete: "restrict" }),
    direction: text("direction").notNull(),
    scheduleId: uuid("schedule_id").references(() => navSchedules.id, { onDelete: "set null" }),
    serviceDate: date("service_date").notNull(),
    departureAt: timestamp("departure_at", { withTimezone: true }).notNull(),
    vehicleId: uuid("vehicle_id").references(() => vehicles.id, { onDelete: "restrict" }),
    driverId: uuid("driver_id").references(() => drivers.id, { onDelete: "set null" }),
    /** Places vendables, figées à l'ouverture (≤ capacité autorisée du véhicule). */
    capacity: integer("capacity").notNull().default(0),
    price: integer("price").notNull(),
    /** brouillon, planifie, ouvert, complet, embarquement, en_cours, termine, annule. */
    status: text("status").notNull().default("planifie"),
    notes: text("notes"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: uuid("closed_by").references(() => users.id, { onDelete: "set null" }),
    closingNotes: text("closing_notes"),
    actualDepartureAt: timestamp("actual_departure_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("nav_departures_slot_idx").on(t.lineId, t.direction, t.departureAt),
    index("nav_departures_date_idx").on(t.serviceDate),
    index("nav_departures_vehicle_idx").on(t.vehicleId),
    index("nav_departures_driver_idx").on(t.driverId),
    check("nav_departures_capacity_chk", sql`${t.capacity} >= 0`),
    check("nav_departures_direction_chk", sql`${t.direction} in ('aller', 'retour')`),
  ],
);

export const navBookings = pgTable(
  "nav_bookings",
  {
    id: id(),
    reference: text("reference").notNull().unique(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    departureId: uuid("departure_id")
      .notNull()
      .references(() => navDepartures.id, { onDelete: "restrict" }),
    boardStopId: uuid("board_stop_id")
      .notNull()
      .references(() => navStops.id, { onDelete: "restrict" }),
    alightStopId: uuid("alight_stop_id")
      .notNull()
      .references(() => navStops.id, { onDelete: "restrict" }),
    seats: integer("seats").notNull(),
    unitPrice: integer("unit_price").notNull(),
    total: integer("total").notNull(),
    passengerName: text("passenger_name").notNull(),
    passengerPhone: text("passenger_phone"),
    /** en_attente_paiement, confirmee, annulee, expiree, effectuee. */
    status: text("status").notNull().default("en_attente_paiement"),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    /** Clé envoyée par le formulaire : un double clic ne crée pas deux réservations. */
    idempotencyKey: text("idempotency_key").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("nav_bookings_idem_idx").on(t.createdBy, t.idempotencyKey),
    index("nav_bookings_departure_idx").on(t.departureId),
    index("nav_bookings_user_idx").on(t.userId),
    index("nav_bookings_status_idx").on(t.status),
    check("nav_bookings_seats_chk", sql`${t.seats} between 1 and 20`),
  ],
);

/** Places attribuées. L'index unique partiel interdit d'attribuer deux fois un même siège actif. */
export const navBookingSeats = pgTable(
  "nav_booking_seats",
  {
    id: id(),
    departureId: uuid("departure_id")
      .notNull()
      .references(() => navDepartures.id, { onDelete: "restrict" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => navBookings.id, { onDelete: "cascade" }),
    seatNumber: integer("seat_number").notNull(),
    /** verrouille (paiement en attente), confirme, libere. */
    status: text("status").notNull().default("verrouille"),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("nav_booking_seats_active_idx").on(t.departureId, t.seatNumber).where(sql`${t.status} in ('verrouille', 'confirme')`),
    index("nav_booking_seats_booking_idx").on(t.bookingId),
    check("nav_booking_seats_number_chk", sql`${t.seatNumber} >= 1`),
  ],
);

export const navBookingHistory = pgTable(
  "nav_booking_history",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => navBookings.id, { onDelete: "cascade" }),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    note: text("note"),
    byUserId: uuid("by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("nav_booking_history_booking_idx").on(t.bookingId)],
);

/** Billet : un par place confirmée. Le QR porte un jeton signé (HMAC), jamais stocké en clair. */
export const navTickets = pgTable(
  "nav_tickets",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => navBookings.id, { onDelete: "restrict" }),
    departureId: uuid("departure_id")
      .notNull()
      .references(() => navDepartures.id, { onDelete: "restrict" }),
    seatNumber: integer("seat_number").notNull(),
    /** Code court à saisir par le chauffeur si le scan est impossible. */
    code: text("code").notNull().unique(),
    /** valide, utilise, absent, annule. */
    status: text("status").notNull().default("valide"),
    usedAt: timestamp("used_at", { withTimezone: true }),
    usedBy: uuid("used_by").references(() => users.id, { onDelete: "set null" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("nav_tickets_seat_idx").on(t.departureId, t.seatNumber).where(sql`${t.status} in ('valide', 'utilise')`),
    index("nav_tickets_booking_idx").on(t.bookingId),
  ],
);

/** Chaque tentative de contrôle d'un billet, quel qu'en soit le résultat. */
export const navTicketValidations = pgTable(
  "nav_ticket_validations",
  {
    id: id(),
    ticketId: uuid("ticket_id").references(() => navTickets.id, { onDelete: "set null" }),
    departureId: uuid("departure_id")
      .notNull()
      .references(() => navDepartures.id, { onDelete: "cascade" }),
    byUserId: uuid("by_user_id").references(() => users.id, { onDelete: "set null" }),
    /** qr ou code. */
    method: text("method").notNull(),
    /** valide, deja_utilise, annule, inexistant, mauvais_depart, non_confirme. */
    result: text("result").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("nav_ticket_validations_departure_idx").on(t.departureId)],
);

/**
 * Transaction de paiement d'une réservation. Au lancement, seule la confirmation par
 * rapprochement administratif (§14.1) est possible : qui, quand, quel moyen, quelle référence.
 */
export const navPaymentTransactions = pgTable(
  "nav_payment_transactions",
  {
    id: id(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => navBookings.id, { onDelete: "restrict" }),
    /** rapprochement, wave, orange_money… */
    provider: text("provider").notNull(),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull().default("XOF"),
    /** en_attente, confirme, echoue, annule. */
    status: text("status").notNull().default("en_attente"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    /** Moyen déclaré lors du rapprochement (wave, orange_money, virement…). */
    method: text("method"),
    /** Référence de la transaction chez le prestataire ou du virement. */
    externalReference: text("external_reference"),
    confirmedVia: text("confirmed_via"),
    confirmedBy: uuid("confirmed_by").references(() => users.id, { onDelete: "set null" }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    note: text("note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("nav_payment_tx_booking_idx").on(t.bookingId),
    uniqueIndex("nav_payment_tx_external_idx").on(t.method, t.externalReference).where(sql`${t.externalReference} is not null and ${t.status} = 'confirme'`),
    check("nav_payment_tx_amount_chk", sql`${t.amount} >= 0`),
  ],
);

/** Notifications reçues des prestataires : un événement rejoué n'est traité qu'une fois. */
export const navPaymentWebhooks = pgTable(
  "nav_payment_webhooks",
  {
    id: id(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    signatureValid: boolean("signature_valid").notNull(),
    /** Corps brut du prestataire, conservé tel quel comme preuve. */
    payload: jsonb("payload"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("nav_payment_webhooks_event_idx").on(t.provider, t.eventId)],
);
