"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { audit, computeTotals, nextReference } from "@/server/core";
import { assertPeriodOpen } from "@/server/accounting";
import { emailOutcomeText } from "@/server/email";
import { deliverInvoice, invoiceOfMission, invoicePaid, newShareToken, revalidateInvoice, statusForPaid, syncInvoice } from "@/server/billing";
import { UserError, adminAction, buttonAction, bool, int, oneOf, req, str } from "@/server/admin/util";
import { splitSchedule } from "@/lib/installments";
import { readProof } from "@/server/proof";
import { storeProofFile } from "@/server/payments";
import { PAYMENT_METHODS, missionKindLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";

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
  return {
    ok: true,
    message: r.email ? emailOutcomeText(r.email, "Facture envoyée par e-mail et disponible dans l'espace client.") : "Le client n'a pas d'e-mail : partagez le lien de téléchargement (WhatsApp ou SMS).",
  };
});

/** Échéancier accordé au client : tranches égales générées, ou saisies une à une. */
export const saveInvoiceSchedule = adminAction("invoices.manage", async (user, fd) => {
  const id = req(fd, "id", "La facture");
  const db = await getDb();
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
  if (!inv || inv.status === "annulee") throw new UserError("Facture introuvable ou annulée.");
  let schedule: { dueDate: string; amount: number }[] = [];
  if (str(fd, "mode") === "clear") schedule = [];
  else if (str(fd, "mode") === "split") {
    const count = int(fd, "count") ?? 0;
    const first = str(fd, "firstDate");
    if (count < 2 || count > 36) throw new UserError("Choisissez entre 2 et 36 tranches.", { cause: "count" });
    if (!first || !/^\d{4}-\d{2}-\d{2}$/.test(first)) throw new UserError("Indiquez la date de la première tranche.", { cause: "firstDate" });
    const every = str(fd, "every") ?? "month";
    schedule = splitSchedule(inv.total, count, first, every === "week" ? { days: 7 } : every === "2weeks" ? { days: 14 } : { months: 1 });
  } else {
    const dates = fd.getAll("due_date").map(String);
    const amounts = fd.getAll("due_amount").map((v) => Number(String(v).replace(/\D/g, "")) || 0);
    schedule = dates.map((d, i) => ({ dueDate: d, amount: amounts[i] ?? 0 })).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.dueDate) && x.amount > 0);
    const sum = schedule.reduce((s, x) => s + x.amount, 0);
    if (schedule.length && sum !== inv.total) throw new UserError(`La somme des tranches (${fcfa(sum)}) doit être égale au total TTC (${fcfa(inv.total)}).`, { cause: "due_amount" });
  }
  schedule.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const dueAt = schedule.length ? schedule[schedule.length - 1].dueDate : inv.dueAt;
  await db.update(schema.invoices).set({ schedule, dueAt, updatedAt: new Date() }).where(eq(schema.invoices.id, id));
  await audit(user.id, "invoice.schedule", "invoice", id, { schedule });
  revalidatePath(`/admin/factures/${id}`);
  return { ok: true, message: schedule.length ? `Échéancier en ${schedule.length} tranches enregistré : il figure sur le PDF.` : "Échéancier supprimé." };
});

/** Solde la facture en un geste : enregistre le paiement du reste dû. */
export const markInvoicePaid = adminAction("invoices.manage", async (user, fd) => {
  const id = req(fd, "id", "La facture");
  const paidAt = str(fd, "paidAt") ?? today();
  if (paidAt > today()) throw new UserError("La date de paiement ne peut pas être future.", { cause: "paidAt" });
  const method = oneOf(fd, "method", PAYMENT_METHODS, "virement");
  const proof = readProof(fd, method, { required: false });
  const db = await getDb();
  await assertPeriodOpen(db, paidAt);
  const amount = await db.transaction(async (tx) => {
    const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, id));
    if (!inv || !["emise", "partielle"].includes(inv.status)) throw new UserError("Seule une facture émise et non soldée peut être marquée payée.");
    const rest = inv.total - (await invoicePaid(tx, inv));
    if (rest <= 0) {
      await syncInvoice(tx, id);
      return 0;
    }
    const [p] = await tx
      .insert(schema.payments)
      .values({ direction: "encaissement", invoiceId: id, amount: rest, method, reference: [proof.reference, proof.proofUrl].filter(Boolean).join(" · ") || null, paidAt, notes: "Solde de la facture", category: "solde", createdBy: user.id })
      .returning({ id: schema.payments.id });
    const fileId = await storeProofFile(tx, proof.file, "payment", p.id, user.id);
    if (fileId) await tx.update(schema.payments).set({ proofFileId: fileId }).where(eq(schema.payments.id, p.id));
    await syncInvoice(tx, id);
    return rest;
  });
  revalidateInvoice(id);
  if (!amount) return { ok: true, message: "Cette facture était déjà entièrement réglée : son statut est mis à jour." };
  await audit(user.id, "invoice.paid", "invoice", id, { amount, method });
  return { ok: true, message: `Facture soldée : paiement de ${fcfa(amount)} enregistré.` };
});

/** Remplace le lien de téléchargement : l'ancien lien cesse de fonctionner (lien transféré par erreur, fuite). */
export const rotateShareLink = buttonAction("invoices.manage", async (user, fd) => {
  const id = String(fd.get("id") ?? "");
  const db = await getDb();
  const [inv] = await db.select({ status: schema.invoices.status }).from(schema.invoices).where(eq(schema.invoices.id, id));
  if (!inv || inv.status === "brouillon" || inv.status === "annulee") throw new UserError("Seule une facture émise a un lien de téléchargement.");
  await db.update(schema.invoices).set({ shareToken: newShareToken(), updatedAt: new Date() }).where(eq(schema.invoices.id, id));
  await audit(user.id, "invoice.share_rotate", "invoice", id);
  revalidatePath(`/admin/factures/${id}`);
  return { ok: true, message: "Nouveau lien créé : l'ancien ne fonctionne plus. Renvoyez le nouveau au client si besoin." };
});
