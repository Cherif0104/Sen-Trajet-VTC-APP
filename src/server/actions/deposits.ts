"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit } from "../core";
import { assertPeriodOpen } from "../accounting";
import { adminAction, buttonAction, dateOrNull, int, oneOf, req, str, UserError } from "../admin/util";
import { depositOf, parseDepositInput, quoteDepositsReceived } from "../deposits";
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
  if (paidAt > todayIso()) throw new UserError("La date de versement ne peut pas être future.", { cause: "paidAt" });
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const db = await getDb();
  await assertPeriodOpen(db, paidAt);
  await db.transaction(async (tx) => {
    const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId));
    if (!q) throw new UserError("Devis introuvable.");
    if (q.status === "refuse" || q.status === "expire") throw new UserError("Ce devis est refusé ou expiré : dupliquez-le avant d'enregistrer un acompte.");
    const [inv] = await tx
      .select({ number: schema.invoices.number })
      .from(schema.invoices)
      .where(and(eq(schema.invoices.quoteId, quoteId), ne(schema.invoices.status, "annulee")))
      .limit(1);
    if (inv) throw new UserError(`La facture ${inv.number} existe déjà : enregistrez le versement sur la facture.`);
    const received = await quoteDepositsReceived(tx, quoteId);
    if (received + amount > q.total) throw new UserError(`Le total des acomptes dépasserait le montant du devis : il reste ${fcfa(Math.max(q.total - received, 0))}.`, { cause: "amount" });
    await tx.insert(schema.payments).values({ direction: "encaissement", quoteId, amount, method, reference: str(fd, "reference"), paidAt, notes: str(fd, "notes") ?? `Acompte sur devis ${q.number}`, createdBy: user.id });
  });
  await audit(user.id, "quote.deposit_received", "quote", quoteId, { amount, method });
  refresh(quoteId);
  return { ok: true, message: "Acompte enregistré. Il sera déduit de la facture." };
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
