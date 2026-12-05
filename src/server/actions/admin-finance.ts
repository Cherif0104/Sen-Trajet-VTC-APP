"use server";

import { ACTIVE_INVOICE, deliverInvoice, invoicePaid, newShareToken, revalidateInvoice, syncInvoice } from "@/server/billing";
import { assertPeriodOpen } from "@/server/accounting";
import { revalidatePath } from "next/cache";
import { parseDocument, revisionOf } from "../documents";
import { attachQuoteDeposits } from "../deposits";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit, draftNumber, nextReference, notifyUser, queueEmail } from "../core";
import { isDraftNumber } from "@/lib/file-names";
import { emailLayout } from "../email";
import { storeFile, validateFile } from "../files";
import { employeeOfUser, openApproval } from "../approvals";
import { readProof, storeExpenseProof } from "../proof";
import { recordIncoming, storeProofFile } from "../payments";
import { can } from "@/lib/permissions";
import { adminAction, bool, buttonAction, dateOrNull, int, oneOf, req, str, UserError } from "../admin/util";
import { CONTRACT_EVENT_KINDS, CONTRACT_STATUSES, CONTRACT_TYPES, EXPENSE_CATEGORIES, OWNER_PAYOUT_CATEGORIES, PAYMENT_METHODS, paymentCategoryLabel } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { SITE_URL } from "@/lib/site";

const todayIso = () => new Date().toISOString().slice(0, 10);

/* ───────── Contrats ───────── */

export const saveContract = adminAction("contracts.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const type = oneOf(fd, "type", CONTRACT_TYPES);
  const customerId = str(fd, "customerId");
  const ownerId = str(fd, "ownerId");
  const supplierId = str(fd, "supplierId");
  if (type === "proprietaire" && !ownerId) throw new UserError("Sélectionnez le propriétaire.", { cause: "ownerId" });
  if (type === "fournisseur" && !supplierId) throw new UserError("Sélectionnez le fournisseur.", { cause: "supplierId" });
  if ((type === "client" || type === "corporate") && !customerId) throw new UserError("Sélectionnez le client.", { cause: "customerId" });
  const employeeId = str(fd, "employeeId");
  const vehicleIdIn = str(fd, "vehicleId");
  if (type === "travail" && !employeeId) throw new UserError("Sélectionnez le salarié.", { cause: "employeeId" });
  if ((type === "acquisition" || type === "fournisseur") && !vehicleIdIn) throw new UserError("Sélectionnez le véhicule concerné.", { cause: "vehicleId" });
  const noticeDays = int(fd, "noticeDays");
  if (noticeDays !== null && (noticeDays < 0 || noticeDays > 365)) throw new UserError("Préavis invalide.", { cause: "noticeDays" });
  const paymentDay = int(fd, "paymentDay");
  if (paymentDay !== null && (paymentDay < 1 || paymentDay > 28)) throw new UserError("Jour d'échéance entre 1 et 28.", { cause: "paymentDay" });
  const startDate = dateOrNull(fd, "startDate");
  const endDate = dateOrNull(fd, "endDate");
  if (startDate && endDate && endDate < startDate) throw new UserError("La date de fin précède la date de début.", { cause: "endDate" });
  const sharedWithParty = bool(fd, "sharedWithParty");
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    const err = validateFile(file);
    if (err) throw new UserError(err, { cause: "file" });
  }
  const data = {
    type,
    title: req(fd, "title", "L'intitulé"),
    customerId: type === "client" || type === "corporate" ? customerId : null,
    ownerId: type === "proprietaire" ? ownerId : null,
    supplierId: type === "fournisseur" || type === "acquisition" ? supplierId : null,
    employeeId: type === "travail" ? employeeId : null,
    vehicleId: vehicleIdIn,
    noticeDays,
    startDate,
    endDate,
    amount: int(fd, "amount"),
    deposit: int(fd, "deposit"),
    paymentDay,
    latePenaltyPerDay: int(fd, "latePenaltyPerDay"),
    usageZone: str(fd, "usageZone"),
    terms: str(fd, "terms"),
    status: oneOf(fd, "status", CONTRACT_STATUSES, "brouillon"),
    sharedWithParty,
    updatedAt: new Date(),
  };
  const [before] = id ? await db.select().from(schema.contracts).where(eq(schema.contracts.id, id)) : [];
  const contractId = await db.transaction(async (tx) => {
    let cid = id;
    if (id) await tx.update(schema.contracts).set(data).where(eq(schema.contracts.id, id));
    else {
      const number = await nextReference(tx, "contract");
      cid = (await tx.insert(schema.contracts).values({ ...data, number, createdBy: user.id }).returning({ id: schema.contracts.id }))[0].id;
    }
    if (file instanceof File && file.size > 0) {
      const fileId = await storeFile(tx, file, { entityType: "contract", entityId: cid!, uploadedBy: user.id });
      await tx.update(schema.contracts).set({ fileId }).where(eq(schema.contracts.id, cid!));
    }
    return cid!;
  });
  if (sharedWithParty && !before?.sharedWithParty && data.ownerId) {
    const [o] = await db.select().from(schema.owners).where(eq(schema.owners.id, data.ownerId));
    await notifyUser(db, o?.userId, "Un contrat est disponible", data.title, "/proprietaire/contrats");
    if (o?.email)
      await queueEmail(
        o.email,
        "Votre contrat SENTRAJET PREMIUM",
        emailLayout("Un contrat vous a été partagé", [`Bonjour ${o.fullName},`, `Le document « ${data.title} » est disponible dans votre espace propriétaire.`], {
          label: "Consulter",
          url: `${SITE_URL}/proprietaire/contrats`,
        }),
      );
  }
  await audit(user.id, id ? "contract.update" : "contract.create", "contract", contractId, { status: data.status, shared: sharedWithParty });
  revalidatePath("/admin/contrats");
  revalidatePath(`/admin/contrats/${contractId}`);
  return { ok: true, message: "Contrat enregistré.", redirectTo: id ? undefined : `/admin/contrats/${contractId}` };
});

export const addContractEvent = adminAction("contracts.manage", async (user, fd) => {
  const db = await getDb();
  const contractId = req(fd, "contractId", "Le contrat");
  const eventDate = dateOrNull(fd, "eventDate") ?? todayIso();
  const kind = oneOf(fd, "kind", CONTRACT_EVENT_KINDS, "note");
  const title = req(fd, "title", "L'intitulé");
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    const err = validateFile(file);
    if (err) throw new UserError(err, { cause: "file" });
  }
  await db.transaction(async (tx) => {
    const fileId = file instanceof File && file.size > 0 ? await storeFile(tx, file, { entityType: "contract", entityId: contractId, uploadedBy: user.id }) : null;
    await tx.insert(schema.contractEvents).values({ contractId, kind, eventDate, title, description: str(fd, "description"), fileId, createdBy: user.id });
  });
  await audit(user.id, "contract.event", "contract", contractId, { kind });
  revalidatePath(`/admin/contrats/${contractId}`);
  return { ok: true, message: "Étape ajoutée au suivi." };
});

/* ───────── Factures ───────── */

export const saveInvoice = adminAction("invoices.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const doc = parseDocument(fd);
  const customerId = req(fd, "customerId", "Le client");
  const data = { ...doc, customerId, dueAt: dateOrNull(fd, "dueAt"), notes: str(fd, "notes"), updatedAt: new Date() };
  if (id) {
    const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
    if (!inv) throw new UserError("Facture introuvable.");
    if (inv.status === "annulee") throw new UserError("Une facture annulée ne peut plus être modifiée.");
    const schedule = data.total === inv.total ? inv.schedule : [];
    if (inv.status === "brouillon") {
      await db.update(schema.invoices).set({ ...data, schedule }).where(eq(schema.invoices.id, id));
      await audit(user.id, "invoice.update", "invoice", id);
      revalidatePath(`/admin/factures/${id}`);
      return { ok: true, message: data.total !== inv.total && inv.schedule.length ? "Brouillon enregistré. Le total a changé : l'échéancier a été retiré, redéfinissez-le." : "Brouillon enregistré." };
    }
    const reason = str(fd, "reason");
    if (!reason) throw new UserError("Indiquez le motif de la modification (ex. « Remise de 10 % accordée par écrit le 01/12 »).", { cause: "reason" });
    if (inv.issuedAt) await assertPeriodOpen(db, inv.issuedAt);
    const paid = await invoicePaid(db, inv);
    if (data.total < paid) throw new UserError(`Le client a déjà réglé ${fcfa(paid)} : le nouveau total ne peut pas être inférieur.`, { cause: "items" });
    const revision = revisionOf(inv, user, reason);
    await db.transaction(async (tx) => {
      await tx.update(schema.invoices).set({ ...data, schedule, revisions: [...inv.revisions, revision] }).where(eq(schema.invoices.id, id));
      await syncInvoice(tx, id);
    });
    await audit(user.id, "invoice.revise", "invoice", id, { reason, before: inv.total, after: data.total });
    revalidateInvoice(id);
    return { ok: true, message: "Facture corrigée. Le PDF et le lien du client sont à jour ; renvoyez-la pour le prévenir." };
  }
  const quoteId = str(fd, "quoteId");
  const requestId = str(fd, "requestId");
  if (quoteId) {
    const [existing] = await db
      .select({ number: schema.invoices.number })
      .from(schema.invoices)
      .where(and(eq(schema.invoices.quoteId, quoteId), inArray(schema.invoices.status, [...ACTIVE_INVOICE])));
    if (existing) throw new UserError(`La facture ${existing.number} existe déjà pour ce devis.`);
  }
  const row = await db.transaction(async (tx) => {
    const [row] = await tx.insert(schema.invoices).values({ ...data, number: draftNumber(), quoteId, requestId, createdBy: user.id }).returning({ id: schema.invoices.id });
    await attachQuoteDeposits(tx, quoteId, row.id);
    return row;
  });
  await audit(user.id, "invoice.create", "invoice", row.id);
  redirect(`/admin/factures/${row.id}`);
});

/** Mentions et conditions : modifiables à tout moment, le PDF les reprend aussitôt. */
export const saveInvoiceNotes = adminAction("invoices.manage", async (user, fd) => {
  const id = req(fd, "id", "La facture");
  const db = await getDb();
  const done = await db.update(schema.invoices).set({ notes: str(fd, "notes"), updatedAt: new Date() }).where(eq(schema.invoices.id, id)).returning({ id: schema.invoices.id });
  if (!done.length) throw new UserError("Facture introuvable.");
  await audit(user.id, "invoice.notes", "invoice", id);
  revalidateInvoice(id);
  return { ok: true, message: "Mentions enregistrées : le PDF est à jour." };
});

/** Seul un brouillon se supprime : une facture émise garde son numéro et s'annule. */
export const deleteDraftInvoice = buttonAction("invoices.manage", async (user, fd) => {
  const id = req(fd, "id", "La facture");
  const db = await getDb();
  const [inv] = await db.delete(schema.invoices).where(and(eq(schema.invoices.id, id), eq(schema.invoices.status, "brouillon"))).returning({ number: schema.invoices.number, total: schema.invoices.total });
  if (!inv) throw new UserError("Seul un brouillon peut être supprimé. Une facture émise s'annule.");
  await audit(user.id, "invoice.delete", "invoice", id, inv);
  revalidateInvoice();
  redirect("/admin/factures");
});

export const issueInvoice = buttonAction("invoices.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
  if (!inv || inv.status !== "brouillon") throw new UserError("Seul un brouillon peut être émis.");
  if (inv.total <= 0) throw new UserError("Le montant de la facture doit être supérieur à zéro.");
  const issuedAt = todayIso();
  const dueAt = inv.dueAt ?? new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  await assertPeriodOpen(db, issuedAt);
  const number = await db.transaction(async (tx) => {
    const number = isDraftNumber(inv.number) ? await nextReference(tx, "invoice") : inv.number;
    await tx.update(schema.invoices).set({ number, status: "emise", issuedAt, dueAt, shareToken: inv.shareToken ?? newShareToken(), updatedAt: new Date() }).where(eq(schema.invoices.id, id));
    await syncInvoice(tx, id);
    return number;
  });
  const sent = await deliverInvoice(id, { email: fd.get("send") !== "0" });
  await audit(user.id, "invoice.issue", "invoice", id);
  revalidateInvoice(id);
  return { ok: true, message: sent.emailed ? `Facture ${number} émise et envoyée au client.` : `Facture ${number} émise. Le client n'a pas d'e-mail : partagez le lien depuis la fiche.` };
});

export const cancelInvoice = buttonAction("invoices.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id));
  if (!inv || inv.status === "annulee") throw new UserError("Facture introuvable ou déjà annulée.");
  if (inv.amountPaid > 0 || (inv.status !== "brouillon" && (await invoicePaid(db, inv)) > 0)) throw new UserError("Cette facture a reçu des paiements : elle ne peut pas être annulée.");
  if (inv.issuedAt) await assertPeriodOpen(db, inv.issuedAt);
  await db.update(schema.invoices).set({ status: "annulee", updatedAt: new Date() }).where(eq(schema.invoices.id, id));
  await audit(user.id, "invoice.cancel", "invoice", id);
  revalidateInvoice(id);
  return { ok: true, message: "Facture annulée." };
});

export const recordPayment = adminAction("invoices.manage", async (user, fd) => {
  const db = await getDb();
  const invoiceId = req(fd, "invoiceId", "La facture");
  const amount = int(fd, "amount");
  if (!amount || amount <= 0) throw new UserError("Montant invalide.", { cause: "amount" });
  const paidAt = dateOrNull(fd, "paidAt") ?? todayIso();
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const proof = readProof(fd, method, { required: false });
  await db.transaction(async (tx) => {
    const out = await recordIncoming(tx, { invoiceId, amount, method, reference: [proof.reference, proof.proofUrl].filter(Boolean).join(" · ") || null, paidAt, notes: str(fd, "notes"), userId: user.id });
    const fileId = await storeProofFile(tx, proof.file, "payment", out.paymentId, user.id);
    if (fileId) await tx.update(schema.payments).set({ proofFileId: fileId }).where(eq(schema.payments.id, out.paymentId));
  });
  await audit(user.id, "payment.record", "invoice", invoiceId, { amount, method });
  revalidateInvoice(invoiceId);
  return { ok: true, message: "Paiement enregistré. Le reçu est disponible." };
});

/* ───────── Reversements propriétaires & dépenses ───────── */

export const recordOwnerPayout = adminAction("finance.manage", async (user, fd) => {
  const db = await getDb();
  const ownerId = req(fd, "ownerId", "Le propriétaire");
  const amount = int(fd, "amount");
  if (!amount || amount <= 0) throw new UserError("Montant invalide.", { cause: "amount" });
  const paidAt = dateOrNull(fd, "paidAt") ?? todayIso();
  if (paidAt > todayIso()) throw new UserError("La date de paiement ne peut pas être future.", { cause: "paidAt" });
  await assertPeriodOpen(db, paidAt);
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const category = oneOf(fd, "category", OWNER_PAYOUT_CATEGORIES, "reversement");
  const proof = readProof(fd, method);
  const [o] = await db.select().from(schema.owners).where(eq(schema.owners.id, ownerId));
  if (!o) throw new UserError("Propriétaire introuvable.", { cause: "ownerId" });
  await db.transaction(async (tx) => {
    const [p] = await tx
      .insert(schema.payments)
      .values({
        direction: "decaissement",
        ownerId,
        contractId: str(fd, "contractId"),
        amount,
        method,
        reference: [proof.reference, proof.proofUrl].filter(Boolean).join(" · ") || null,
        paidAt,
        notes: str(fd, "notes"),
        category,
        createdBy: user.id,
      })
      .returning({ id: schema.payments.id });
    if (proof.file) {
      const fileId = await storeFile(tx, proof.file, { entityType: "payment", entityId: p.id, uploadedBy: user.id });
      await tx.insert(schema.documents).values({ fileId, entityType: "payment", entityId: p.id, docType: "facture", label: `Preuve : ${paymentCategoryLabel(category).toLowerCase()}`, status: "valide", uploadedBy: user.id });
      await tx.update(schema.payments).set({ proofFileId: fileId }).where(eq(schema.payments.id, p.id));
    }
  });
  await notifyUser(db, o.userId, `${paymentCategoryLabel(category)} enregistré${category === "avance" || category === "caution" ? "e" : ""}`, `${fcfa(amount)} le ${paidAt}`, "/proprietaire/paiements");
  await audit(user.id, "payout.record", "owner", ownerId, { amount, category });
  revalidatePath("/admin/finances");
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: `${paymentCategoryLabel(category)} enregistré${category === "avance" || category === "caution" ? "e" : ""} avec sa preuve. Le propriétaire le voit dans son espace.` };
});

/** Toute dépense part en validation N+1 et n'est comptée qu'une fois validée, avec sa preuve. */
export const saveExpense = adminAction("self.service", async (user, fd) => {
  const db = await getDb();
  const amountHt = int(fd, "amountHt");
  if (amountHt === null || amountHt <= 0) throw new UserError("Montant HT invalide.", { cause: "amountHt" });
  const taxAmount = int(fd, "taxAmount") ?? 0;
  if (taxAmount < 0) throw new UserError("TVA invalide.", { cause: "taxAmount" });
  const spentAt = dateOrNull(fd, "spentAt") ?? todayIso();
  if (spentAt > todayIso()) throw new UserError("La date de la dépense ne peut pas être future.", { cause: "spentAt" });
  await assertPeriodOpen(db, spentAt);
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const proof = readProof(fd, method);
  const isFinance = can(user.role, "finance.manage");
  const supplierId = isFinance ? str(fd, "supplierId") : null;
  const [supplierRow] = supplierId ? await db.select({ name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, supplierId)) : [];
  if (supplierId && !supplierRow) throw new UserError("Fournisseur introuvable.", { cause: "supplierId" });
  const me = await employeeOfUser(db, user.id);
  const category = isFinance ? oneOf(fd, "category", EXPENSE_CATEGORIES) : "note_de_frais";
  const label = req(fd, "label", "Le libellé");
  const result = await db.transaction(async (tx) => {
    const [e] = await tx
      .insert(schema.expenses)
      .values({
        category,
        vehicleId: str(fd, "vehicleId"),
        label,
        amountHt,
        taxAmount,
        amountTtc: amountHt + taxAmount,
        spentAt,
        supplier: supplierRow?.name ?? str(fd, "supplier"),
        supplierId: supplierRow ? supplierId : null,
        employeeId: isFinance ? str(fd, "employeeId") : (me?.id ?? null),
        paymentMethod: method,
        paymentReference: proof.reference,
        proofUrl: proof.proofUrl,
        status: "a_valider",
        notes: str(fd, "notes"),
        createdBy: user.id,
      })
      .returning({ id: schema.expenses.id });
    if (proof.file) await storeExpenseProof(tx, e.id, proof.file, user.id);
    return openApproval(tx, { kind: "expense", entityId: e.id, title: label, amount: amountHt + taxAmount, requester: user });
  });
  await audit(user.id, "expense.create", "expense", null, { label, auto: result.autoApproved });
  revalidatePath("/admin/finances");
  revalidatePath("/admin/comptabilite");
  revalidatePath("/admin/moi");
  revalidatePath("/chauffeur/dossier");
  return { ok: true, message: result.autoApproved ? "Dépense enregistrée et validée." : `Dépense enregistrée, en attente de validation par ${result.approverLabel}.` };
});

/** Ajoute la preuve manquante d'une dépense ancienne et la remet dans le circuit de validation. */
export const attachExpenseProof = adminAction("finance.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "La dépense");
  const [e] = await db.select().from(schema.expenses).where(eq(schema.expenses.id, id));
  if (!e) throw new UserError("Dépense introuvable.");
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const proof = readProof(fd, method);
  await db.transaction(async (tx) => {
    if (proof.file) await storeExpenseProof(tx, id, proof.file, user.id);
    await tx
      .update(schema.expenses)
      .set({ paymentMethod: method, paymentReference: proof.reference ?? e.paymentReference, proofUrl: proof.proofUrl ?? e.proofUrl, status: e.status === "validee" ? "validee" : "a_valider" })
      .where(eq(schema.expenses.id, id));
    if (e.status !== "validee") await openApproval(tx, { kind: "expense", entityId: id, title: e.label, amount: e.amountTtc, requester: user });
  });
  await audit(user.id, "expense.proof", "expense", id);
  revalidatePath("/admin/finances");
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: "Justificatif ajouté." };
});

export const deleteExpense = buttonAction("finance.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [e] = await db.select({ status: schema.expenses.status }).from(schema.expenses).where(eq(schema.expenses.id, id));
  if (!e) return { ok: false, message: "Dépense introuvable." };
  if (e.status === "validee") return { ok: false, message: "Une dépense validée reste au journal pour la traçabilité : elle ne peut pas être supprimée." };
  await db.delete(schema.expenses).where(eq(schema.expenses.id, id));
  await db.delete(schema.approvals).where(and(eq(schema.approvals.kind, "expense"), eq(schema.approvals.entityId, id), eq(schema.approvals.status, "en_attente")));
  await audit(user.id, "expense.delete", "expense", id);
  revalidatePath("/admin/finances");
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: "Dépense supprimée." };
});
