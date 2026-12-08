"use server";

import { autoInvoiceMessage, autoInvoiceMission, revalidateInvoice, syncMissionInvoices, type AutoInvoiceResult } from "@/server/billing";
import { assertPeriodOpen } from "@/server/accounting";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit, notifyStaff } from "../core";
import { adminAction, buttonAction, dateOrNull, int, oneOf, req, str, UserError } from "../admin/util";
import { openApproval } from "../approvals";
import { readProof, storeExpenseProof } from "../proof";
import { assertOpen, bumpVehicleMileage, missionForActor } from "../missions";
import { EXPENSE_CATEGORIES, MISSION_EXPENSE_CATEGORIES, PAYMENT_METHODS, REVENUE_KINDS, expenseCategoryLabel } from "@/lib/domain";
import { fcfa } from "@/lib/format";

const todayIso = () => new Date().toISOString().slice(0, 10);
const MISSION_EXPENSE_OPTIONS = EXPENSE_CATEGORIES.filter((c) => (MISSION_EXPENSE_CATEGORIES as readonly string[]).includes(c.value));

function refresh(missionId: string) {
  revalidatePath(`/admin/missions/${missionId}`);
  revalidatePath(`/chauffeur/missions/${missionId}`);
  revalidatePath("/admin/missions");
  revalidatePath("/chauffeur");
}

export const addMissionRevenue = adminAction("self.service", async (user, fd) => {
  const db = await getDb();
  const { mission } = await missionForActor(db, user, req(fd, "missionId", "La mission"));
  assertOpen(mission);
  const kind = oneOf(fd, "kind", REVENUE_KINDS);
  const quantity = int(fd, "quantity") ?? 1;
  const unitPrice = int(fd, "unitPrice");
  if (quantity <= 0) throw new UserError("Quantité invalide.", { cause: "quantity" });
  if (unitPrice === null || unitPrice <= 0) throw new UserError("Indiquez le prix unitaire.", { cause: "unitPrice" });
  const method = oneOf(fd, "method", PAYMENT_METHODS, "especes");
  const reference = str(fd, "paymentReference");
  if (method !== "especes" && !reference) throw new UserError("Paiement électronique : indiquez la référence de la transaction.", { cause: "paymentReference" });
  const amount = quantity * unitPrice;
  await assertPeriodOpen(db, new Date().toISOString().slice(0, 10));
  await db.insert(schema.missionRevenues).values({
    missionId: mission.id,
    kind,
    label: str(fd, "label"),
    quantity,
    unitPrice,
    amount,
    paymentMethod: method,
    paymentReference: reference,
    collectedBy: str(fd, "collectedBy") ?? user.fullName,
    createdBy: user.id,
  });
  await syncMissionInvoices(db, mission.id);
  await audit(user.id, "mission.revenue_add", "mission", mission.id, { kind, amount });
  refresh(mission.id);
  return { ok: true, message: `Recette de ${fcfa(amount)} enregistrée.` };
});

export const deleteMissionRevenue = buttonAction("self.service", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id") ?? "");
  const [r] = await db.select().from(schema.missionRevenues).where(eq(schema.missionRevenues.id, id)).limit(1);
  if (!r) return { ok: false, message: "Recette introuvable." };
  const { mission, isManager } = await missionForActor(db, user, r.missionId);
  assertOpen(mission);
  if (!isManager && r.createdBy !== user.id) return { ok: false, message: "Seul l'auteur ou un responsable peut supprimer cette recette." };
  await assertPeriodOpen(db, r.receivedAt.toISOString().slice(0, 10));
  await db.delete(schema.missionRevenues).where(eq(schema.missionRevenues.id, id));
  await audit(user.id, "mission.revenue_delete", "mission", mission.id, { kind: r.kind, amount: r.amount });
  refresh(mission.id);
});

/**
 * Toute sortie d'argent laisse une trace. Avec une pièce ou une référence, la dépense part en
 * validation N+1 ; sans reçu, elle est déclarée « sans justificatif » avec le nom du payeur et le
 * motif, comptée dans le bilan du trajet et signalée à régulariser en comptabilité.
 */
export const addMissionExpense = adminAction("self.service", async (user, fd) => {
  const db = await getDb();
  const { mission } = await missionForActor(db, user, req(fd, "missionId", "La mission"));
  assertOpen(mission);
  const category = oneOf(fd, "category", MISSION_EXPENSE_OPTIONS);
  const amount = int(fd, "amount");
  if (amount === null || amount <= 0) throw new UserError("Indiquez le montant.", { cause: "amount" });
  const spentAt = dateOrNull(fd, "spentAt") ?? todayIso();
  if (spentAt > todayIso()) throw new UserError("La date ne peut pas être future.", { cause: "spentAt" });
  await assertPeriodOpen(db, spentAt);
  const method = oneOf(fd, "method", PAYMENT_METHODS, "especes");
  const paidBy = str(fd, "paidBy") ?? user.fullName;
  const noReceipt = fd.get("noReceipt") === "on";
  const proof = readProof(fd, method, { required: !noReceipt });
  const hasProof = !!(proof.file || proof.reference || proof.proofUrl);
  const reason = str(fd, "noReceiptReason");
  if (!hasProof && !reason) throw new UserError("Sans reçu : expliquez pourquoi (ex. coxeur sans reçu, frais de gare non quittancés).", { cause: "noReceiptReason" });
  const label = str(fd, "label") ?? `${expenseCategoryLabel(category)} · ${mission.reference}`;
  const res = await db.transaction(async (tx) => {
    const [e] = await tx
      .insert(schema.expenses)
      .values({
        category,
        missionId: mission.id,
        vehicleId: mission.vehicleId,
        label,
        amountHt: amount,
        taxAmount: 0,
        amountTtc: amount,
        spentAt,
        paidBy,
        paymentMethod: method,
        paymentReference: proof.reference,
        proofUrl: proof.proofUrl,
        status: hasProof ? "a_valider" : "sans_justificatif",
        notes: hasProof ? str(fd, "notes") : `Déclarée sans justificatif : ${reason}`,
        createdBy: user.id,
      })
      .returning({ id: schema.expenses.id });
    if (proof.file) await storeExpenseProof(tx, e.id, proof.file, user.id);
    if (!hasProof) return null;
    return openApproval(tx, { kind: "expense", entityId: e.id, title: `${label} (${mission.reference})`, amount, requester: user });
  });
  await audit(user.id, "mission.expense_add", "mission", mission.id, { category, amount, proof: hasProof });
  refresh(mission.id);
  revalidatePath("/admin/finances");
  revalidatePath("/admin/comptabilite");
  if (!res) return { ok: true, message: `Dépense de ${fcfa(amount)} déclarée sans justificatif : elle est comptée dans le bilan et signalée à régulariser.` };
  return { ok: true, message: res.autoApproved ? `Dépense de ${fcfa(amount)} enregistrée et validée.` : `Dépense de ${fcfa(amount)} enregistrée, en attente de validation par ${res.approverLabel}.` };
});

export const deleteMissionExpense = buttonAction("self.service", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id") ?? "");
  const [e] = await db.select().from(schema.expenses).where(eq(schema.expenses.id, id)).limit(1);
  if (!e?.missionId) return { ok: false, message: "Dépense introuvable." };
  const { mission, isManager } = await missionForActor(db, user, e.missionId);
  assertOpen(mission);
  if (e.status === "validee") return { ok: false, message: "Dépense validée : elle ne peut plus être supprimée." };
  if (!isManager && e.createdBy !== user.id) return { ok: false, message: "Seul l'auteur ou un responsable peut supprimer cette dépense." };
  await assertPeriodOpen(db, e.spentAt);
  await db.transaction(async (tx) => {
    await tx.delete(schema.approvals).where(and(eq(schema.approvals.kind, "expense"), eq(schema.approvals.entityId, id), eq(schema.approvals.status, "en_attente")));
    await tx.delete(schema.expenses).where(eq(schema.expenses.id, id));
  });
  await audit(user.id, "mission.expense_delete", "mission", mission.id, { category: e.category, amount: e.amountTtc });
  refresh(mission.id);
});

/** Clôture : kilométrage réel, incidents, rapport. Verrouille les opérations et met à jour le compteur du véhicule. */
export const closeMission = adminAction("missions.manage", async (user, fd) => {
  const db = await getDb();
  const { mission } = await missionForActor(db, user, req(fd, "missionId", "La mission"));
  assertOpen(mission);
  const mileageStart = int(fd, "mileageStart") ?? mission.mileageStart;
  const mileageEnd = int(fd, "mileageEnd") ?? mission.mileageEnd;
  if (mission.vehicleId && (mileageStart === null || mileageEnd === null)) throw new UserError("Renseignez le kilométrage de départ et d'arrivée.", { cause: "mileageEnd" });
  if (mileageStart !== null && mileageEnd !== null && mileageEnd < mileageStart) throw new UserError("Le kilométrage d'arrivée est inférieur au départ.", { cause: "mileageEnd" });
  await db.transaction(async (tx) => {
    await tx
      .update(schema.missions)
      .set({
        status: "terminee",
        mileageStart,
        mileageEnd,
        incidents: str(fd, "incidents"),
        closingReport: str(fd, "closingReport"),
        closedAt: new Date(),
        closedBy: user.id,
        updatedAt: new Date(),
      })
      .where(and(eq(schema.missions.id, mission.id), ne(schema.missions.status, "annulee")));
    await bumpVehicleMileage(tx, mission.vehicleId, mileageEnd);
  });
  if (str(fd, "incidents")) await notifyStaff(db, "vehicles.manage", `Incident signalé · mission ${mission.reference}`, str(fd, "incidents") ?? undefined, `/admin/missions/${mission.id}`);
  await audit(user.id, "mission.close", "mission", mission.id, { mileageEnd });
  const inv = await autoInvoiceMission(mission.id, user.id).catch((e): AutoInvoiceResult | null => {
    console.error(e);
    return null;
  });
  if (inv?.ok) await audit(user.id, "invoice.auto", "invoice", inv.id, { missionId: mission.id, issued: inv.issued });
  refresh(mission.id);
  revalidateInvoice();
  const invMsg = inv ? autoInvoiceMessage(inv) : " La facture n'a pas pu être générée automatiquement : facturez la mission depuis « Prestations à facturer ».";
  return { ok: true, message: `Mission clôturée : le bilan est figé et le compteur du véhicule est à jour.${invMsg}` };
});
