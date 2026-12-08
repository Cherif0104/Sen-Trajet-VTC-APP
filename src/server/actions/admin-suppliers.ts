"use server";

import { assertPeriodOpen } from "@/server/accounting";
import { revalidatePath } from "next/cache";
import { getSettings } from "../settings";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit, notifyUser } from "../core";
import { can, type Permission } from "@/lib/permissions";
import type { CurrentUser } from "../auth";
import { payoutBreakdown, payoutRates } from "@/lib/payouts";
import { fcfa } from "@/lib/format";
import { storeFile, validateFile } from "../files";
import { adminAction, bool, buttonAction, dateOrNull, int, oneOf, req, str, UserError, optRate } from "../admin/util";
import { PAYABLE_KINDS, PAYMENT_METHODS, SUPPLIER_CATEGORIES } from "@/lib/domain";
import { buildSchedule } from "@/lib/schedule";
import { readProof, storeExpenseProof } from "../proof";

const todayIso = () => new Date().toISOString().slice(0, 10);

const refresh = (supplierId?: string | null, contractId?: string | null, ownerId?: string | null) => {
  revalidatePath("/admin/fournisseurs");
  if (supplierId) revalidatePath(`/admin/fournisseurs/${supplierId}`);
  if (contractId) revalidatePath(`/admin/contrats/${contractId}`);
  if (ownerId) {
    revalidatePath(`/admin/proprietaires/${ownerId}`);
    revalidatePath("/proprietaire/paiements");
  }
  revalidatePath("/admin");
};

type Payable = typeof schema.payables.$inferSelect;

/** Une échéance de loueur relève des Fournisseurs ; celle d'un propriétaire, des Finances (comme ses autres versements). */
function assertPayableRight(user: CurrentUser, p: Pick<Payable, "ownerId">) {
  const perm: Permission = p.ownerId ? "finance.manage" : "suppliers.manage";
  if (!can(user.role, perm)) throw new UserError("Vous n'avez pas le droit de gérer cette échéance.");
}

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
    withholdingPct: optRate(fd, "withholdingPct"),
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

/**
 * Échéancier d'un contrat signé : loyers d'un loueur (avec la caution répartie), ou forfaits mensuels
 * dus à un propriétaire partenaire. La caution d'un contrat propriétaire n'est pas planifiée.
 */
export const generateSchedule = adminAction("contracts.manage", async (user, fd) => {
  const db = await getDb();
  const contractId = req(fd, "contractId", "Le contrat");
  const [c] = await db.select().from(schema.contracts).where(eq(schema.contracts.id, contractId));
  const owner = c?.type === "proprietaire" && c.ownerId ? c.ownerId : null;
  const supplier = c?.type === "fournisseur" && c.supplierId ? c.supplierId : null;
  if (!c || (!owner && !supplier)) throw new UserError("L'échéancier concerne un contrat fournisseur ou propriétaire, avec son partenaire renseigné.");
  assertPayableRight(user, { ownerId: owner });
  if (!c.startDate || !c.endDate || !c.amount || !c.paymentDay)
    throw new UserError(`Renseignez d'abord dans le contrat : début, fin, ${owner ? "forfait" : "loyer"} mensuel et jour d'échéance.`);
  const existing = await db.$count(schema.payables, eq(schema.payables.contractId, contractId));
  if (existing > 0) throw new UserError("L'échéancier existe déjà. Ajoutez ou annulez des lignes individuellement.");
  const items = buildSchedule({
    startDate: c.startDate,
    endDate: c.endDate,
    paymentDay: c.paymentDay,
    monthlyAmount: c.amount,
    deposit: owner ? null : c.deposit,
    depositInstallments: int(fd, "depositInstallments") ?? 1,
  }).map((i) => (owner && i.kind === "loyer" ? { ...i, kind: "forfait", label: i.label.replace(/^Loyer/, "Forfait") } : i));
  if (items.length === 0) throw new UserError("Aucune échéance à générer pour ces dates.");
  for (const i of items) await assertPeriodOpen(db, i.dueDate);
  await db.insert(schema.payables).values(items.map((i) => ({ ...i, supplierId: supplier, ownerId: owner, contractId })));
  await audit(user.id, "payables.generate", "contract", contractId, { count: items.length });
  refresh(supplier, contractId, owner);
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

export const markPayablePaid = adminAction("dashboard.view", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "L'échéance");
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const [p] = await db.select().from(schema.payables).where(eq(schema.payables.id, id));
  if (!p) throw new UserError("Échéance introuvable.");
  assertPayableRight(user, p);
  if (p.status !== "a_payer") throw new UserError("Cette échéance n'est plus à payer.");
  const paidAt = dateOrNull(fd, "paidAt") ?? todayIso();
  if (paidAt > todayIso()) throw new UserError("La date de paiement ne peut pas être dans le futur.", { cause: "paidAt" });
  await assertPeriodOpen(db, paidAt);
  if (p.ownerId) return payOwnerPayable(user, p, fd, method, paidAt);
  const supplierId = p.supplierId!;
  // Paiement réel déjà fait sans pièce (avant la mise en service de l'outil, reçu perdu…) :
  // il est enregistré avec son motif et signalé « sans justificatif » à régulariser.
  const noProof = bool(fd, "noProof");
  const justification = str(fd, "justification");
  if (noProof && (!justification || justification.length < 5)) throw new UserError("Expliquez pourquoi il n'y a pas de pièce (ex. payé en main propre avant la mise en service).", { cause: "justification" });
  const proof = readProof(fd, method, { required: !noProof });
  const unproven = noProof && !proof.file && !proof.reference && !proof.proofUrl;
  const [s] = await db.select({ name: schema.suppliers.name, vatRate: schema.suppliers.vatRate, withholdingPct: schema.suppliers.withholdingPct }).from(schema.suppliers).where(eq(schema.suppliers.id, supplierId));
  const rent = (await getSettings()).payouts.loyer_fournisseur;
  const vatRate = p.kind === "loyer" ? (s?.vatRate ?? rent.vatRate) : (s?.vatRate ?? 0);
  const taxAmount = Math.round((p.amount * vatRate) / 100);
  const withholding = p.kind === "loyer" ? Math.round((p.amount * (s?.withholdingPct ?? rent.withholdingPct)) / 100) : 0;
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
          supplierId,
          paymentMethod: method,
          paymentReference: proof.reference,
          proofUrl: proof.proofUrl,
          status: unproven ? "sans_justificatif" : "validee",
          approvedBy: user.id,
          approvedAt: new Date(),
          notes: [
            unproven ? `Échéance du contrat réglée sans pièce : ${justification}` : "Échéance d'un contrat fournisseur signé.",
            withholding ? `Retenue à la source de ${fcfa(withholding)} déduite du versement, à reverser à l'administration fiscale.` : null,
          ]
            .filter(Boolean)
            .join(" "),
          createdBy: user.id,
        })
        .returning({ id: schema.expenses.id });
      expenseId = e.id;
      if (proof.file) await storeExpenseProof(tx, e.id, proof.file, user.id, `Preuve de paiement — ${p.label}`);
    } else if (proof.file) {
      const fileId = await storeFile(tx, proof.file, { entityType: "supplier", entityId: supplierId, uploadedBy: user.id });
      await tx.insert(schema.documents).values({ fileId, entityType: "supplier", entityId: supplierId, docType: "facture", label: `Preuve de paiement — ${p.label}`, status: "valide", uploadedBy: user.id });
    }
    await tx.update(schema.payables).set({ status: "paye", paidAt, method, expenseId, withholdingAmount: withholding, notes: unproven ? `Sans pièce : ${justification}` : null }).where(eq(schema.payables.id, id));
  });
  await audit(user.id, "payable.paid", "supplier", supplierId, { payable: id, amount: p.amount, withholding, unproven, justification });
  refresh(supplierId, p.contractId);
  revalidatePath("/admin/finances");
  revalidatePath("/admin/comptabilite");
  const msg = p.kind === "caution" ? "Versement de caution enregistré." : `Paiement enregistré et ajouté aux dépenses.${withholding ? ` Versé au loueur : ${fcfa(p.amount + taxAmount - withholding)} (retenue de ${fcfa(withholding)} à reverser).` : ""}`;
  return { ok: true, message: unproven ? `${msg} Signalé sans justificatif : ajoutez la pièce dès que possible.` : msg };
});

/**
 * Forfait d'un contrat propriétaire réglé : enregistré comme un versement au propriétaire, avec la TVA
 * et la retenue de ses paramètres, visible dans son espace et dans la comptabilité.
 */
async function payOwnerPayable(user: CurrentUser, p: Payable, fd: FormData, method: (typeof PAYMENT_METHODS)[number]["value"], paidAt: string) {
  const db = await getDb();
  const ownerId = p.ownerId!;
  const [o] = await db.select().from(schema.owners).where(eq(schema.owners.id, ownerId));
  if (!o) throw new UserError("Propriétaire introuvable.");
  const proof = readProof(fd, method, { required: true });
  const category = p.kind === "caution" ? "caution" : "reversement";
  const b = payoutBreakdown(p.amount, payoutRates(category, (await getSettings()).payouts, o));
  if (b.net <= 0) throw new UserError("La retenue dépasse le montant du forfait.");
  await db.transaction(async (tx) => {
    const [pay] = await tx
      .insert(schema.payments)
      .values({
        direction: "decaissement",
        ownerId,
        contractId: p.contractId,
        amount: b.net,
        baseAmount: p.amount,
        taxAmount: b.vat,
        withholdingAmount: b.withholding,
        method,
        reference: [proof.reference, proof.proofUrl].filter(Boolean).join(" · ") || null,
        paidAt,
        notes: p.label,
        category,
        createdBy: user.id,
      })
      .returning({ id: schema.payments.id });
    if (proof.file) {
      const fileId = await storeFile(tx, proof.file, { entityType: "payment", entityId: pay.id, uploadedBy: user.id });
      await tx.insert(schema.documents).values({ fileId, entityType: "payment", entityId: pay.id, docType: "facture", label: `Preuve : ${p.label}`, status: "valide", uploadedBy: user.id });
      await tx.update(schema.payments).set({ proofFileId: fileId }).where(eq(schema.payments.id, pay.id));
    }
    await tx.update(schema.payables).set({ status: "paye", paidAt, method, paymentId: pay.id, withholdingAmount: b.withholding, notes: null }).where(eq(schema.payables.id, p.id));
  });
  await notifyUser(db, o.userId, `${p.label} versé`, `${fcfa(b.net)} le ${paidAt}`, "/proprietaire/paiements");
  await audit(user.id, "payable.paid", "owner", ownerId, { payable: p.id, base: p.amount, vat: b.vat, withholding: b.withholding, net: b.net });
  refresh(null, p.contractId, ownerId);
  revalidatePath("/admin/finances");
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: `${p.label} : ${fcfa(b.net)} versés au propriétaire${b.withholding ? ` (retenue de ${fcfa(b.withholding)})` : ""}. Envoyez-lui la confirmation par WhatsApp depuis sa fiche.` };
}

export const cancelPayable = buttonAction("dashboard.view", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [p] = await db.select().from(schema.payables).where(and(eq(schema.payables.id, id), eq(schema.payables.status, "a_payer")));
  if (!p) return { ok: false, message: "Seule une échéance à payer peut être annulée." };
  assertPayableRight(user, p);
  const reason = str(fd, "reason");
  await assertPeriodOpen(db, p.dueDate);
  await db.update(schema.payables).set({ status: "annule", notes: reason ? `Annulée : ${reason}` : "Annulée" }).where(eq(schema.payables.id, id));
  await audit(user.id, "payable.cancel", p.ownerId ? "owner" : "supplier", p.ownerId ?? p.supplierId!, { payable: id, reason });
  refresh(p.supplierId, p.contractId, p.ownerId);
  return { ok: true, message: "Échéance annulée : elle ne compte plus dans les montants dus." };
});

/** Une échéance annulée par erreur redevient due (puis peut être réglée, avec ou sans pièce). */
export const restorePayable = buttonAction("dashboard.view", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [p] = await db.select().from(schema.payables).where(and(eq(schema.payables.id, id), eq(schema.payables.status, "annule")));
  if (!p) return { ok: false, message: "Seule une échéance annulée peut être rétablie." };
  assertPayableRight(user, p);
  await assertPeriodOpen(db, p.dueDate);
  await db.update(schema.payables).set({ status: "a_payer", notes: null }).where(eq(schema.payables.id, id));
  await audit(user.id, "payable.restore", p.ownerId ? "owner" : "supplier", p.ownerId ?? p.supplierId!, { payable: id });
  refresh(p.supplierId, p.contractId, p.ownerId);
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
