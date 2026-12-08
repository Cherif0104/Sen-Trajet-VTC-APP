import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "../db";
import { availabilityFor, busyPeriods } from "../availability";
import { PRICE_FORMULAS, comfortRank, reviewSummary, type Availability, type PriceIncludes } from "@/lib/catalog";

const PRICE_TERMS = [...PRICE_FORMULAS.map((f) => f.key), "extraKmPrice", "depositPct"] as const;

/** Tant que les tarifs ne sont pas validés (ou sont masqués), aucun montant ni condition tarifaire ne quitte le serveur. */
function publicPrices<T extends { pricesValidated: boolean; pricesHidden: boolean }>(v: T): T & { showPrices: boolean } {
  const showPrices = v.pricesValidated && !v.pricesHidden;
  if (showPrices) return { ...v, showPrices };
  const out: Record<string, unknown> = { ...v, showPrices };
  for (const k of PRICE_TERMS) if (k in out) out[k] = null;
  if ("priceIncludes" in out) out.priceIncludes = {} as PriceIncludes;
  return out as T & { showPrices: boolean };
}

const { vehicles, categories, features, vehicleFeatures, vehicleImages } = schema;

export type PublicVehicle = Awaited<ReturnType<typeof listPublishedVehicles>>[number];
export type CategoryNode = typeof categories.$inferSelect & { children: (typeof categories.$inferSelect)[] };

export async function listCategories(activeOnly = true) {
  const db = await getDb();
  return db
    .select()
    .from(categories)
    .where(activeOnly ? eq(categories.isActive, true) : undefined)
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

/** Familles et sous-catégories, dans l'ordre du back-office. */
export async function categoryTree(activeOnly = true): Promise<CategoryNode[]> {
  const all = await listCategories(activeOnly);
  const roots = all.filter((c) => !c.parentId || !all.some((p) => p.id === c.parentId));
  return roots.map((r) => ({ ...r, children: all.filter((c) => c.parentId === r.id) }));
}

export async function listFeatures() {
  const db = await getDb();
  return db.select().from(features).orderBy(asc(features.sortOrder), asc(features.name));
}

export type CatalogFilters = {
  /** Slug d'une famille (inclut ses sous-catégories) ou d'une sous-catégorie. */
  category?: string;
  q?: string;
  brand?: string;
  seats?: number;
  yearMin?: number;
  transmission?: string;
  fuel?: string;
  comfort?: string;
  luggage?: number;
  /** Slugs d'équipements exigés (tous). */
  features?: string[];
  budget?: number;
  service?: string;
  availableNow?: boolean;
  featured?: boolean;
  limit?: number;
  /** Ancien filtre conservé pour compatibilité des liens : tous les véhicules sont avec chauffeur. */
  driver?: string;
};

export async function listPublishedVehicles(filters: CatalogFilters = {}) {
  const db = await getDb();
  const where: SQL[] = [eq(vehicles.publicationStatus, "publie")];
  if (filters.category) {
    const [cat] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, filters.category)).limit(1);
    if (!cat) return [];
    const children = await db.select({ id: categories.id }).from(categories).where(eq(categories.parentId, cat.id));
    where.push(inArray(vehicles.categoryId, [cat.id, ...children.map((c) => c.id)]));
  }
  if (filters.q) {
    const q = `%${filters.q}%`;
    where.push(or(ilike(vehicles.brand, q), ilike(vehicles.model, q), ilike(vehicles.version, q), ilike(vehicles.shortDescription, q))!);
  }
  if (filters.brand) where.push(ilike(vehicles.brand, filters.brand));
  if (filters.seats) where.push(gte(vehicles.seats, filters.seats));
  if (filters.yearMin) where.push(gte(vehicles.year, filters.yearMin));
  if (filters.transmission) where.push(eq(vehicles.transmission, filters.transmission));
  if (filters.fuel) where.push(eq(vehicles.fuel, filters.fuel));
  if (filters.luggage) where.push(gte(vehicles.luggageCount, filters.luggage));
  if (filters.service) where.push(sql`${vehicles.serviceTypes} @> ${JSON.stringify([filters.service])}::jsonb`);
  if (filters.featured) where.push(eq(vehicles.featured, true));
  if (filters.budget) {
    where.push(eq(vehicles.pricesValidated, true), eq(vehicles.pricesHidden, false), lte(vehicles.priceDay, filters.budget));
  }

  const parent = sql<string | null>`(select p.name from ${categories} p where p.id = ${categories.parentId})`;
  const parentSlug = sql<string | null>`(select p.slug from ${categories} p where p.id = ${categories.parentId})`;
  const rows = await db
    .select({
      id: vehicles.id,
      slug: vehicles.slug,
      brand: vehicles.brand,
      model: vehicles.model,
      version: vehicles.version,
      year: vehicles.year,
      seats: vehicles.seats,
      luggageCount: vehicles.luggageCount,
      transmission: vehicles.transmission,
      fuel: vehicles.fuel,
      comfortLevel: vehicles.comfortLevel,
      shortDescription: vehicles.shortDescription,
      coverImage: vehicles.coverImage,
      priceDay: vehicles.priceDay,
      priceHour: vehicles.priceHour,
      priceTrip: vehicles.priceTrip,
      pricesValidated: vehicles.pricesValidated,
      pricesHidden: vehicles.pricesHidden,
      withDriver: vehicles.withDriver,
      commercialStatus: vehicles.commercialStatus,
      technicalStatus: vehicles.technicalStatus,
      availableFrom: vehicles.availableFrom,
      categoryId: vehicles.categoryId,
      familyId: categories.parentId,
      categoryName: categories.name,
      categorySlug: categories.slug,
      familyName: parent,
      familySlug: parentSlug,
      ratingAvg: sql<number | null>`(select round(avg(r.vehicle_rating)::numeric, 1)::float from ${schema.vehicleReviews} r where r.vehicle_id = ${vehicles.id} and r.status = 'publie')`,
      ratingCount: sql<number>`(select count(*)::int from ${schema.vehicleReviews} r where r.vehicle_id = ${vehicles.id} and r.status = 'publie')`,
      coverIsIllustration: sql<boolean>`coalesce((select vi.is_illustration from ${vehicleImages} vi where vi.vehicle_id = ${vehicles.id} and vi.url = ${vehicles.coverImage} limit 1), ${vehicles.coverImage} like '/images/%', false)`,
    })
    .from(vehicles)
    .leftJoin(categories, eq(categories.id, vehicles.categoryId))
    .where(and(...where))
    .orderBy(desc(vehicles.featured), asc(categories.sortOrder), asc(vehicles.brand), asc(vehicles.model))
    .limit(filters.limit && !filters.features?.length && !filters.comfort && !filters.availableNow ? filters.limit : 300);

  const ids = rows.map((r) => r.id);
  const [feats, avail] = await Promise.all([
    ids.length
      ? db
          .select({ vehicleId: vehicleFeatures.vehicleId, slug: features.slug })
          .from(vehicleFeatures)
          .innerJoin(features, eq(features.id, vehicleFeatures.featureId))
          .where(inArray(vehicleFeatures.vehicleId, ids))
      : Promise.resolve([]),
    availabilityFor(rows),
  ]);
  let list = rows.map((r) => ({
    ...publicPrices(r),
    featureSlugs: feats.filter((f) => f.vehicleId === r.id).map((f) => f.slug),
    availability: avail.get(r.id) ?? ("sur_reservation" as Availability),
    illustration: !!r.coverIsIllustration,
  }));
  if (filters.features?.length) list = list.filter((v) => filters.features!.every((f) => v.featureSlugs.includes(f)));
  if (filters.comfort) list = list.filter((v) => comfortRank(v.comfortLevel) >= comfortRank(filters.comfort));
  if (filters.availableNow) list = list.filter((v) => v.availability === "disponible" || v.availability === "sur_reservation");
  return filters.limit ? list.slice(0, filters.limit) : list;
}

/** Marques et années présentes dans le catalogue publié, pour les filtres. */
export async function catalogFacets() {
  const db = await getDb();
  const rows = await db
    .select({ brand: vehicles.brand, year: vehicles.year })
    .from(vehicles)
    .where(eq(vehicles.publicationStatus, "publie"));
  return {
    brands: [...new Set(rows.map((r) => r.brand))].sort((a, b) => a.localeCompare(b, "fr")),
    years: [...new Set(rows.map((r) => r.year).filter((y): y is number => !!y))].sort((a, b) => b - a),
  };
}

export async function publishedReviews(vehicleId: string, limit = 50) {
  const db = await getDb();
  return db
    .select({
      id: schema.vehicleReviews.id,
      authorName: schema.vehicleReviews.authorName,
      ratings: schema.vehicleReviews.ratings,
      vehicleRating: schema.vehicleReviews.vehicleRating,
      serviceRating: schema.vehicleReviews.serviceRating,
      driverRating: schema.vehicleReviews.driverRating,
      comment: schema.vehicleReviews.comment,
      verified: schema.vehicleReviews.verified,
      publishedAt: schema.vehicleReviews.publishedAt,
      createdAt: schema.vehicleReviews.createdAt,
    })
    .from(schema.vehicleReviews)
    .where(and(eq(schema.vehicleReviews.vehicleId, vehicleId), eq(schema.vehicleReviews.status, "publie")))
    .orderBy(desc(schema.vehicleReviews.publishedAt))
    .limit(limit);
}

export async function getPublishedVehicle(slug: string) {
  const db = await getDb();
  const parent = sql<string | null>`(select p.name from ${categories} p where p.id = ${categories.parentId})`;
  const parentSlug = sql<string | null>`(select p.slug from ${categories} p where p.id = ${categories.parentId})`;
  const [v] = await db
    .select({ vehicle: vehicles, category: categories, familyName: parent, familySlug: parentSlug })
    .from(vehicles)
    .leftJoin(categories, eq(categories.id, vehicles.categoryId))
    .where(and(eq(vehicles.slug, slug), eq(vehicles.publicationStatus, "publie")))
    .limit(1);
  if (!v) return null;
  const [images, feats, reviews, avail, busy] = await Promise.all([
    db.select().from(vehicleImages).where(eq(vehicleImages.vehicleId, v.vehicle.id)).orderBy(asc(vehicleImages.sortOrder), asc(vehicleImages.createdAt)),
    db
      .select({ id: features.id, slug: features.slug, name: features.name, icon: features.icon, group: features.group })
      .from(vehicleFeatures)
      .innerJoin(features, eq(features.id, vehicleFeatures.featureId))
      .where(eq(vehicleFeatures.vehicleId, v.vehicle.id))
      .orderBy(asc(features.sortOrder)),
    publishedReviews(v.vehicle.id),
    availabilityFor([v.vehicle]),
    busyPeriods(v.vehicle.id),
  ]);
  return {
    ...publicPrices(v.vehicle),
    category: v.category,
    family: v.familySlug ? { name: v.familyName!, slug: v.familySlug } : null,
    images,
    features: feats,
    reviews,
    reviewSummary: reviewSummary(reviews),
    availability: avail.get(v.vehicle.id) ?? ("sur_reservation" as Availability),
    busy,
  };
}

/** Véhicules publiés pour le comparateur, dans l'ordre demandé (4 au plus). */
export async function vehiclesForCompare(slugs: string[]) {
  const wanted = [...new Set(slugs)].slice(0, 4);
  const list = (await Promise.all(wanted.map((s) => getPublishedVehicle(s)))).filter((v): v is NonNullable<typeof v> => !!v);
  return list;
}

export async function listPublishedPartners() {
  const db = await getDb();
  return db
    .select()
    .from(schema.partners)
    .where(and(eq(schema.partners.isPublished, true), eq(schema.partners.authorizationConfirmed, true)))
    .orderBy(asc(schema.partners.sortOrder), asc(schema.partners.name));
}

export async function listPublishedTestimonials(limit = 6) {
  const db = await getDb();
  return db
    .select()
    .from(schema.testimonials)
    .where(eq(schema.testimonials.status, "publie"))
    .orderBy(desc(schema.testimonials.createdAt))
    .limit(limit);
}

/** Nombre de véhicules publiés par catégorie (famille = somme de ses sous-catégories). */
export async function publishedCountByCategory() {
  const db = await getDb();
  const rows = await db
    .select({ categoryId: vehicles.categoryId, n: sql<number>`count(*)::int` })
    .from(vehicles)
    .where(and(eq(vehicles.publicationStatus, "publie")))
    .groupBy(vehicles.categoryId);
  return new Map(rows.filter((r) => r.categoryId).map((r) => [r.categoryId!, r.n]));
}
