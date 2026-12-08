"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit, notifyStaff, notifyUser, queueEmail } from "../core";
import { emailLayout } from "../email";
import { getSettings } from "../settings";
import { readProof } from "../proof";
import { myCustomerIds } from "../queries/client";
import { adminAction, buttonAction, dateOrNull, int, oneOf, req, roleAction, str, UserError } from "../admin/util";
import { OPEN_REQUEST, clientDocHref, customerUser, dueOf, recordIncoming, storeProofFile, supersedeOpenRequests, type DocRef } from "../payments";
import { PAYMENT_METHODS, paymentRequestKindLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { SITE_URL } from "@/lib/site";
import { can } from "@/lib/permissions";
import type { Role } from "@/lib/domain";

const todayIso = () => new Date().toISOString().slice(0, 10);

/** Le commercial demande sur un devis ou une facture ; le financier sur une facture. */
function assertCanRequest(role: Role, ref: { invoiceId?: string | null }) {
  if (can(role, "quotes.manage") || (ref.invoiceId && can(role, "invoices.manage"))) return;
  throw new UserError("Vous n'avez pas le droit de demander un paiement sur ce document.");
}

function refOf(fd: FormData): DocRef {
  const invoiceId = str(fd, "invoiceId");
  const quoteId = str(fd, "quoteId");
  if (!invoiceId && !quoteId) throw new UserError("Document introuvable.");
  return invoiceId ? { invoiceId } : { quoteId };
}

function refresh(ref: { quoteId?: string | null; invoiceId?: string | null; customerId?: string | null }) {
  if (ref.quoteId) revalidatePath(`/admin/devis/${ref.quoteId}`);
  if (ref.invoiceId) revalidatePath(`/admin/factures/${ref.invoiceId}`);
  if (ref.customerId) revalidatePath(`/admin/clients/${ref.customerId}`);
  revalidatePath("/admin/a-traiter");
  revalidatePath("/admin/comptabilite");
  revalidatePath("/espace", "layout");
}

/**
 * Demande de paiement : le montant proposé suit le dossier (acompte non couvert, échéance, solde).
 * Le client est prévenu dans son espace et par e-mail, avec le lien de paiement Wave.
 */
export const requestPayment = adminAction("dashboard.view", async (user, fd) => {
  const ref = refOf(fd);
  assertCanRequest(user.role, ref);
  const db = await getDb();
  const due = await dueOf(db, ref);
  if (!due) throw new UserError("Rien à régler pour le moment sur ce document : il est soldé, ou le devis n'est pas encore accepté et aucun acompte n'est demandé.");
  const amount = int(fd, "amount") ?? due.amount;
  if (amount <= 0 || amount > due.rest) throw new UserError(`Le montant demandé doit être compris entre 1 et ${fcfa(due.rest)} (reste à payer).`, { cause: "amount" });
  const kind = amount === due.rest && due.kind !== "acompte" ? "solde" : due.kind;
  const message = str(fd, "message")?.slice(0, 600) ?? null;
  const docRef = due.doc === "facture" ? { invoiceId: due.id } : { quoteId: due.id };
  const c = await customerUser(db, due.customerId);
  await db.transaction(async (tx) => {
    await supersedeOpenRequests(tx, docRef);
    await tx.insert(schema.paymentRequests).values({ ...docRef, customerId: due.customerId, kind, amount, message, requestedBy: user.id });
    await notifyUser(tx, c?.userId, `${paymentRequestKindLabel(kind)} à régler : ${fcfa(amount)}`, `${due.doc === "facture" ? "Facture" : "Devis"} ${due.number}`, clientDocHref(docRef));
  });
  const settings = await getSettings();
  if (c?.email)
    await queueEmail(
      c.email,
      `${paymentRequestKindLabel(kind)} à régler — ${due.doc === "facture" ? "facture" : "devis"} ${due.number}`,
      emailLayout(`${paymentRequestKindLabel(kind)} à régler : ${fcfa(amount)}`, [
        `Bonjour ${c.fullName},`,
        `Merci de régler ${kind === "acompte" ? "l'acompte" : kind === "echeance" ? "l'échéance" : "le solde"} de ${fcfa(amount)} pour ${due.doc === "facture" ? "la facture" : "le devis"} ${due.number}.`,
        ...(message ? [message] : []),
        ...(settings.finance.waveLink ? [`Paiement Wave : ${settings.finance.waveLink}`] : []),
        c.userId ? "Après votre paiement, déclarez-le depuis votre espace client en joignant la capture ou le reçu : notre équipe le confirme et votre reçu est aussitôt disponible." : "Après votre paiement, envoyez-nous la capture ou le reçu en réponse à ce message.",
      ], c.userId ? { label: "Voir et déclarer mon paiement", url: `${SITE_URL}${clientDocHref(docRef)}` } : undefined),
    );
  await audit(user.id, "payment_request.create", due.doc === "facture" ? "invoice" : "quote", due.id, { kind, amount });
  refresh({ ...docRef, customerId: due.customerId });
  return { ok: true, message: `${paymentRequestKindLabel(kind)} de ${fcfa(amount)} demandé${kind === "echeance" ? "e" : ""} au client${c?.userId ? " dans son espace" : ""}${c?.email ? " et par e-mail" : ""}. Envoyez aussi le lien Wave par WhatsApp si besoin.` };
});

export const cancelPaymentRequest = buttonAction("dashboard.view", async (user, fd) => {
  const id = req(fd, "id", "La demande");
  const db = await getDb();
  const [cur] = await db.select({ invoiceId: schema.paymentRequests.invoiceId }).from(schema.paymentRequests).where(eq(schema.paymentRequests.id, id));
  if (!cur) throw new UserError("Demande introuvable.");
  assertCanRequest(user.role, cur);
  const [r] = await db.update(schema.paymentRequests).set({ status: "annulee", decidedBy: user.id, decidedAt: new Date() }).where(and(eq(schema.paymentRequests.id, id), eq(schema.paymentRequests.status, "demandee"))).returning();
  if (!r) throw new UserError("Cette demande n'est plus en attente.");
  await audit(user.id, "payment_request.cancel", "payment_request", id);
  refresh(r);
  return { ok: true, message: "Demande retirée." };
});

/** Le client a payé : l'équipe financière vérifie la réception puis confirme, ce qui crée l'encaissement. */
export const confirmPaymentRequest = adminAction("invoices.manage", async (user, fd) => {
  const id = req(fd, "id", "La déclaration");
  const db = await getDb();
  const [r] = await db.select().from(schema.paymentRequests).where(eq(schema.paymentRequests.id, id));
  if (!r || r.status !== "declaree") throw new UserError("Cette déclaration a déjà été traitée.");
  const amount = int(fd, "amount") ?? r.declaredAmount ?? r.amount;
  const paidAt = dateOrNull(fd, "paidAt") ?? r.paidOn ?? todayIso();
  const result = await db.transaction(async (tx) => {
    const out = await recordIncoming(tx, {
      quoteId: r.quoteId,
      invoiceId: r.invoiceId,
      amount,
      method: r.method ?? "wave",
      reference: r.transactionRef,
      paidAt,
      proofFileId: r.proofFileId,
      notes: `Déclaré par le client le ${fdate(r.declaredAt)}, confirmé par ${user.fullName}`,
      userId: user.id,
    });
    const done = await tx
      .update(schema.paymentRequests)
      .set({ status: "confirmee", paymentId: out.paymentId, decidedBy: user.id, decidedAt: new Date(), decisionNote: str(fd, "note") })
      .where(and(eq(schema.paymentRequests.id, id), eq(schema.paymentRequests.status, "declaree")))
      .returning({ id: schema.paymentRequests.id });
    if (!done.length) throw new UserError("Cette déclaration vient d'être traitée : rechargez la page.");
    const c = await customerUser(tx, r.customerId);
    await notifyUser(tx, c?.userId, `Paiement reçu : ${fcfa(amount)}`, out.rest > 0 ? `Merci. Reste à payer : ${fcfa(out.rest)}. Votre reçu est disponible.` : "Merci, votre dossier est soldé. Votre reçu est disponible.", clientDocHref(r));
    return out;
  });
  await audit(user.id, "payment_request.confirm", "payment_request", id, { amount, paymentId: result.paymentId });
  refresh({ quoteId: r.quoteId ?? result.quoteId, invoiceId: r.invoiceId ?? result.invoiceId, customerId: r.customerId });
  return { ok: true, message: `Paiement de ${fcfa(amount)} confirmé et encaissé. Le client voit son reçu${result.rest > 0 ? `, il reste ${fcfa(result.rest)} à régler` : " et le dossier est soldé"}.` };
});

export const rejectPaymentRequest = adminAction("invoices.manage", async (user, fd) => {
  const id = req(fd, "id", "La déclaration");
  const note = req(fd, "note", "Le motif");
  const db = await getDb();
  const [r] = await db
    .update(schema.paymentRequests)
    .set({ status: "rejetee", decidedBy: user.id, decidedAt: new Date(), decisionNote: note.slice(0, 500) })
    .where(and(eq(schema.paymentRequests.id, id), eq(schema.paymentRequests.status, "declaree")))
    .returning();
  if (!r) throw new UserError("Cette déclaration a déjà été traitée.");
  const c = await customerUser(db, r.customerId);
  await notifyUser(db, c?.userId, "Paiement non retrouvé", note, clientDocHref(r));
  await audit(user.id, "payment_request.reject", "payment_request", id, { note });
  refresh(r);
  return { ok: true, message: "Déclaration rejetée : le client voit le motif dans son espace." };
});

/* ───────── Espace client ───────── */

/** Le client déclare avoir payé, avec la preuve (capture Wave, reçu, référence de virement). */
export const declarePayment = roleAction(["client"], async (user, fd) => {
  const ref = refOf(fd);
  const db = await getDb();
  const ids = await myCustomerIds(user.id);
  const due = await dueOf(db, ref, { full: true });
  if (!due || !due.customerId || !ids.includes(due.customerId)) throw new UserError("Aucun montant n'est à régler sur ce document.");
  const amount = int(fd, "amount");
  if (!amount || amount <= 0 || amount > due.rest) throw new UserError(`Indiquez le montant payé (au plus ${fcfa(due.rest)}).`, { cause: "amount" });
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const paidOn = dateOrNull(fd, "paidOn") ?? todayIso();
  if (paidOn > todayIso()) throw new UserError("La date de paiement ne peut pas être future.", { cause: "paidOn" });
  const proof = readProof(fd, method);
  const kind = amount >= due.rest ? "solde" : ((await dueOf(db, ref))?.kind ?? due.kind);
  const docRef = due.doc === "facture" ? { invoiceId: due.id } : { quoteId: due.id };
  const docCond = due.doc === "facture" ? eq(schema.paymentRequests.invoiceId, due.id) : eq(schema.paymentRequests.quoteId, due.id);
  await db.transaction(async (tx) => {
    const [pending] = await tx.select({ id: schema.paymentRequests.id }).from(schema.paymentRequests).where(and(docCond, eq(schema.paymentRequests.status, "declaree"))).limit(1);
    if (pending) throw new UserError("Un paiement déclaré est déjà en cours de vérification : notre équipe vous répond rapidement.");
    const [open] = await tx.select().from(schema.paymentRequests).where(and(docCond, inArray(schema.paymentRequests.status, [...OPEN_REQUEST]))).limit(1);
    const declared = { status: "declaree", declaredAt: new Date(), declaredBy: user.id, declaredAmount: amount, method, transactionRef: [proof.reference, proof.proofUrl].filter(Boolean).join(" · ") || null, paidOn };
    const [row] = open
      ? await tx.update(schema.paymentRequests).set({ ...declared, kind: open.kind === "solde" ? "solde" : kind }).where(eq(schema.paymentRequests.id, open.id)).returning({ id: schema.paymentRequests.id })
      : await tx.insert(schema.paymentRequests).values({ ...docRef, customerId: due.customerId, kind, amount, ...declared }).returning({ id: schema.paymentRequests.id });
    const fileId = await storeProofFile(tx, proof.file, "payment_request", row.id, user.id);
    if (fileId) await tx.update(schema.paymentRequests).set({ proofFileId: fileId }).where(eq(schema.paymentRequests.id, row.id));
    await notifyStaff(tx, "invoices.manage", `Paiement déclaré : ${fcfa(amount)}`, `${user.fullName} · ${due.doc} ${due.number} — à vérifier puis confirmer`, due.doc === "facture" ? `/admin/factures/${due.id}` : `/admin/devis/${due.id}`);
  });
  await audit(user.id, "payment_request.declare", due.doc === "facture" ? "invoice" : "quote", due.id, { amount, method });
  refresh({ ...docRef, customerId: due.customerId });
  return { ok: true, message: "Merci ! Votre paiement est déclaré : notre équipe vérifie la réception et votre reçu sera disponible ici." };
});
