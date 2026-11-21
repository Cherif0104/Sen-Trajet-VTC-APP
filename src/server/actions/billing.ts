"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { audit, computeTotals, nextReference } from "@/server/core";
import { assertPeriodOpen } from "@/server/accounting";
import { deliverInvoice, invoiceOfMission, invoicePaid, newShareToken, statusForPaid } from "@/server/billing";
import { UserError, adminAction, buttonAction, bool, int, req, str } from "@/server/admin/util";
import { missionKindLabel } from "@/lib/domain";
import { fdate } from "@/lib/format";

const today = () => new Date().toISOString().slice(0, 10);

/** Facture définitive d'une prestation terminée, en un clic : émise, numérotée, mise à disposition du client. */
export const invoiceMission = adminAction("invoices.manage", async (user, fd) => {
  const missionId = req(fd, "missionId", "La prestation");
  const amount = int(fd, "amount");
  if (!amount || amount <= 0) throw new UserError("Indiquez le montant de la prestation.");
  const taxRate = int(fd, "taxRate") ?? 0;
  if (taxRate < 0 || taxRate > 100) throw new UserError("Taux de TVA invalide.");
  const ttc = str(fd, "amountMode") === "ttc";
  const dueDays = Math.max(0, int(fd, "dueDays") ?? 15);
  const db = await getDb();
  await assertPeriodOpen(db, today());
  const [m] = await db.select().from(schema.missions).where(eq(schema.missions.id, missionId));
  if (!m) throw new UserError("Prestation introuvable.");
  if (m.status !== "terminee") throw new UserError("Seule une prestation terminée peut être facturée.");
  if (!m.customerId) throw new UserError("Associez d'abord un client à cette mission (fiche de la mission).");
  const existing = await invoiceOfMission(db, m);
  if (existing) throw new UserError(`Cette prestation est déjà facturée (${existing.number}).`);
  const [v] = m.vehicleId ? await db.select({ brand: schema.vehicles.brand, model: schema.vehicles.model, plate: schema.vehicles.plate }).from(schema.vehicles).where(eq(schema.vehicles.id, m.vehicleId)) : [];
  const route = [m.pickup, m.destination].filter(Boolean).join(" → ");
  const label =
    str(fd, "label") ??
    [`${missionKindLabel(m.kind)}${v ? ` — ${v.brand} ${v.model}` : ""}`, route, m.startAt ? fdate(m.startAt) : null, `réf. ${m.reference}`].filter(Boolean).join(" · ");
  const unitPrice = ttc ? Math.round((amount * 100) / (100 + taxRate)) : amount;
  const items = [{ label, quantity: 1, unitPrice }];
  const totals = computeTotals(items, taxRate);
  if (ttc) {
    totals.taxAmount = amount - totals.subtotal;
    totals.total = amount;
  }
  const issuedAt = today();
  const dueAt = new Date(Date.now() + dueDays * 86_400_000).toISOString().slice(0, 10);
  const id = await db.transaction(async (tx) => {
    const number = await nextReference(tx, "invoice");
    const [row] = await tx
      .insert(schema.invoices)
      .values({ number, customerId: m.customerId, requestId: m.requestId, missionId, items, taxRate, ...totals, status: "emise", issuedAt, dueAt, notes: str(fd, "notes"), shareToken: newShareToken(), createdBy: user.id })
      .returning({ id: schema.invoices.id });
    const paid = Math.min(await invoicePaid(tx, { id: row.id, missionId }), totals.total);
    await tx.update(schema.invoices).set({ amountPaid: paid, status: statusForPaid(paid, totals.total) }).where(eq(schema.invoices.id, row.id));
    return row.id;
  });
  await deliverInvoice(id, { email: bool(fd, "send") });
  await audit(user.id, "invoice.from_mission", "invoice", id, { missionId, amount, taxRate, ttc });
  revalidatePath("/admin/factures");
  revalidatePath(`/admin/missions/${missionId}`);
  revalidatePath("/admin/comptabilite");
  redirect(`/admin/factures/${id}`);
});

export const sendInvoice = buttonAction("invoices.manage", async (user, fd) => {
  const id = req(fd, "id", "La facture");
  const r = await deliverInvoice(id, { email: true });
  if (!r.url) throw new UserError("Seule une facture émise peut être envoyée.");
  await audit(user.id, "invoice.send", "invoice", id, { emailed: r.emailed });
  revalidatePath(`/admin/factures/${id}`);
  return { ok: true, message: r.emailed ? "Facture envoyée par e-mail et disponible dans l'espace client." : "Le client n'a pas d'e-mail : partagez le lien de téléchargement (WhatsApp ou SMS)." };
});
