import "server-only";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { getDb, schema } from "@/server/db";

/** Véhicules avec leurs paramètres tarifaires et les coûts réels connus (loyer ou forfait du contrat en cours). */
export async function pricingVehicles() {
  const db = await getDb();
  const [vehicles, profiles, contracts] = await Promise.all([
    db
      .select({ id: schema.vehicles.id, brand: schema.vehicles.brand, model: schema.vehicles.model, plate: schema.vehicles.plate, seats: schema.vehicles.seats })
      .from(schema.vehicles)
      .where(ne(schema.vehicles.publicationStatus, "archive"))
      .orderBy(asc(schema.vehicles.brand), asc(schema.vehicles.model)),
    db.select().from(schema.pricingProfiles),
    db
      .select({ vehicleId: schema.contracts.vehicleId, type: schema.contracts.type, amount: schema.contracts.amount, number: schema.contracts.number })
      .from(schema.contracts)
      .where(and(inArray(schema.contracts.type, ["fournisseur", "proprietaire"]), inArray(schema.contracts.status, ["signe", "actif"]))),
  ]);
  return vehicles.map((v) => {
    const c = contracts.find((x) => x.vehicleId === v.id && x.amount);
    return {
      ...v,
      label: `${v.brand} ${v.model}${v.plate ? ` · ${v.plate}` : ""}`,
      profile: profiles.find((p) => p.vehicleId === v.id) ?? null,
      contract: c ? { number: c.number, monthly: c.amount!, kind: c.type === "fournisseur" ? "Loyer" : "Forfait propriétaire" } : null,
    };
  });
}

export async function pricingProfileOf(vehicleId: string) {
  const db = await getDb();
  const [p] = await db.select().from(schema.pricingProfiles).where(eq(schema.pricingProfiles.vehicleId, vehicleId));
  return p ?? null;
}
