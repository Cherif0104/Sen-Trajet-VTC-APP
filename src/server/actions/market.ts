"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { audit, computeTotals, nextReference } from "@/server/core";
import { depositOf } from "../deposits";
import { getSettings } from "@/server/settings";
import { prospectFrom } from "@/server/prospects";
import { UserError, adminAction, bool, buttonAction, dateOrNull, int, oneOf, req, str } from "@/server/admin/util";
import { MARKET_UNITS } from "@/lib/market";
import { fdate } from "@/lib/format";

const uuid = (v: string | null) => (v && /^[0-9a-f-]{36}$/.test(v) ? v : null);

export const saveMarketRate = adminAction("quotes.manage", async (user, fd) => {
  const id = uuid(str(fd, "id"));
  const minPrice = int(fd, "minPrice");
  const maxPrice = int(fd, "maxPrice");
  if (!minPrice || minPrice <= 0) throw new UserError("Indiquez le prix bas observé.", { cause: "minPrice" });
  if (!maxPrice || maxPrice < minPrice) throw new UserError("Le prix haut doit être supérieur ou égal au prix bas.", { cause: "maxPrice" });
  const proDiscountPct = int(fd, "proDiscountPct") ?? 10;
  if (proDiscountPct < 0 || proDiscountPct > 50) throw new UserError("Remise professionnelle entre 0 et 50 %.", { cause: "proDiscountPct" });
  const values = {
    label: req(fd, "label", "Le libellé"),
    unit: oneOf(fd, "unit", MARKET_UNITS),
    origin: str(fd, "origin"),
    destination: str(fd, "destination"),
    vehicleType: str(fd, "vehicleType"),
    minPrice,
    maxPrice,
    proDiscountPct,
    source: str(fd, "source"),
    observedAt: dateOrNull(fd, "observedAt"),
    notes: str(fd, "notes"),
    active: true,
    updatedBy: user.id,
    updatedAt: new Date(),
  };
  const db = await getDb();
  const rowId = id
    ? (await db.update(schema.marketRates).set(values).where(eq(schema.marketRates.id, id)).returning({ id: schema.marketRates.id }))[0]?.id
    : (await db.insert(schema.marketRates).values(values).returning({ id: schema.marketRates.id }))[0].id;
  if (!rowId) throw new UserError("Référence introuvable : rechargez la page.");
  await audit(user.id, id ? "market.update" : "market.create", "market_rate", rowId, values);
  revalidatePath("/admin/devis/marche");
  revalidatePath("/admin/devis/express");
  return { ok: true, message: id ? "Référence mise à jour." : "Référence ajoutée à la grille." };
});

export const toggleMarketRate = buttonAction("quotes.manage", async (user, fd) => {
  const id = uuid(str(fd, "id"));
  if (!id) throw new UserError("Référence invalide.");
  const db = await getDb();
  const [row] = await db.select({ active: schema.marketRates.active }).from(schema.marketRates).where(eq(schema.marketRates.id, id));
  if (!row) throw new UserError("Référence introuvable.");
  await db.update(schema.marketRates).set({ active: !row.active, updatedBy: user.id, updatedAt: new Date() }).where(eq(schema.marketRates.id, id));
  await audit(user.id, row.active ? "market.disable" : "market.enable", "market_rate", id, {});
  revalidatePath("/admin/devis/marche");
  revalidatePath("/admin/devis/express");
  return { ok: true, message: row.active ? "Référence retirée de l'évaluateur." : "Référence réactivée." };
});

const SERVICES = [{ value: "location" }, { value: "places" }, { value: "transfert" }] as const;

/** Devis brouillon à partir d'une demande collée, vérifiée et chiffrée par l'utilisateur. */
export const quoteFromExpress = adminAction("quotes.manage", async (user, fd) => {
  const service = oneOf(fd, "service", SERVICES);
  const unitPrice = int(fd, "unitPrice");
  const quantity = int(fd, "quantity");
  if (!unitPrice || unitPrice <= 0) throw new UserError("Indiquez le prix unitaire HT retenu.", { cause: "unitPrice" });
  if (!quantity || quantity < 1 || quantity > 1000) throw new UserError("Quantité invalide.", { cause: "quantity" });
  const startDate = dateOrNull(fd, "startDate");
  const endDate = dateOrNull(fd, "endDate");
  if (startDate && endDate && endDate < startDate) throw new UserError("La date de fin précède la date de début.", { cause: "endDate" });
  const origin = str(fd, "origin");
  const destination = str(fd, "destination");
  const seats = int(fd, "seats");
  const withDriver = bool(fd, "withDriver");
  const db = await getDb();
  const vehicleId = uuid(str(fd, "vehicleId"));
  const vehicle = vehicleId
    ? await db.select({ brand: schema.vehicles.brand, model: schema.vehicles.model }).from(schema.vehicles).where(eq(schema.vehicles.id, vehicleId)).then((x) => (x[0] ? `${x[0].brand} ${x[0].model}` : null))
    : null;
  const vehicleLabel = vehicle ?? str(fd, "vehicleHint");
  const period = startDate && endDate && endDate !== startDate ? `du ${fdate(startDate)} au ${fdate(endDate)}` : startDate ? `le ${fdate(startDate)}` : null;
  const route = origin && destination && origin !== destination ? `${origin} → ${destination}` : (origin ?? destination);
  const professional = bool(fd, "professional");
  const discountPct = Math.max(0, Math.min(50, int(fd, "discountPct") ?? 0));
  const pro = professional && discountPct > 0 ? " — tarif professionnel" : "";

  const label =
    service === "location"
      ? [`Location ${vehicleLabel ?? "véhicule"}${seats ? ` ${seats} places` : ""}${withDriver ? " avec chauffeur" : ""}`, route ? `circuit ${route}` : null, period, `(prix par jour${pro})`].filter(Boolean).join(" — ")
      : service === "places"
        ? [`Place${route ? ` ${route}` : ""}`, period, `(prix par place${pro})`].filter(Boolean).join(" — ")
        : [`Transfert${route ? ` ${route}` : ""}${vehicleLabel ? ` en ${vehicleLabel}` : ""}`, period, `(prix par trajet${pro})`].filter(Boolean).join(" — ");

  const settings = await getSettings();
  const items = [{ label: label.slice(0, 300), quantity, unitPrice }];
  const taxRate = settings.finance.taxRate;
  const totals = computeTotals(items, taxRate);
  const deposit = int(fd, "depositPct") ?? 0;
  const fuel = str(fd, "fuel");
  const notes = [
    str(fd, "conditions"),
    fuel === "inclus" ? "Carburant inclus." : fuel === "client" ? "Carburant à la charge du client." : null,
    str(fd, "partnerClause")?.slice(0, 2000) ?? null,
    deposit > 0 && deposit <= 100 ? `Acompte de ${deposit} % à la commande ; solde avant le début de la prestation.` : null,
    settings.finance.paymentTerms,
  ]
    .filter(Boolean)
    .join("\n");
  const customerId = await prospectFrom(fd, "devis_express");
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
        ...(deposit > 0 && deposit <= 100 ? (({ pct, amount }) => ({ depositPct: pct, depositAmount: amount }))(depositOf(totals.total, { pct: deposit, amount: null })) : {}),
        validUntil,
        notes,
        pricing: {
          mode: "express",
          service,
          origin,
          destination,
          startDate,
          endDate,
          vehicleId,
          vehicle: vehicleLabel,
          seats,
          withDriver,
          unitPrice,
          quantity,
          professional,
          discountPct,
          marketRateId: uuid(str(fd, "marketRateId")),
          relayedBy: str(fd, "relayedBy"),
          message: str(fd, "message")?.slice(0, 4000) ?? null,
          simulatedAt: new Date().toISOString(),
        },
        createdBy: user.id,
      })
      .returning({ id: schema.quotes.id });
    return q.id;
  });
  await audit(user.id, "quote.express", "quote", id, { service, unitPrice, quantity, professional, discountPct });
  revalidatePath("/admin/devis");
  revalidatePath("/admin/clients");
  redirect(`/admin/devis/${id}`);
});
