"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { assertPeriodOpen } from "@/server/accounting";
import { getDb, schema } from "../db";
import { audit, notifyUser } from "../core";
import { storeFile } from "../files";
import { readProof } from "../proof";
import { getSettings } from "../settings";
import { adminAction, buttonAction, dateOrNull, int, oneOf, req, str, UserError } from "../admin/util";
import { OWNER_PAYOUT_CATEGORIES, PAYMENT_METHODS, paymentCategoryLabel } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { payoutBreakdown, payoutRates } from "@/lib/payouts";

const todayIso = () => new Date().toISOString().slice(0, 10);

function refresh(ownerId: string | null) {
  if (ownerId) revalidatePath(`/admin/proprietaires/${ownerId}`);
  revalidatePath("/admin/finances");
  revalidatePath("/admin/comptabilite");
  revalidatePath("/proprietaire/paiements");
}

function rate(fd: FormData, key: string, fallback: number) {
  const v = int(fd, key);
  if (v === null) return fallback;
  if (v < 0 || v > 100) throw new UserError("Taux compris entre 0 et 100 %.", { cause: key });
  return v;
}

/**
 * Avance, reversement, traite, commission ou caution versés à un propriétaire partenaire. Le montant saisi est
 * le montant convenu ; la TVA et la retenue suivent les paramètres (ou les taux du partenaire) et restent modifiables.
 */
export const savePartnerPayment = adminAction("finance.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const [existing] = id ? await db.select().from(schema.payments).where(and(eq(schema.payments.id, id), eq(schema.payments.direction, "decaissement"))) : [];
  if (id && !existing?.ownerId) throw new UserError("Paiement introuvable.");
  const ownerId = existing?.ownerId ?? req(fd, "ownerId", "Le propriétaire");
  const [o] = await db.select().from(schema.owners).where(eq(schema.owners.id, ownerId));
  if (!o) throw new UserError("Propriétaire introuvable.", { cause: "ownerId" });

  const base = int(fd, "amount");
  if (!base || base <= 0) throw new UserError("Montant invalide.", { cause: "amount" });
  const paidAt = dateOrNull(fd, "paidAt") ?? todayIso();
  if (paidAt > todayIso()) throw new UserError("La date de paiement ne peut pas être future.", { cause: "paidAt" });
  await assertPeriodOpen(db, paidAt);
  if (existing && existing.paidAt !== paidAt) await assertPeriodOpen(db, existing.paidAt);
  const category = oneOf(fd, "category", OWNER_PAYOUT_CATEGORIES, "reversement");
  const defaults = payoutRates(category, (await getSettings()).payouts, o);
  const rates = category === "caution" ? defaults : { vatRate: rate(fd, "vatRate", defaults.vatRate), withholdingPct: rate(fd, "withholdingPct", defaults.withholdingPct) };
  const b = payoutBreakdown(base, rates);
  if (b.net <= 0) throw new UserError("La retenue dépasse le montant versé.", { cause: "withholdingPct" });
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const hadProof = !!(existing?.proofFileId || existing?.reference);
  const proof = readProof(fd, method, { required: !hadProof });
  const contractId = str(fd, "contractId");
  if (contractId) {
    const [c] = await db.select({ ownerId: schema.contracts.ownerId }).from(schema.contracts).where(eq(schema.contracts.id, contractId));
    if (c?.ownerId !== ownerId) throw new UserError("Ce contrat ne concerne pas ce propriétaire.", { cause: "contractId" });
  }
  const values = {
    contractId,
    amount: b.net,
    baseAmount: base,
    taxAmount: b.vat,
    withholdingAmount: b.withholding,
    method,
    reference: [proof.reference, proof.proofUrl].filter(Boolean).join(" · ") || existing?.reference || null,
    paidAt,
    notes: str(fd, "notes"),
    category,
  };
  const label = paymentCategoryLabel(category);
  const paymentId = await db.transaction(async (tx) => {
    const [p] = existing
      ? await tx.update(schema.payments).set(values).where(eq(schema.payments.id, existing.id)).returning({ id: schema.payments.id })
      : await tx
          .insert(schema.payments)
          .values({ ...values, direction: "decaissement", ownerId, createdBy: user.id })
          .returning({ id: schema.payments.id });
    if (proof.file) {
      const fileId = await storeFile(tx, proof.file, { entityType: "payment", entityId: p.id, uploadedBy: user.id });
      await tx.insert(schema.documents).values({ fileId, entityType: "payment", entityId: p.id, docType: "facture", label: `Preuve : ${label.toLowerCase()}`, status: "valide", uploadedBy: user.id });
      await tx.update(schema.payments).set({ proofFileId: fileId }).where(eq(schema.payments.id, p.id));
    }
    return p.id;
  });
  if (existing) {
    await audit(user.id, "payout.update", "owner", ownerId, { payment: paymentId, before: { amount: existing.amount, paidAt: existing.paidAt, category: existing.category }, after: { amount: b.net, paidAt, category } });
  } else {
    await notifyUser(db, o.userId, `${label} enregistré`, `${fcfa(b.net)} le ${paidAt}`, "/proprietaire/paiements");
    await audit(user.id, "payout.record", "owner", ownerId, { amount: b.net, base, vat: b.vat, withholding: b.withholding, category });
  }
  refresh(ownerId);
  return { ok: true, message: existing ? "Paiement modifié." : `${label} de ${fcfa(b.net)} enregistré. Envoyez la confirmation au partenaire par WhatsApp depuis la liste.` };
});

export const deletePartnerPayment = buttonAction("finance.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [p] = await db.select().from(schema.payments).where(and(eq(schema.payments.id, id), eq(schema.payments.direction, "decaissement")));
  if (!p?.ownerId) throw new UserError("Paiement introuvable.");
  await assertPeriodOpen(db, p.paidAt);
  await db.transaction(async (tx) => {
    await tx.delete(schema.documents).where(and(eq(schema.documents.entityType, "payment"), eq(schema.documents.entityId, p.id)));
    await tx.update(schema.payables).set({ status: "a_payer", paidAt: null, method: null, paymentId: null, withholdingAmount: 0 }).where(eq(schema.payables.paymentId, p.id));
    await tx.delete(schema.payments).where(eq(schema.payments.id, p.id));
  });
  await audit(user.id, "payout.delete", "owner", p.ownerId, { amount: p.amount, paidAt: p.paidAt, category: p.category, reference: p.reference });
  refresh(p.ownerId);
  if (p.contractId) revalidatePath(`/admin/contrats/${p.contractId}`);
  return { ok: true, message: "Paiement supprimé." };
});
