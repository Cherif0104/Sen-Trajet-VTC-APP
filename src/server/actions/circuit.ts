"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { prospectFrom } from "@/server/prospects";
import { getDb, schema } from "@/server/db";
import { audit, computeTotals, nextReference } from "@/server/core";
import { getSettings } from "@/server/settings";
import { UserError, adminAction, buttonAction, int, oneOf, str } from "@/server/admin/util";
import { CIRCUIT_FORMULAS, allInclusive, dryRental, perPerson, zoneOf, type CircuitInput, type Extra, type VehicleOption } from "@/lib/circuit";
import { fcfa } from "@/lib/format";

export type CircuitDraft = {
  routes: { name: string; stops: string[]; legsKm: (number | null)[] }[];
  localKm: number;
  startDate: string;
  endDate: string;
  days: number;
  nights: number;
  people: number;
  fuelPricePerLiter: number;
  tolls: number;
  driverNight: number;
  extras: Extra[];
  marginPct: number;
  roundTo: number;
  options: (Partial<VehicleOption> & { key: string; vehicleId?: string | null; supplierId?: string | null })[];
};


const n = (v: unknown, max = 100_000_000) => {
  const x = Number(v);
  return Number.isFinite(x) && x >= 0 ? Math.min(x, max) : 0;
};

/** Relit les véhicules de la flotte en base : seuls les loueurs partenaires sont saisis à la main. */
async function resolveOptions(draft: CircuitDraft): Promise<(VehicleOption & { vehicleId: string | null; supplierId: string | null })[]> {
  const db = await getDb();
  const ids = draft.options.map((o) => o.vehicleId).filter((x): x is string => !!x);
  const rows = ids.length
    ? await db
        .select({ v: schema.vehicles, p: schema.pricingProfiles })
        .from(schema.vehicles)
        .leftJoin(schema.pricingProfiles, eq(schema.pricingProfiles.vehicleId, schema.vehicles.id))
        .where(inArray(schema.vehicles.id, ids))
    : [];
  return draft.options.slice(0, 4).map((o) => {
    if (o.source === "flotte") {
      const row = rows.find((r) => r.v.id === o.vehicleId);
      if (!row) throw new UserError("Véhicule de la flotte introuvable.");
      if (!row.p) throw new UserError(`${row.v.brand} ${row.v.model} n'a pas de paramètres tarifaires : renseignez-les dans « Paramètres tarifaires ».`);
      if (!row.v.seats) throw new UserError(`Indiquez le nombre de places de ${row.v.brand} ${row.v.model} dans sa fiche véhicule.`);
      return {
        key: o.key,
        label: `${row.v.brand} ${row.v.model}`,
        seats: row.v.seats,
        source: "flotte",
        costPerDay: row.p.vehicleCostPerDay,
        driverIncluded: false,
        driverPerDay: row.p.driverCostPerDay,
        consumptionL100: null,
        fuelCostPerKm: row.p.fuelCostPerKm,
        maintenancePerKm: row.p.maintenanceCostPerKm,
        dayPriceDakar: row.p.dayPriceDakar,
        dayPriceOutside: row.p.dayPriceOutside,
        vehicleId: row.v.id,
        supplierId: null,
      };
    }
    const seats = Math.trunc(n(o.seats, 100));
    if (!seats) throw new UserError("Indiquez le nombre de places du véhicule loué.");
    if (!n(o.costPerDay)) throw new UserError("Indiquez le prix de location par jour chez le partenaire.");
    if (!n(o.consumptionL100, 100)) throw new UserError("Indiquez la consommation du véhicule loué (litres aux 100 km).");
    return {
      key: o.key,
      label: String(o.label || `Véhicule ${seats} places`).slice(0, 80),
      seats,
      source: "partenaire",
      costPerDay: n(o.costPerDay),
      driverIncluded: !!o.driverIncluded,
      driverPerDay: n(o.driverPerDay),
      consumptionL100: n(o.consumptionL100, 100),
      fuelCostPerKm: null,
      maintenancePerKm: 0,
      dayPriceDakar: null,
      dayPriceOutside: null,
      vehicleId: null,
      supplierId: o.supplierId || null,
    };
  });
}

export const quoteFromCircuit = adminAction("quotes.manage", async (user, fd) => {
  let draft: CircuitDraft;
  try {
    draft = JSON.parse(String(fd.get("circuit") ?? ""));
  } catch {
    throw new UserError("Le calcul est incomplet, rechargez la page.");
  }
  const formula = oneOf(fd, "formula", CIRCUIT_FORMULAS, "forfait");
  const options = await resolveOptions(draft);
  const chosen = options.find((o) => o.key === str(fd, "option"));
  if (!chosen) throw new UserError("Choisissez le véhicule à proposer.", { cause: "option" });
  const routes = (draft.routes ?? [])
    .slice(0, 20)
    .map((r, i) => ({
      name: String(r.name ?? "").trim().slice(0, 60),
      stops: (r.stops ?? []).slice(0, 15).map((x) => String(x).trim().slice(0, 80)).filter(Boolean),
      km: (r.legsKm ?? []).slice(0, 15).reduce<number>((t, x) => t + n(x, 10_000), 0),
      index: i + 1,
    }))
    .filter((r) => r.km > 0 || r.stops.length >= 2);
  if (!routes.length) throw new UserError("Indiquez au moins un itinéraire avec son départ et sa destination.");
  const stops = routes.flatMap((r) => r.stops);
  const km = routes.reduce((t, r) => t + r.km, 0) + n(draft.localKm, 20_000);
  const people = Math.trunc(n(draft.people, 200));
  const marginPct = n(draft.marginPct, 89);
  const input: CircuitInput = {
    km,
    days: Math.max(1, Math.trunc(n(draft.days, 366))),
    nights: Math.trunc(n(draft.nights, 366)),
    fuelPricePerLiter: n(draft.fuelPricePerLiter, 10_000),
    tolls: n(draft.tolls),
    driverNight: n(draft.driverNight),
    extras: (draft.extras ?? []).map((e) => ({ label: String(e.label ?? "").slice(0, 80), amount: n(e.amount), perPerson: !!e.perPerson })).filter((e) => e.label && e.amount),
    marginPct,
    roundTo: Math.trunc(n(draft.roundTo, 100_000)),
  };
  if (formula !== "seche" && !km) throw new UserError("Indiquez les kilomètres du circuit.");
  if (formula !== "seche" && chosen.source === "partenaire" && !input.fuelPricePerLiter) throw new UserError("Indiquez le prix du litre de carburant.");
  if (formula === "par_personne" && !people) throw new UserError("Indiquez le nombre de personnes.");
  if (people > chosen.seats) throw new UserError(`${chosen.label} n'a que ${chosen.seats} places pour ${people} personnes.`);

  const route = routes.map((r) => `${r.name ? `${r.name} : ` : ""}${r.stops.length ? r.stops.join(" → ") : `itinéraire ${r.index}`}`).join(" ; ");
  const period = draft.startDate ? ` du ${draft.startDate.split("-").reverse().join("/")}${draft.endDate && draft.endDate !== draft.startDate ? ` au ${draft.endDate.split("-").reverse().join("/")}` : ""}` : "";
  const vehicle = `${chosen.label} (${chosen.seats} places) avec chauffeur`;
  const notes: string[] = [];
  let items: { label: string; quantity: number; unitPrice: number }[];
  let result: unknown;
  if (formula === "seche") {
    const zone = zoneOf(stops);
    const dry = dryRental(chosen, input.days, zone);
    if (!dry) throw new UserError(`Aucun tarif de location sèche ${zone === "dakar" ? "Dakar" : "hors Dakar"} n'est fixé pour ce véhicule.`);
    items = [{ label: `Mise à disposition ${vehicle} — ${zone === "dakar" ? "Dakar" : "hors Dakar"}, ${route}${period} (prix par jour, hors carburant)`, quantity: dry.days, unitPrice: dry.unit }];
    notes.push("Carburant, péages, stationnement, hébergement et restauration du chauffeur à la charge du client.");
    result = dry;
  } else if (formula === "par_personne") {
    const p = perPerson(chosen, input, people);
    items = [{ label: `Circuit ${route}${period} en ${vehicle}, ${input.days} jour${input.days > 1 ? "s" : ""}, tout compris (prix par personne)`, quantity: people, unitPrice: p.unit }];
    notes.push(`Tarif calculé pour un groupe de ${people} personnes. Le prix par personne est révisé si l'effectif change.`);
    result = p;
  } else {
    const a = allInclusive(chosen, input, people);
    items = [{ label: `Circuit ${route}${period} en ${vehicle}, ${input.days} jour${input.days > 1 ? "s" : ""}, tout compris (forfait)`, quantity: 1, unitPrice: a.price }];
    if (people) notes.push(`Forfait pour ${people} personne${people > 1 ? "s" : ""} au maximum.`);
    result = a;
  }
  if (formula !== "seche") {
    const included = ["carburant", input.tolls ? "péages" : null, input.nights ? "hébergement et repas du chauffeur" : null, ...input.extras.map((e) => e.label.toLowerCase())].filter(Boolean);
    notes.push(`Inclus : ${included.join(", ")}. Kilométrage prévu : ${km} km ; tout détour hors programme est facturé en supplément.`);
  }

  const clause = str(fd, "partnerClause");
  if (clause && chosen.source === "partenaire") notes.push(clause.slice(0, 2000));
  const settings = await getSettings();
  if (settings.finance.paymentTerms) notes.push(settings.finance.paymentTerms);
  const customerId = await prospectFrom(fd, "circuit");
  const taxRate = int(fd, "taxRate") ?? settings.finance.taxRate;
  const totals = computeTotals(items, taxRate);
  const validUntil = new Date(Date.now() + settings.finance.quoteValidityDays * 86_400_000).toISOString().slice(0, 10);
  const db = await getDb();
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
        notes: notes.join("\n"),
        pricing: { mode: "circuit", formula, stops, routes, km, people, input, option: chosen, options, result, startDate: draft.startDate || null, endDate: draft.endDate || null, simulatedAt: new Date().toISOString() },
        createdBy: user.id,
      })
      .returning({ id: schema.quotes.id });
    return q.id;
  });
  await audit(user.id, "quote.circuit", "quote", id, { formula, option: chosen.label, km, people, subtotal: totals.subtotal });
  revalidatePath("/admin/devis");
  revalidatePath("/admin/clients");
  redirect(`/admin/devis/${id}`);
});

export const saveCircuitDefaults = buttonAction("finance.manage", async (user, fd) => {
  const settings = await getSettings();
  const value = { ...settings.pricing };
  if (fd.has("fuelPricePerLiter")) {
    const fuel = int(fd, "fuelPricePerLiter");
    if (fuel !== null && (fuel <= 0 || fuel > 10_000)) throw new UserError("Prix du litre invalide.");
    value.fuelPricePerLiter = fuel;
  }
  if (fd.has("driverNight")) value.driverNight = int(fd, "driverNight");
  if (fd.has("partnerClause")) {
    const clause = str(fd, "partnerClause");
    if (!clause) throw new UserError("La clause est vide.");
    value.partnerClause = clause.slice(0, 2000);
  }
  const db = await getDb();
  await db.insert(schema.settings).values({ key: "pricing", value }).onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  await audit(user.id, "settings.pricing", "settings", null, value);
  revalidatePath("/admin/devis/circuit");
  revalidatePath("/admin/devis/express");
  if (fd.has("partnerClause")) return { ok: true, message: "Clause enregistrée par défaut." };
  return { ok: true, message: `Valeurs par défaut enregistrées${value.fuelPricePerLiter ? ` : litre à ${fcfa(value.fuelPricePerLiter)}` : ""}.` };
});
