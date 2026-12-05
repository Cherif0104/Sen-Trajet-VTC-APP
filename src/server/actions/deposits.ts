"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit } from "../core";
import { assertPeriodOpen } from "../accounting";
import { adminAction, buttonAction, dateOrNull, int, oneOf, req, str, UserError } from "../admin/util";
import { depositOf, parseDepositInput } from "../deposits";
import { readProof } from "../proof";
import { recordIncoming, storeProofFile } from "../payments";
import { PAYMENT_METHODS } from "@/lib/domain";
import { fcfa } from "@/lib/format";

const todayIso = () => new Date().toISOString().slice(0, 10);

function refresh(quoteId: string) {
  revalidatePath(`/admin/devis/${quoteId}`);
  revalidatePath("/admin/comptabilite");
  revalidatePath("/espace", "layout");
}

/** Acompte demandé : une condition du devis, modifiable à tout moment comme les autres. */
export const saveQuoteDeposit = adminAction("quotes.manage", async (user, fd) => {
  const id = req(fd, "id", "Le devis");
  const db = await getDb();
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, id));
  if (!q) throw new UserError("Devis introuvable.");
  const input = parseDepositInput(fd);
  const deposit = depositOf(q.total, input);
  if (deposit.amount > q.total) throw new UserError(`L'acompte ne peut pas dépasser le total du devis (${fcfa(q.total)}).`, { cause: "depositValue" });
  await db.update(schema.quotes).set({ depositPct: deposit.pct, depositAmount: deposit.amount, updatedAt: new Date() }).where(eq(schema.quotes.id, id));
  await audit(user.id, "quote.deposit", "quote", id, deposit);
  refresh(id);
  return { ok: true, message: deposit.amount ? `Acompte demandé : ${fcfa(deposit.amount)}. Le PDF est à jour.` : "Aucun acompte demandé sur ce devis." };
});

/** Acompte reçu avant la facture : un vrai encaissement, rattaché à la facture dès qu'elle est créée. */
export const recordQuoteDeposit = adminAction("invoices.manage", async (user, fd) => {
  const quoteId = req(fd, "quoteId", "Le devis");
  const amount = int(fd, "amount");
  if (!amount || amount <= 0) throw new UserError("Montant invalide.", { cause: "amount" });
  const paidAt = dateOrNull(fd, "paidAt") ?? todayIso();
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const proof = readProof(fd, method, { required: false });
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [inv] = await tx
      .select({ number: schema.invoices.number })
      .from(schema.invoices)
      .where(and(eq(schema.invoices.quoteId, quoteId), ne(schema.invoices.status, "annulee")))
      .limit(1);
    if (inv) throw new UserError(`La facture ${inv.number} existe déjà : enregistrez le versement sur la facture.`);
    const out = await recordIncoming(tx, { quoteId, amount, method, reference: [proof.reference, proof.proofUrl].filter(Boolean).join(" · ") || null, paidAt, notes: str(fd, "notes"), userId: user.id });
    const fileId = await storeProofFile(tx, proof.file, "payment", out.paymentId, user.id);
    if (fileId) await tx.update(schema.payments).set({ proofFileId: fileId }).where(eq(schema.payments.id, out.paymentId));
  });
  await audit(user.id, "quote.deposit_received", "quote", quoteId, { amount, method });
  refresh(quoteId);
  return { ok: true, message: "Acompte enregistré. Il sera déduit de la facture et le reçu est disponible." };
});

export const deleteQuoteDeposit = buttonAction("invoices.manage", async (user, fd) => {
  const id = String(fd.get("id"));
  const db = await getDb();
  const [p] = await db.select().from(schema.payments).where(eq(schema.payments.id, id));
  if (!p || !p.quoteId) throw new UserError("Acompte introuvable.");
  if (p.invoiceId) throw new UserError("Cet acompte est déjà reporté sur la facture : corrigez-le depuis la facture.");
  await assertPeriodOpen(db, p.paidAt);
  await db.delete(schema.payments).where(eq(schema.payments.id, id));
  await audit(user.id, "quote.deposit_delete", "quote", p.quoteId, { amount: p.amount });
  refresh(p.quoteId);
  return { ok: true, message: "Acompte supprimé." };
});
