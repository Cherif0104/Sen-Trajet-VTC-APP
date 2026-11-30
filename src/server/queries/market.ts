import "server-only";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";

export async function marketRates(activeOnly = false) {
  const db = await getDb();
  return db
    .select()
    .from(schema.marketRates)
    .where(activeOnly ? eq(schema.marketRates.active, true) : undefined)
    .orderBy(desc(schema.marketRates.active), schema.marketRates.label);
}

export type PriceHistory = {
  places: { pickup: string | null; destination: string | null; unitPrice: number; quantity: number; at: string }[];
  quotes: { number: string; status: string; origin: string | null; destination: string | null; service: string; unitPrice: number; professional: boolean; at: string }[];
};

/** Prix réellement pratiqués : places vendues sur les départs (12 derniers mois) et devis express déjà émis. */
export async function priceHistory(): Promise<PriceHistory> {
  const db = await getDb();
  const since = new Date(Date.now() - 365 * 86_400_000);
  const [places, quotes] = await Promise.all([
    db
      .select({ pickup: schema.missions.pickup, destination: schema.missions.destination, unitPrice: schema.missionRevenues.unitPrice, quantity: schema.missionRevenues.quantity, at: schema.missionRevenues.receivedAt })
      .from(schema.missionRevenues)
      .innerJoin(schema.missions, eq(schema.missions.id, schema.missionRevenues.missionId))
      .where(and(eq(schema.missionRevenues.kind, "places"), gte(schema.missionRevenues.receivedAt, since)))
      .orderBy(desc(schema.missionRevenues.receivedAt))
      .limit(2000),
    db
      .select({ number: schema.quotes.number, status: schema.quotes.status, pricing: schema.quotes.pricing, at: schema.quotes.createdAt })
      .from(schema.quotes)
      .where(sql`${schema.quotes.pricing}->>'mode' = 'express'`)
      .orderBy(desc(schema.quotes.createdAt))
      .limit(300),
  ]);
  return {
    places: places.map((p) => ({ ...p, at: p.at.toISOString() })),
    quotes: quotes.map((q) => {
      const p = (q.pricing ?? {}) as { origin?: string | null; destination?: string | null; service?: string; unitPrice?: number; professional?: boolean };
      return { number: q.number, status: q.status, origin: p.origin ?? null, destination: p.destination ?? null, service: p.service ?? "", unitPrice: p.unitPrice ?? 0, professional: !!p.professional, at: q.at.toISOString() };
    }),
  };
}
