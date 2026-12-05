import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import { closedMissionResults } from "../missions";
import { CONTRACT_FOR_OWNERSHIP } from "@/lib/domain";

const ANCHOR_STATUSES = ["signe", "actif"];

const daysOf = (start: Date | null, end: Date | null) => (start ? Math.max(1, Math.round(((end ?? start).getTime() - start.getTime()) / 86_400_000) + 1) : 0);

export type PartnerVehicle = Awaited<ReturnType<typeof partnerFleet>>[number];

/**
 * Tableau de bord d'un partenaire (propriétaire ou loueur) : pour chaque véhicule, contrat de
 * rattachement, missions clôturées (recettes, coûts, résultat) et prix d'équilibre quand une
 * source chiffrée existe — profil de coût saisi par la direction, sinon loyer du contrat.
 */
export async function partnerFleet(by: { ownerId: string } | { supplierId: string }) {
  const db = await getDb();
  const vehicles = await db
    .select()
    .from(schema.vehicles)
    .where("ownerId" in by ? eq(schema.vehicles.ownerId, by.ownerId) : eq(schema.vehicles.supplierId, by.supplierId));
  if (!vehicles.length) return [];
  const ids = vehicles.map((v) => v.id);
  const [contracts, profiles, results] = await Promise.all([
    db.select().from(schema.contracts).where(inArray(schema.contracts.vehicleId, ids)),
    db.select().from(schema.pricingProfiles).where(inArray(schema.pricingProfiles.vehicleId, ids)),
    Promise.all(ids.map(async (vehicleId) => ({ vehicleId, rows: await closedMissionResults({ vehicleId }) }))),
  ]);
  return vehicles.map((v) => {
    const expectedType = CONTRACT_FOR_OWNERSHIP[v.ownership] ?? "acquisition";
    const own = contracts.filter((c) => c.vehicleId === v.id).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const anchor = own.find((c) => c.type === expectedType && ANCHOR_STATUSES.includes(c.status)) ?? null;
    const profile = profiles.find((p) => p.vehicleId === v.id) ?? null;
    const rows = results.find((x) => x.vehicleId === v.id)?.rows ?? [];
    const revenue = rows.reduce((t, x) => t + x.result.revenue, 0);
    const cost = rows.reduce((t, x) => t + x.result.cost, 0);
    const days = rows.reduce((t, x) => t + daysOf(x.mission.startAt, x.mission.endAt), 0);
    const breakEven = profile
      ? { perDay: profile.vehicleCostPerDay + profile.driverCostPerDay, source: "Profil de coût (véhicule + chauffeur par jour)" }
      : anchor?.amount
        ? { perDay: Math.ceil(anchor.amount / 30), source: `Loyer du contrat ${anchor.number} ÷ 30 jours` }
        : null;
    const monthlyRent = anchor?.amount ?? null;
    const dayPrice = profile?.dayPriceDakar ?? null;
    return {
      vehicle: v,
      expectedType,
      anchor,
      contracts: own,
      profile,
      missions: rows.length,
      days,
      revenue,
      cost,
      net: revenue - cost,
      breakEven,
      daysToCoverRent: monthlyRent && dayPrice ? Math.ceil(monthlyRent / dayPrice) : null,
    };
  });
}

/** Mouvements avec un propriétaire, cumulés par nature (avances, reversements, cautions…). */
export async function ownerMoneyByCategory(ownerId: string) {
  const db = await getDb();
  const rows = await db
    .select({ category: schema.payments.category, direction: schema.payments.direction, total: sql<number>`sum(${schema.payments.amount})::int`, n: sql<number>`count(*)::int` })
    .from(schema.payments)
    .where(eq(schema.payments.ownerId, ownerId))
    .groupBy(schema.payments.category, schema.payments.direction);
  return rows.map((r) => ({ ...r, category: r.category ?? "reversement", total: Number(r.total) }));
}
