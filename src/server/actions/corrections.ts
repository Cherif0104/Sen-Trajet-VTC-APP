"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sum } from "drizzle-orm";
import { getDb, schema, type DB } from "@/server/db";
import { audit, nextReference } from "@/server/core";
import { assertPeriodOpen } from "@/server/accounting";
import { UserError, adminAction, buttonAction, dateOrNull, int, oneOf, req, str } from "@/server/admin/util";
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES, PAYMENT_METHODS } from "@/lib/domain";
import { isCorrectionType, type CorrectionType } from "@/lib/corrections";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;


const day = (d: Date | string) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);

function refreshAll() {
  for (const p of ["/admin", "/admin/corrections", "/admin/finances", "/admin/comptabilite", "/admin/factures", "/admin/missions", "/admin/colis", "/admin/rentabilite", "/admin/demandes", "/admin/devis", "/chauffeur"]) revalidatePath(p);
}

async function dropAttachments(conn: Conn, entityType: string, ids: string[]) {
  if (!ids.length) return;
  await conn.delete(schema.documents).where(and(eq(schema.documents.entityType, entityType), inArray(schema.documents.entityId, ids)));
  await conn.delete(schema.files).where(and(eq(schema.files.entityType, entityType), inArray(schema.files.entityId, ids)));
}

/** Recalcule le montant payé et le statut d'une facture après correction d'un paiement. */
async function syncInvoice(conn: Conn, invoiceId: string) {
  const [inv] = await conn.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (!inv || inv.status === "brouillon" || inv.status === "annulee") return;
  const [{ paid }] = await conn.select({ paid: sum(schema.payments.amount) }).from(schema.payments).where(and(eq(schema.payments.invoiceId, invoiceId), eq(schema.payments.direction, "encaissement")));
  const amountPaid = Number(paid ?? 0);
  const status = amountPaid <= 0 ? "emise" : amountPaid < inv.total ? "partielle" : "payee";
  await conn.update(schema.invoices).set({ amountPaid, status, updatedAt: new Date() }).where(eq(schema.invoices.id, invoiceId));
}

async function deleteExpenses(tx: Tx, ids: string[]) {
  if (!ids.length) return;
  const rows = await tx.select().from(schema.expenses).where(inArray(schema.expenses.id, ids));
  for (const e of rows) await assertPeriodOpen(tx, day(e.spentAt));
  await tx.update(schema.payables).set({ status: "a_payer", paidAt: null, method: null, expenseId: null }).where(inArray(schema.payables.expenseId, ids));
  await tx.update(schema.payslips).set({ status: "valide", paidAt: null, method: null, reference: null, expenseId: null }).where(inArray(schema.payslips.expenseId, ids));
  await tx.update(schema.salaryAdvances).set({ status: "approuve", paidAt: null, expenseId: null }).where(inArray(schema.salaryAdvances.expenseId, ids));
  await tx.delete(schema.approvals).where(and(eq(schema.approvals.kind, "expense"), inArray(schema.approvals.entityId, ids)));
  await dropAttachments(tx, "expense", ids);
  await tx.delete(schema.expenses).where(inArray(schema.expenses.id, ids));
  return rows;
}

async function deleteRevenues(tx: Tx, where: ReturnType<typeof eq>) {
  const rows = await tx.select().from(schema.missionRevenues).where(where);
  for (const r of rows) await assertPeriodOpen(tx, day(r.receivedAt));
  if (rows.length) await tx.delete(schema.missionRevenues).where(inArray(schema.missionRevenues.id, rows.map((r) => r.id)));
  return rows;
}

async function deleteParcels(tx: Tx, ids: string[]) {
  if (!ids.length) return [];
  const rows = await tx.select().from(schema.parcels).where(inArray(schema.parcels.id, ids));
  for (const id of ids) await deleteRevenues(tx, eq(schema.missionRevenues.parcelId, id));
  const exp = await tx.select({ id: schema.expenses.id }).from(schema.expenses).where(inArray(schema.expenses.parcelId, ids));
  await deleteExpenses(tx, exp.map((e) => e.id));
  await dropAttachments(tx, "parcel", ids);
  await tx.delete(schema.parcels).where(inArray(schema.parcels.id, ids));
  return rows;
}

/** Suppression définitive, réservée au super administrateur. Le contenu supprimé est conservé dans le journal d'audit. */
export const deleteRecord = buttonAction("data.correct", async (user, fd) => {
  const type = req(fd, "type", "Le type");
  const id = req(fd, "id", "L'élément");
  if (!isCorrectionType(type)) throw new UserError("Type inconnu.");
  const db = await getDb();
  const snapshot = await db.transaction(async (tx) => {
    switch (type) {
      case "invoice": {
        const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, id));
        if (!inv) throw new UserError("Facture introuvable.");
        if (inv.issuedAt) await assertPeriodOpen(tx, day(inv.issuedAt));
        const pays = await tx.select().from(schema.payments).where(eq(schema.payments.invoiceId, id));
        for (const p of pays) await assertPeriodOpen(tx, day(p.paidAt));
        await dropAttachments(tx, "payment", pays.map((p) => p.id));
        await tx.delete(schema.payments).where(eq(schema.payments.invoiceId, id));
        await dropAttachments(tx, "invoice", [id]);
        await tx.delete(schema.invoices).where(eq(schema.invoices.id, id));
        return { invoice: inv, payments: pays };
      }
      case "payment": {
        const [p] = await tx.select().from(schema.payments).where(eq(schema.payments.id, id));
        if (!p) throw new UserError("Paiement introuvable.");
        await assertPeriodOpen(tx, day(p.paidAt));
        await dropAttachments(tx, "payment", [id]);
        await tx.delete(schema.payments).where(eq(schema.payments.id, id));
        if (p.invoiceId) await syncInvoice(tx, p.invoiceId);
        return { payment: p };
      }
      case "revenue": {
        const rows = await deleteRevenues(tx, eq(schema.missionRevenues.id, id));
        if (!rows.length) throw new UserError("Recette introuvable.");
        return { revenue: rows[0] };
      }
      case "expense": {
        const rows = await deleteExpenses(tx, [id]);
        if (!rows?.length) throw new UserError("Dépense introuvable.");
        return { expense: rows[0] };
      }
      case "parcel": {
        const rows = await deleteParcels(tx, [id]);
        if (!rows.length) throw new UserError("Colis introuvable.");
        return { parcel: rows[0] };
      }
      case "mission": {
        const [m] = await tx.select().from(schema.missions).where(eq(schema.missions.id, id));
        if (!m) throw new UserError("Mission introuvable.");
        const parcels = await tx.select({ id: schema.parcels.id }).from(schema.parcels).where(eq(schema.parcels.missionId, id));
        const deletedParcels = await deleteParcels(tx, parcels.map((p) => p.id));
        const exp = await tx.select({ id: schema.expenses.id }).from(schema.expenses).where(eq(schema.expenses.missionId, id));
        const deletedExpenses = await deleteExpenses(tx, exp.map((e) => e.id));
        const revenues = await deleteRevenues(tx, eq(schema.missionRevenues.missionId, id));
        await tx.delete(schema.missions).where(eq(schema.missions.id, id));
        return { mission: m, parcels: deletedParcels, expenses: deletedExpenses ?? [], revenues };
      }
      case "request": {
        const [r] = await tx.select().from(schema.requests).where(eq(schema.requests.id, id));
        if (!r) throw new UserError("Demande introuvable.");
        await tx.delete(schema.requests).where(eq(schema.requests.id, id));
        return { request: r };
      }
      case "quote": {
        const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, id));
        if (!q) throw new UserError("Devis introuvable.");
        await tx.delete(schema.quotes).where(eq(schema.quotes.id, id));
        return { quote: q };
      }
    }
  });
  await audit(user.id, "correction.delete", type, id, { snapshot });
  refreshAll();
  const next = str(fd, "next");
  if (next?.startsWith("/admin/")) redirect(next);
  return { ok: true, message: "Supprimé définitivement. Le contenu reste consultable dans le journal d'audit." };
});

export const updateRevenue = adminAction("data.correct", async (user, fd) => {
  const id = req(fd, "id", "La recette");
  const quantity = int(fd, "quantity");
  const unitPrice = int(fd, "unitPrice");
  if (!quantity || quantity <= 0) throw new UserError("Nombre invalide.", { cause: "quantity" });
  if (!unitPrice || unitPrice <= 0) throw new UserError("Prix invalide.", { cause: "unitPrice" });
  const date = dateOrNull(fd, "date");
  const db = await getDb();
  const [r] = await db.select().from(schema.missionRevenues).where(eq(schema.missionRevenues.id, id));
  if (!r) throw new UserError("Recette introuvable.");
  await assertPeriodOpen(db, day(r.receivedAt));
  if (date) await assertPeriodOpen(db, date);
  const values = {
    label: str(fd, "label"),
    quantity,
    unitPrice,
    amount: quantity * unitPrice,
    paymentMethod: oneOf(fd, "method", PAYMENT_METHODS),
    ...(date && date !== day(r.receivedAt) ? { receivedAt: new Date(`${date}T12:00:00Z`) } : {}),
  };
  await db.update(schema.missionRevenues).set(values).where(eq(schema.missionRevenues.id, id));
  await audit(user.id, "correction.update", "revenue", id, { before: r, after: values });
  refreshAll();
  revalidatePath(`/admin/missions/${r.missionId}`);
  return { ok: true, message: "Recette corrigée." };
});

export const updateExpense = adminAction("data.correct", async (user, fd) => {
  const id = req(fd, "id", "La dépense");
  const amountHt = int(fd, "amountHt");
  if (!amountHt || amountHt <= 0) throw new UserError("Montant invalide.", { cause: "amountHt" });
  const taxAmount = int(fd, "taxAmount") ?? 0;
  const spentAt = dateOrNull(fd, "spentAt");
  if (!spentAt) throw new UserError("Date requise.", { cause: "spentAt" });
  const db = await getDb();
  const [e] = await db.select().from(schema.expenses).where(eq(schema.expenses.id, id));
  if (!e) throw new UserError("Dépense introuvable.");
  await assertPeriodOpen(db, day(e.spentAt));
  await assertPeriodOpen(db, spentAt);
  const values = {
    label: req(fd, "label", "Le libellé"),
    category: oneOf(fd, "category", EXPENSE_CATEGORIES),
    amountHt,
    taxAmount,
    amountTtc: amountHt + taxAmount,
    spentAt,
    paymentMethod: oneOf(fd, "method", PAYMENT_METHODS),
    status: oneOf(fd, "status", EXPENSE_STATUSES),
  };
  await db.update(schema.expenses).set(values).where(eq(schema.expenses.id, id));
  await audit(user.id, "correction.update", "expense", id, { before: e, after: values });
  refreshAll();
  return { ok: true, message: "Dépense corrigée." };
});

export const updatePayment = adminAction("data.correct", async (user, fd) => {
  const id = req(fd, "id", "Le paiement");
  const amount = int(fd, "amount");
  if (!amount || amount <= 0) throw new UserError("Montant invalide.", { cause: "amount" });
  const paidAt = dateOrNull(fd, "paidAt");
  if (!paidAt) throw new UserError("Date requise.", { cause: "paidAt" });
  const db = await getDb();
  const [p] = await db.select().from(schema.payments).where(eq(schema.payments.id, id));
  if (!p) throw new UserError("Paiement introuvable.");
  await assertPeriodOpen(db, day(p.paidAt));
  await assertPeriodOpen(db, paidAt);
  const values = { amount, paidAt, method: oneOf(fd, "method", PAYMENT_METHODS) };
  await db.transaction(async (tx) => {
    await tx.update(schema.payments).set(values).where(eq(schema.payments.id, id));
    if (p.invoiceId) await syncInvoice(tx, p.invoiceId);
  });
  await audit(user.id, "correction.update", "payment", id, { before: p, after: values });
  refreshAll();
  return { ok: true, message: "Paiement corrigé." };
});

/** Une facture sans paiement repasse en brouillon : elle redevient modifiable depuis sa fiche. */
export const invoiceBackToDraft = buttonAction("data.correct", async (user, fd) => {
  const id = req(fd, "id", "La facture");
  const db = await getDb();
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
  if (!inv) throw new UserError("Facture introuvable.");
  const [paid] = await db.select({ id: schema.payments.id }).from(schema.payments).where(eq(schema.payments.invoiceId, id)).limit(1);
  if (paid) throw new UserError("Supprimez d'abord les paiements de cette facture.");
  if (inv.issuedAt) await assertPeriodOpen(db, day(inv.issuedAt));
  await db.update(schema.invoices).set({ status: "brouillon", issuedAt: null, amountPaid: 0, updatedAt: new Date() }).where(eq(schema.invoices.id, id));
  await audit(user.id, "correction.invoice_draft", "invoice", id, { before: inv });
  refreshAll();
  revalidatePath(`/admin/factures/${id}`);
  return { ok: true, message: "Facture repassée en brouillon : modifiez-la depuis sa fiche." };
});

export const reopenMission = buttonAction("data.correct", async (user, fd) => {
  const id = req(fd, "id", "La mission");
  const db = await getDb();
  const [m] = await db.select().from(schema.missions).where(eq(schema.missions.id, id));
  if (!m) throw new UserError("Mission introuvable.");
  await db.update(schema.missions).set({ status: "en_cours", closedAt: null, closedBy: null, updatedAt: new Date() }).where(eq(schema.missions.id, id));
  await audit(user.id, "correction.mission_reopen", "mission", id, { before: { status: m.status, closedAt: m.closedAt } });
  refreshAll();
  revalidatePath(`/admin/missions/${id}`);
  return { ok: true, message: "Mission rouverte : ses recettes, dépenses et informations sont à nouveau modifiables." };
});

export const duplicateRecord = buttonAction("data.correct", async (user, fd) => {
  const type = req(fd, "type", "Le type") as CorrectionType;
  const id = req(fd, "id", "L'élément");
  const db = await getDb();
  const today = new Date().toISOString().slice(0, 10);
  let href: string | null = null;
  const newId = await db.transaction(async (tx) => {
    switch (type) {
      case "mission": {
        const [m] = await tx.select().from(schema.missions).where(eq(schema.missions.id, id));
        if (!m) throw new UserError("Mission introuvable.");
        const reference = await nextReference(tx, "mission");
        const [x] = await tx
          .insert(schema.missions)
          .values({ reference, kind: m.kind, contractId: m.contractId, customerId: m.customerId, vehicleId: m.vehicleId, driverId: m.driverId, pickup: m.pickup, destination: m.destination, plannedKm: m.plannedKm, expectedRevenue: m.expectedRevenue, passengers: m.passengers, notes: m.notes, status: "planifiee" })
          .returning({ id: schema.missions.id });
        href = `/admin/missions/${x.id}`;
        return x.id;
      }
      case "expense": {
        const [e] = await tx.select().from(schema.expenses).where(eq(schema.expenses.id, id));
        if (!e) throw new UserError("Dépense introuvable.");
        await assertPeriodOpen(tx, today);
        const [x] = await tx.insert(schema.expenses).values({ category: e.category, vehicleId: e.vehicleId, label: e.label, amountHt: e.amountHt, taxAmount: e.taxAmount, amountTtc: e.amountTtc, supplier: e.supplier, supplierId: e.supplierId, employeeId: e.employeeId, missionId: e.missionId, paidBy: e.paidBy, paymentMethod: e.paymentMethod, spentAt: today, status: e.status === "sans_justificatif" ? "sans_justificatif" : "a_valider", notes: [`Copie de la dépense du ${day(e.spentAt)}.`, e.notes].filter(Boolean).join(" "), createdBy: user.id }).returning({ id: schema.expenses.id });
        return x.id;
      }
      case "revenue": {
        const [r] = await tx.select().from(schema.missionRevenues).where(eq(schema.missionRevenues.id, id));
        if (!r) throw new UserError("Recette introuvable.");
        await assertPeriodOpen(tx, today);
        const [x] = await tx.insert(schema.missionRevenues).values({ missionId: r.missionId, kind: r.kind, label: r.label, quantity: r.quantity, unitPrice: r.unitPrice, amount: r.amount, paymentMethod: r.paymentMethod, collectedBy: r.collectedBy, createdBy: user.id }).returning({ id: schema.missionRevenues.id });
        return x.id;
      }
      case "invoice": {
        const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, id));
        if (!inv) throw new UserError("Facture introuvable.");
        const number = await nextReference(tx, "invoice");
        const [x] = await tx
          .insert(schema.invoices)
          .values({ number, customerId: inv.customerId, items: inv.items, subtotal: inv.subtotal, taxRate: inv.taxRate, taxAmount: inv.taxAmount, total: inv.total, notes: inv.notes, status: "brouillon", createdBy: user.id })
          .returning({ id: schema.invoices.id });
        href = `/admin/factures/${x.id}`;
        return x.id;
      }
      default:
        throw new UserError("Ce type ne se duplique pas.");
    }
  });
  await audit(user.id, "correction.duplicate", type, newId, { from: id });
  refreshAll();
  if (href) redirect(href);
  return { ok: true, message: type === "expense" ? "Copie créée à la date du jour, en attente de validation." : "Copie créée à la date du jour." };
});
