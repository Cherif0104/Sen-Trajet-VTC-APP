"use server";

import { assertPeriodOpen } from "@/server/accounting";
import { revalidatePath } from "next/cache";
import { getSettings } from "../settings";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit } from "../core";
import { storeFile, validateFile } from "../files";
import { adminAction, bool, buttonAction, dateOrNull, int, oneOf, req, str, UserError, optRate } from "../admin/util";
import { PAYABLE_KINDS, PAYMENT_METHODS, SUPPLIER_CATEGORIES } from "@/lib/domain";
import { buildSchedule } from "@/lib/schedule";
import { readProof, storeExpenseProof } from "../proof";

const todayIso = () => new Date().toISOString().slice(0, 10);

const refresh = (supplierId?: string | null, contractId?: string | null) => {
  revalidatePath("/admin/fournisseurs");
  if (supplierId) revalidatePath(`/admin/fournisseurs/${supplierId}`);
  if (contractId) revalidatePath(`/admin/contrats/${contractId}`);
  revalidatePath("/admin");
};

export const saveSupplier = adminAction("suppliers.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const email = str(fd, "email");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("E-mail invalide.", { cause: "email" });
  const data = {
    name: req(fd, "name", "Le nom"),
    category: oneOf(fd, "category", SUPPLIER_CATEGORIES, "autre"),
    contactName: str(fd, "contactName"),
    phone: str(fd, "phone"),
    email,
    city: str(fd, "city"),
    address: str(fd, "address"),
    ninea: str(fd, "ninea"),
    rccm: str(fd, "rccm"),
    paymentTerms: str(fd, "paymentTerms"),
    vatRate: optRate(fd, "vatRate"),
    notes: str(fd, "notes"),
    isActive: id ? bool(fd, "isActive") : true,
  };
  let supplierId = id;
  if (id) await db.update(schema.suppliers).set(data).where(eq(schema.suppliers.id, id));
  else supplierId = (await db.insert(schema.suppliers).values(data).returning({ id: schema.suppliers.id }))[0].id;
  await audit(user.id, id ? "supplier.update" : "supplier.create", "supplier", supplierId);
  refresh(supplierId);
  return { ok: true, message: id ? "Fournisseur enregistré." : "Fournisseur ajouté." };
});

export const uploadSupplierDocument = adminAction("suppliers.manage", async (user, fd) => {
  const db = await getDb();
  const supplierId = req(fd, "supplierId", "Le fournisseur");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw new UserError("Choisissez un fichier.", { cause: "file" });
  const err = validateFile(file);
  if (err) throw new UserError(err, { cause: "file" });
  const label = req(fd, "label", "Le libellé");
  await db.transaction(async (tx) => {
    const fileId = await storeFile(tx, file, { entityType: "supplier", entityId: supplierId, uploadedBy: user.id });
    await tx.insert(schema.documents).values({ fileId, entityType: "supplier", entityId: supplierId, docType: "autre", label, status: "valide", uploadedBy: user.id });
  });
  await audit(user.id, "supplier.document", "supplier", supplierId, { label });
  refresh(supplierId);
  return { ok: true, message: "Document ajouté." };
});

export const generateSchedule = adminAction("suppliers.manage", async (user, fd) => {
  const db = await getDb();
  const contractId = req(fd, "contractId", "Le contrat");
  const [c] = await db.select().from(schema.contracts).where(eq(schema.contracts.id, contractId));
  if (!c || c.type !== "fournisseur" || !c.supplierId) throw new UserError("Ce contrat n'est pas un contrat fournisseur.");
  if (!c.startDate || !c.endDate || !c.amount || !c.paymentDay)
    throw new UserError("Renseignez d'abord dans le contrat : début, fin, loyer mensuel et jour d'échéance.");
  const existing = await db.$count(schema.payables, eq(schema.payables.contractId, contractId));
  if (existing > 0) throw new UserError("L'échéancier existe déjà. Ajoutez ou annulez des lignes individuellement.");
  const items = buildSchedule({
    startDate: c.startDate,
    endDate: c.endDate,
    paymentDay: c.paymentDay,
    monthlyAmount: c.amount,
    deposit: c.deposit,
    depositInstallments: int(fd, "depositInstallments") ?? 1,
  });
  if (items.length === 0) throw new UserError("Aucune échéance à générer pour ces dates.");
  for (const i of items) await assertPeriodOpen(db, i.dueDate);
  await db.insert(schema.payables).values(items.map((i) => ({ ...i, supplierId: c.supplierId!, contractId })));
  await audit(user.id, "payables.generate", "contract", contractId, { count: items.length });
  refresh(c.supplierId, contractId);
  return { ok: true, message: `${items.length} échéances créées.` };
});

export const addPayable = adminAction("suppliers.manage", async (user, fd) => {
  const db = await getDb();
  const supplierId = req(fd, "supplierId", "Le fournisseur");
  const amount = int(fd, "amount");
  if (!amount || amount <= 0) throw new UserError("Montant invalide.", { cause: "amount" });
  const dueDate = dateOrNull(fd, "dueDate");
  if (!dueDate) throw new UserError("Date d'échéance requise.", { cause: "dueDate" });
  const contractId = str(fd, "contractId");
  await assertPeriodOpen(db, dueDate);
  await db.insert(schema.payables).values({
    supplierId,
    contractId,
    kind: oneOf(fd, "kind", PAYABLE_KINDS, "autre"),
    label: req(fd, "label", "Le libellé"),
    dueDate,
    amount,
  });
  await audit(user.id, "payable.create", "supplier", supplierId);
  refresh(supplierId, contractId);
  return { ok: true, message: "Échéance ajoutée." };
});

export const markPayablePaid = adminAction("suppliers.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "L'échéance");
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const [p] = await db.select().from(schema.payables).where(eq(schema.payables.id, id));
  if (!p) throw new UserError("Échéance introuvable.");
  if (p.status !== "a_payer") throw new UserError("Cette échéance n'est plus à payer.");
  const paidAt = dateOrNull(fd, "paidAt") ?? todayIso();
  if (paidAt > todayIso()) throw new UserError("La date de paiement ne peut pas être dans le futur.", { cause: "paidAt" });
  await assertPeriodOpen(db, paidAt);
  // Paiement réel déjà fait sans pièce (avant la mise en service de l'outil, reçu perdu…) :
  // il est enregistré avec son motif et signalé « sans justificatif » à régulariser.
  const noProof = bool(fd, "noProof");
  const justification = str(fd, "justification");
  if (noProof && (!justification || justification.length < 5)) throw new UserError("Expliquez pourquoi il n'y a pas de pièce (ex. payé en main propre avant la mise en service).", { cause: "justification" });
  const proof = readProof(fd, method, { required: !noProof });
  const unproven = noProof && !proof.file && !proof.reference && !proof.proofUrl;
  const [s] = await db.select({ name: schema.suppliers.name, vatRate: schema.suppliers.vatRate }).from(schema.suppliers).where(eq(schema.suppliers.id, p.supplierId));
  const vatRate = p.kind === "loyer" ? (s?.vatRate ?? (await getSettings()).payouts.loyer_fournisseur.vatRate) : (s?.vatRate ?? 0);
  const taxAmount = Math.round((p.amount * vatRate) / 100);
  const [c] = p.contractId ? await db.select({ vehicleId: schema.contracts.vehicleId }).from(schema.contracts).where(eq(schema.contracts.id, p.contractId)) : [];
  await db.transaction(async (tx) => {
    let expenseId: string | null = null;
    // La caution est un dépôt récupérable : elle ne compte pas comme une charge.
    if (p.kind !== "caution") {
      const [e] = await tx
        .insert(schema.expenses)
        .values({
          category: p.kind === "loyer" ? "location_vehicule" : "autre",
          vehicleId: c?.vehicleId ?? null,
          label: p.label,
          amountHt: p.amount,
          taxAmount,
          amountTtc: p.amount + taxAmount,
          spentAt: paidAt,
          supplier: s?.name ?? null,
          supplierId: p.supplierId,
          paymentMethod: method,
          paymentReference: proof.reference,
          proofUrl: proof.proofUrl,
          status: unproven ? "sans_justificatif" : "validee",
          approvedBy: user.id,
          approvedAt: new Date(),
          notes: unproven ? `Échéance du contrat réglée sans pièce : ${justification}` : "Échéance d'un contrat fournisseur signé.",
          createdBy: user.id,
        })
        .returning({ id: schema.expenses.id });
      expenseId = e.id;
      if (proof.file) await storeExpenseProof(tx, e.id, proof.file, user.id, `Preuve de paiement — ${p.label}`);
    } else if (proof.file) {
      const fileId = await storeFile(tx, proof.file, { entityType: "supplier", entityId: p.supplierId, uploadedBy: user.id });
      await tx.insert(schema.documents).values({ fileId, entityType: "supplier", entityId: p.supplierId, docType: "facture", label: `Preuve de paiement — ${p.label}`, status: "valide", uploadedBy: user.id });
    }
    await tx.update(schema.payables).set({ status: "paye", paidAt, method, expenseId, notes: unproven ? `Sans pièce : ${justification}` : null }).where(eq(schema.payables.id, id));
  });
  await audit(user.id, "payable.paid", "supplier", p.supplierId, { payable: id, amount: p.amount, unproven, justification });
  refresh(p.supplierId, p.contractId);
  revalidatePath("/admin/finances");
  const msg = p.kind === "caution" ? "Versement de caution enregistré." : "Paiement enregistré et ajouté aux dépenses.";
  return { ok: true, message: unproven ? `${msg} Signalé sans justificatif : ajoutez la pièce dès que possible.` : msg };
});

export const cancelPayable = buttonAction("suppliers.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [p] = await db.select().from(schema.payables).where(and(eq(schema.payables.id, id), eq(schema.payables.status, "a_payer")));
  if (!p) return { ok: false, message: "Seule une échéance à payer peut être annulée." };
  const reason = str(fd, "reason");
  await assertPeriodOpen(db, p.dueDate);
  await db.update(schema.payables).set({ status: "annule", notes: reason ? `Annulée : ${reason}` : "Annulée" }).where(eq(schema.payables.id, id));
  await audit(user.id, "payable.cancel", "supplier", p.supplierId, { payable: id, reason });
  refresh(p.supplierId, p.contractId);
  return { ok: true, message: "Échéance annulée : elle ne compte plus dans les montants dus." };
});

/** Une échéance annulée par erreur redevient due (puis peut être réglée, avec ou sans pièce). */
export const restorePayable = buttonAction("suppliers.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [p] = await db.select().from(schema.payables).where(and(eq(schema.payables.id, id), eq(schema.payables.status, "annule")));
  if (!p) return { ok: false, message: "Seule une échéance annulée peut être rétablie." };
  await assertPeriodOpen(db, p.dueDate);
  await db.update(schema.payables).set({ status: "a_payer", notes: null }).where(eq(schema.payables.id, id));
  await audit(user.id, "payable.restore", "supplier", p.supplierId, { payable: id });
  refresh(p.supplierId, p.contractId);
  return { ok: true, message: "Échéance rétablie : elle est de nouveau à payer." };
});

export const deleteSupplier = buttonAction("suppliers.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [{ links }] = await db
    .select({
      links: sql<number>`(select count(*) from ${schema.payables} where ${schema.payables.supplierId} = ${id})::int
        + (select count(*) from ${schema.contracts} where ${schema.contracts.supplierId} = ${id})::int
        + (select count(*) from ${schema.expenses} where ${schema.expenses.supplierId} = ${id})::int`,
    })
    .from(sql`(select 1) as one`);
  if (links > 0) return { ok: false, message: "Ce fournisseur a un historique (contrats, échéances ou dépenses). Désactivez-le plutôt." };
  await db.delete(schema.suppliers).where(eq(schema.suppliers.id, id));
  await audit(user.id, "supplier.delete", "supplier", id);
  refresh();
  redirect("/admin/fournisseurs");
});
