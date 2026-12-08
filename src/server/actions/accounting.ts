"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, lte } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { audit } from "@/server/core";
import { assertPeriodOpen, liveEntriesOfMonth } from "@/server/accounting";
import { UserError, adminAction, buttonAction, dateOrNull, int, req } from "@/server/admin/util";
import { isBalanced } from "@/lib/accounting";
import { OPENING_ACCOUNTS, accountLabel } from "@/lib/syscohada";

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const lastDay = (period: string) => new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).toISOString().slice(0, 10);

export const closeMonth = buttonAction("accounting.manage", async (user, fd) => {
  const period = req(fd, "period", "Le mois");
  if (!PERIOD.test(period)) throw new UserError("Mois invalide.");
  if (period >= new Date().toISOString().slice(0, 7)) throw new UserError("Seul un mois terminé peut être clôturé.");
  const db = await getDb();
  const [pending] = await db
    .select({ id: schema.expenses.id })
    .from(schema.expenses)
    .where(and(eq(schema.expenses.status, "a_valider"), gte(schema.expenses.spentAt, `${period}-01`), lte(schema.expenses.spentAt, lastDay(period))))
    .limit(1);
  if (pending) throw new UserError("Des dépenses de ce mois attendent encore leur validation : traitez-les avant de clôturer.");
  await db.transaction(async (tx) => {
    const [exists] = await tx.select({ id: schema.accountingClosures.id }).from(schema.accountingClosures).where(eq(schema.accountingClosures.period, period));
    if (exists) throw new UserError("Ce mois est déjà clôturé.");
    const entries = await liveEntriesOfMonth(tx, period);
    const totals = isBalanced(entries.filter((e) => e.journal !== "AN"));
    if (totals.gap) throw new UserError("Écritures déséquilibrées : clôture impossible.");
    await tx.insert(schema.accountingClosures).values({ period, snapshot: { entries, totals }, closedBy: user.id });
  });
  await audit(user.id, "accounting.close", "accounting", period, {});
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: `Mois ${period} clôturé : écritures figées.` };
});

export const reopenMonth = buttonAction("accounting.manage", async (user, fd) => {
  const period = req(fd, "period", "Le mois");
  const db = await getDb();
  const [c] = await db.delete(schema.accountingClosures).where(eq(schema.accountingClosures.period, period)).returning({ id: schema.accountingClosures.id });
  if (!c) throw new UserError("Ce mois n'est pas clôturé.");
  await audit(user.id, "accounting.reopen", "accounting", period, {});
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: `Mois ${period} rouvert. Cette réouverture est tracée dans le journal d'audit.` };
});

export const addOpening = adminAction("accounting.manage", async (user, fd) => {
  const accountCode = req(fd, "accountCode", "Le compte");
  if (!(OPENING_ACCOUNTS as string[]).includes(accountCode)) throw new UserError("Compte non proposé pour un solde d'ouverture.", { cause: "accountCode" });
  const amount = int(fd, "amount");
  if (!amount || amount <= 0) throw new UserError("Montant invalide.", { cause: "amount" });
  const side = req(fd, "side", "Le sens");
  const entryDate = dateOrNull(fd, "entryDate");
  if (!entryDate) throw new UserError("Date requise.", { cause: "entryDate" });
  const db = await getDb();
  await assertPeriodOpen(db, entryDate);
  await db.insert(schema.accountingOpenings).values({
    accountCode,
    label: (fd.get("label") as string | null)?.trim() || `Solde d'ouverture — ${accountLabel(accountCode)}`,
    debit: side === "debit" ? amount : 0,
    credit: side === "credit" ? amount : 0,
    entryDate,
    createdBy: user.id,
  });
  await audit(user.id, "accounting.opening", "accounting", accountCode, { amount, side });
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: "Solde d'ouverture enregistré." };
});

export const deleteOpening = buttonAction("accounting.manage", async (user, fd) => {
  const id = req(fd, "id", "La ligne");
  const db = await getDb();
  const [o] = await db.select({ entryDate: schema.accountingOpenings.entryDate }).from(schema.accountingOpenings).where(eq(schema.accountingOpenings.id, id));
  if (!o) throw new UserError("Ligne introuvable.");
  await assertPeriodOpen(db, o.entryDate);
  await db.delete(schema.accountingOpenings).where(eq(schema.accountingOpenings.id, id));
  await audit(user.id, "accounting.opening.delete", "accounting", id, {});
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: "Ligne supprimée." };
});
