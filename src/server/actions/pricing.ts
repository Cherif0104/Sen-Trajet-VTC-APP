"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, or } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { audit, computeTotals, nextReference } from "@/server/core";
import { getSettings } from "@/server/settings";
import { UserError, adminAction, bool, int, oneOf, req, str } from "@/server/admin/util";
import { ACCOUNT_TYPES } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { simulate } from "@/lib/pricing";

const num = (fd: FormData, key: string) => {
  const v = str(fd, key);
  if (v === null) return null;
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

export const savePricingProfile = adminAction("finance.manage", async (user, fd) => {
  const vehicleId = req(fd, "vehicleId", "Le véhicule");
  const vehicleCostPerDay = int(fd, "vehicleCostPerDay");
  const fuelCostPerKm = num(fd, "fuelCostPerKm");
  if (!vehicleCostPerDay || vehicleCostPerDay <= 0) throw new UserError("Indiquez le coût journalier du véhicule (loyer, forfait propriétaire ou amortissement).", { cause: "vehicleCostPerDay" });
  if (fuelCostPerKm === null || Number.isNaN(fuelCostPerKm) || fuelCostPerKm <= 0) throw new UserError("Indiquez le coût du carburant par km pour ce véhicule.", { cause: "fuelCostPerKm" });
  const maintenance = num(fd, "maintenanceCostPerKm") ?? 0;
  if (Number.isNaN(maintenance) || maintenance < 0) throw new UserError("Coût d'entretien par km invalide.", { cause: "maintenanceCostPerKm" });
  const minMarginPct = int(fd, "minMarginPct") ?? 20;
  const targetMarginPct = int(fd, "targetMarginPct") ?? 30;
  if (minMarginPct < 0 || minMarginPct >= 90 || targetMarginPct < minMarginPct || targetMarginPct >= 90) throw new UserError("Marges invalides : la marge cible doit être supérieure ou égale à la marge minimale, et inférieure à 90 %.", { cause: "targetMarginPct" });
  const values = {
    vehicleId,
    vehicleCostPerDay,
    driverCostPerDay: int(fd, "driverCostPerDay") ?? 0,
    fuelCostPerKm,
    maintenanceCostPerKm: maintenance,
    includedKmPerDayDakar: int(fd, "includedKmPerDayDakar"),
    includedKmPerDayOutside: int(fd, "includedKmPerDayOutside"),
    extraKmPrice: int(fd, "extraKmPrice"),
    minMarginPct,
    targetMarginPct,
    notes: str(fd, "notes"),
    updatedBy: user.id,
    updatedAt: new Date(),
  };
  const db = await getDb();
  await db.insert(schema.pricingProfiles).values(values).onConflictDoUpdate({ target: schema.pricingProfiles.vehicleId, set: values });
  await audit(user.id, "pricing.profile", "vehicle", vehicleId, values);
  revalidatePath("/admin/devis/tarifs");
  revalidatePath("/admin/devis/simulateur");
  return { ok: true, message: "Paramètres tarifaires enregistrés." };
});

/** Retrouve un contact existant (e-mail ou téléphone) ou l'enregistre comme prospect. */
async function prospectFrom(fd: FormData): Promise<string> {
  const existing = str(fd, "customerId");
  if (existing) return existing;
  const fullName = str(fd, "fullName");
  const phone = str(fd, "phone");
  const email = str(fd, "email")?.toLowerCase() ?? null;
  if (!fullName) throw new UserError("Indiquez le nom du client ou choisissez un client existant.", { cause: "fullName" });
  if (!phone && !email) throw new UserError("Indiquez au moins un téléphone ou un e-mail pour recontacter le prospect.", { cause: "phone" });
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new UserError("E-mail invalide.", { cause: "email" });
  const db = await getDb();
  const conds = [email ? eq(schema.customers.email, email) : undefined, phone ? eq(schema.customers.phone, phone) : undefined].filter((c) => c !== undefined);
  const [found] = await db.select({ id: schema.customers.id }).from(schema.customers).where(or(...conds)).limit(1);
  if (found) return found.id;
  const [c] = await db
    .insert(schema.customers)
    .values({ fullName, phone, email, type: oneOf(fd, "type", ACCOUNT_TYPES, "particulier"), companyName: str(fd, "companyName"), city: str(fd, "city"), source: "simulateur", status: "prospect" })
    .returning({ id: schema.customers.id });
  return c.id;
}

export const quoteFromSimulation = adminAction("quotes.manage", async (user, fd) => {
  const vehicleId = req(fd, "vehicleId", "Le véhicule");
  const db = await getDb();
  const [row] = await db
    .select({ p: schema.pricingProfiles, brand: schema.vehicles.brand, model: schema.vehicles.model })
    .from(schema.pricingProfiles)
    .innerJoin(schema.vehicles, eq(schema.vehicles.id, schema.pricingProfiles.vehicleId))
    .where(eq(schema.pricingProfiles.vehicleId, vehicleId));
  if (!row) throw new UserError("Ce véhicule n'a pas encore de paramètres tarifaires.");
  const days = int(fd, "days") ?? 0;
  const km = int(fd, "km") ?? 0;
  if (days < 1 || days > 366) throw new UserError("Nombre de jours invalide.", { cause: "days" });
  if (km < 0) throw new UserError("Kilométrage invalide.", { cause: "km" });
  const zone = str(fd, "zone") === "dakar" ? "dakar" : "hors_dakar";
  const withDriver = bool(fd, "withDriver");
  const marginPct = int(fd, "marginPct") ?? row.p.targetMarginPct;
  if (marginPct < 0 || marginPct >= 90) throw new UserError("Marge invalide.", { cause: "marginPct" });
  const labels = fd.getAll("extra_label").map(String);
  const amounts = fd.getAll("extra_amount").map((v) => Number(String(v).replace(/\D/g, "")) || 0);
  const extras = labels.map((label, i) => ({ label: label.trim(), amount: amounts[i] ?? 0 })).filter((e) => e.label && e.amount > 0);
  const input = { days, km, zone, withDriver, extras, marginPct, roundTo: int(fd, "roundTo") ?? 0 } as const;
  const sim = simulate(row.p, input);
  if (marginPct < row.p.minMarginPct && !bool(fd, "allowBelowMin"))
    throw new UserError(`Marge de ${marginPct} % inférieure au minimum fixé (${row.p.minMarginPct} %). Cochez « J'accepte une marge réduite » pour continuer.`, { cause: "marginPct" });
  const customerId = await prospectFrom(fd);
  const settings = await getSettings();
  const vehicle = `${row.brand} ${row.model}`;
  const zoneLabel = zone === "dakar" ? "Dakar" : "hors Dakar";
  const items = [
    { label: `${withDriver ? "Location avec chauffeur" : "Location"} ${vehicle} — ${zoneLabel}, carburant inclus, ${sim.includedKm} km inclus (prix par jour)`, quantity: sim.days, unitPrice: sim.dayPrice },
    ...(sim.extraKm ? [{ label: `Kilomètres au-delà des ${sim.includedKm} km inclus (estimation)`, quantity: sim.extraKm, unitPrice: sim.extraKmUnit }] : []),
    ...extras.map((e) => ({ label: e.label, quantity: 1, unitPrice: Math.round(e.amount) })),
  ];
  const taxRate = int(fd, "taxRate") ?? settings.finance.taxRate;
  const totals = computeTotals(items, taxRate);
  const kmNote = row.p.includedKmPerDayDakar || row.p.includedKmPerDayOutside ? `Kilomètres inclus : ${sim.includedKm} km. Kilomètre supplémentaire facturé ${fcfa(sim.extraKmUnit)} HT, sur relevé du compteur.` : null;
  const validUntil = new Date(Date.now() + settings.finance.quoteValidityDays * 86_400_000).toISOString().slice(0, 10);
  const id = await db.transaction(async (tx) => {
    const number = await nextReference(tx, "quote");
    const [q] = await tx
      .insert(schema.quotes)
      .values({
        number,
        customerId,
        items,
        taxRate,
        ...totals,
        validUntil,
        notes: [kmNote, settings.finance.paymentTerms].filter(Boolean).join("\n"),
        pricing: { vehicleId, vehicle, ...input, profile: row.p, result: sim, simulatedAt: new Date().toISOString() },
        createdBy: user.id,
      })
      .returning({ id: schema.quotes.id });
    return q.id;
  });
  await audit(user.id, "quote.simulate", "quote", id, { vehicleId, days, km, marginPct, subtotal: sim.subtotal });
  revalidatePath("/admin/devis");
  revalidatePath("/admin/clients");
  redirect(`/admin/devis/${id}`);
});
