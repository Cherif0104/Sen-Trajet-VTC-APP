"use server";

import { assertPeriodOpen } from "@/server/accounting";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import { assertPermission, type CurrentUser } from "../auth";
import { audit } from "../core";
import { decide, employeeOfUser, openApproval } from "../approvals";
import { storeFile, validateFile } from "../files";
import { readProof, storeExpenseProof } from "../proof";
import { adminAction, buttonAction, dateOrNull, int, oneOf, req, str, UserError, isCrossSite, CROSS_SITE } from "../admin/util";
import {
  DOC_TYPES,
  EMPLOYEE_POSITIONS,
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  LEAVE_TYPES,
  PAYMENT_METHODS,
  employeePositionLabel,
} from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { can } from "@/lib/permissions";
import { countDays, netPay } from "@/lib/hr";

const todayIso = () => new Date().toISOString().slice(0, 10);
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

function refreshHr(employeeId?: string | null) {
  revalidatePath("/admin/rh");
  if (employeeId) revalidatePath(`/admin/rh/${employeeId}`);
  revalidatePath("/admin/validations");
  revalidatePath("/admin/moi");
  revalidatePath("/chauffeur/dossier");
}

/* ───────── Départements ───────── */

export const saveDepartment = adminAction("hr.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const data = { name: req(fd, "name", "Le nom"), code: str(fd, "code"), description: str(fd, "description"), headEmployeeId: str(fd, "headEmployeeId") };
  if (id) await db.update(schema.departments).set(data).where(eq(schema.departments.id, id));
  else await db.insert(schema.departments).values(data);
  await audit(user.id, id ? "department.update" : "department.create", "department", id);
  revalidatePath("/admin/rh/organisation");
  return { ok: true, message: "Département enregistré." };
});

export const deleteDepartment = buttonAction("hr.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const used = await db.$count(schema.employees, eq(schema.employees.departmentId, id));
  if (used > 0) return { ok: false, message: `${used} personne(s) y sont rattachées : changez d'abord leur département.` };
  await db.delete(schema.departments).where(eq(schema.departments.id, id));
  await audit(user.id, "department.delete", "department", id);
  revalidatePath("/admin/rh/organisation");
  return { ok: true, message: "Département supprimé." };
});

/* ───────── Dossiers du personnel ───────── */

async function nextMatricule(conn: Awaited<ReturnType<typeof getDb>>) {
  const [row] = await conn
    .insert(schema.counters)
    .values({ key: "employee", year: 0, value: 1 })
    .onConflictDoUpdate({ target: [schema.counters.key, schema.counters.year], set: { value: sql`${schema.counters.value} + 1` } })
    .returning({ value: schema.counters.value });
  return `SJP-${String(row.value).padStart(4, "0")}`;
}

/** Empêche les boucles hiérarchiques (A manager de B, B manager de A). */
async function assertManager(db: Awaited<ReturnType<typeof getDb>>, employeeId: string | null, managerId: string | null) {
  if (!managerId) return;
  if (managerId === employeeId) throw new UserError("Une personne ne peut pas être son propre manager.", { cause: "managerId" });
  let cursor: string | null = managerId;
  const seen = new Set<string>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    if (cursor === employeeId) throw new UserError("Ce choix crée une boucle hiérarchique.", { cause: "managerId" });
    const [m] = await db.select({ managerId: schema.employees.managerId }).from(schema.employees).where(eq(schema.employees.id, cursor));
    cursor = m?.managerId ?? null;
  }
}

function readEmployee(fd: FormData) {
  const baseSalary = int(fd, "baseSalary");
  const allowances = int(fd, "allowances");
  if ((baseSalary ?? 0) < 0 || (allowances ?? 0) < 0) throw new UserError("Montant invalide.", { cause: "baseSalary" });
  const email = str(fd, "email");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("E-mail invalide.", { cause: "email" });
  const hireDate = dateOrNull(fd, "hireDate");
  const endDate = dateOrNull(fd, "endDate");
  if (hireDate && endDate && endDate < hireDate) throw new UserError("La date de fin précède l'embauche.", { cause: "endDate" });
  return {
    personal: {
      fullName: req(fd, "fullName", "Le nom complet"),
      jobTitle: str(fd, "jobTitle"),
      phone: str(fd, "phone"),
      email,
      address: str(fd, "address"),
      city: str(fd, "city"),
      birthDate: dateOrNull(fd, "birthDate"),
      birthPlace: str(fd, "birthPlace"),
      nationalId: str(fd, "nationalId"),
      emergencyContact: str(fd, "emergencyContact"),
      hireDate,
      trialEndDate: dateOrNull(fd, "trialEndDate"),
      salaryPaymentMethod: str(fd, "salaryPaymentMethod"),
      salaryAccount: str(fd, "salaryAccount"),
      notes: str(fd, "notes"),
    },
    sensitive: {
      position: oneOf(fd, "position", EMPLOYEE_POSITIONS, "autre"),
      departmentId: str(fd, "departmentId"),
      managerId: str(fd, "managerId"),
      employmentType: oneOf(fd, "employmentType", EMPLOYMENT_TYPES, "cdi"),
      status: oneOf(fd, "status", EMPLOYEE_STATUSES, "actif"),
      endDate,
      baseSalary,
      allowances,
    },
  };
}

async function syncDriver(db: Awaited<ReturnType<typeof getDb>>, employeeId: string) {
  const [e] = await db.select().from(schema.employees).where(eq(schema.employees.id, employeeId));
  if (!e || e.position !== "chauffeur") return;
  const [d] = await db.select({ id: schema.drivers.id }).from(schema.drivers).where(eq(schema.drivers.employeeId, employeeId));
  const data = { fullName: e.fullName, phone: e.phone, email: e.email, userId: e.userId, status: e.status === "sorti" || e.status === "suspendu" ? "inactif" : "actif", updatedAt: new Date() };
  if (d) await db.update(schema.drivers).set(data).where(eq(schema.drivers.id, d.id));
  else await db.insert(schema.drivers).values({ ...data, employeeId });
}

async function storePhoto(tx: Parameters<Parameters<Awaited<ReturnType<typeof getDb>>["transaction"]>[0]>[0], file: File, entityType: string, entityId: string, userId: string) {
  if (!IMAGE_TYPES.includes(file.type)) throw new UserError("La photo doit être au format JPG, PNG ou WebP.", { cause: "photo" });
  const err = validateFile(file);
  if (err) throw new UserError(err, { cause: "photo" });
  return storeFile(tx, file, { entityType, entityId, uploadedBy: userId });
}

export const createEmployee = adminAction("hr.manage", async (user, fd) => {
  const db = await getDb();
  const { personal, sensitive } = readEmployee(fd);
  await assertManager(db, null, sensitive.managerId);
  const photo = fd.get("photo");
  const matricule = await nextMatricule(db);
  const { id, result } = await db.transaction(async (tx) => {
    const [e] = await tx
      .insert(schema.employees)
      .values({ ...personal, ...sensitive, matricule, validationStatus: "en_attente", createdBy: user.id })
      .returning({ id: schema.employees.id });
    if (photo instanceof File && photo.size > 0) {
      const photoFileId = await storePhoto(tx, photo, "employee_photo", e.id, user.id);
      await tx.update(schema.employees).set({ photoFileId }).where(eq(schema.employees.id, e.id));
    }
    const result = await openApproval(tx, {
      kind: "employee_create",
      entityId: e.id,
      title: `${personal.fullName} — ${employeePositionLabel(sensitive.position)}`,
      amount: sensitive.baseSalary,
      requester: user,
    });
    return { id: e.id, result };
  });
  await syncDriver(db, id);
  await audit(user.id, "employee.create", "employee", id, { matricule });
  refreshHr(id);
  return {
    ok: true,
    message: result.autoApproved ? "Dossier créé et validé." : `Dossier créé, en attente de validation par ${result.approverLabel}.`,
    redirectTo: `/admin/rh/${id}`,
  };
});

const SENSITIVE_LABELS: Record<string, string> = {
  position: "poste",
  departmentId: "département",
  managerId: "manager",
  employmentType: "type de contrat",
  status: "statut",
  endDate: "date de fin",
  baseSalary: "salaire de base",
  allowances: "indemnités",
};

/**
 * Les données personnelles sont mises à jour directement ; les éléments qui engagent l'entreprise
 * (poste, rattachement, salaire, statut) passent par la validation N+1.
 */
export const updateEmployee = adminAction("hr.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "Le dossier");
  const [before] = await db.select().from(schema.employees).where(eq(schema.employees.id, id));
  if (!before) throw new UserError("Dossier introuvable.");
  const { personal, sensitive } = readEmployee(fd);
  await assertManager(db, id, sensitive.managerId);
  const changes: Record<string, unknown> = {};
  const from: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(sensitive)) {
    const prev = before[k as keyof typeof before];
    if ((prev ?? null) !== (v ?? null)) {
      changes[k] = v;
      from[k] = prev ?? null;
    }
  }
  const pendingSame = await db.$count(schema.approvals, and(eq(schema.approvals.kind, "employee_change"), eq(schema.approvals.entityId, id), eq(schema.approvals.status, "en_attente")));
  if (Object.keys(changes).length && pendingSame > 0) throw new UserError("Une modification de ce dossier attend déjà une validation : attendez la décision avant d'en proposer une autre.");
  const result = await db.transaction(async (tx) => {
    await tx.update(schema.employees).set({ ...personal, updatedAt: new Date() }).where(eq(schema.employees.id, id));
    if (!Object.keys(changes).length) return null;
    if (before.validationStatus === "en_attente") {
      await tx.update(schema.employees).set(changes).where(eq(schema.employees.id, id));
      return null;
    }
    return openApproval(tx, {
      kind: "employee_change",
      entityId: id,
      title: `${before.fullName} : ${Object.keys(changes).map((k) => SENSITIVE_LABELS[k]).join(", ")}`,
      amount: (changes.baseSalary as number | undefined) ?? null,
      payload: { changes, from },
      requester: user,
      subjectEmployeeId: null,
    });
  });
  await syncDriver(db, id);
  await audit(user.id, "employee.update", "employee", id, { pending: Object.keys(changes) });
  refreshHr(id);
  if (!result) return { ok: true, message: "Dossier mis à jour." };
  return {
    ok: true,
    message: result.autoApproved ? "Dossier mis à jour et modifications validées." : `Informations personnelles enregistrées. Les modifications (${Object.keys(changes).map((k) => SENSITIVE_LABELS[k]).join(", ")}) attendent la validation de ${result.approverLabel}.`,
  };
});

export const linkEmployeeUser = adminAction("hr.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "Le dossier");
  const userId = str(fd, "userId");
  if (userId) {
    const [taken] = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.userId, userId));
    if (taken && taken.id !== id) throw new UserError("Ce compte est déjà rattaché à un autre dossier.", { cause: "userId" });
  }
  await db.update(schema.employees).set({ userId, updatedAt: new Date() }).where(eq(schema.employees.id, id));
  await syncDriver(db, id);
  await audit(user.id, "employee.link_user", "employee", id, { userId });
  refreshHr(id);
  return { ok: true, message: userId ? "Compte rattaché." : "Compte détaché." };
});

const PHOTO_TARGETS = {
  employee: { perm: "hr.manage", fileType: "employee_photo", table: schema.employees, path: (id: string) => `/admin/rh/${id}` },
  customer: { perm: "customers.manage", fileType: "customer", table: schema.customers, path: (id: string) => `/admin/clients/${id}` },
  owner: { perm: "owners.manage", fileType: "owner", table: schema.owners, path: (id: string) => `/admin/proprietaires/${id}` },
} as const;

export async function uploadPhoto(_prev: unknown, fd: FormData) {
  if (await isCrossSite()) return { ok: false, message: CROSS_SITE };
  const target = PHOTO_TARGETS[String(fd.get("target")) as keyof typeof PHOTO_TARGETS];
  if (!target) return { ok: false, message: "Cible inconnue." };
  const user = await assertPermission(target.perm);
  const id = String(fd.get("id") ?? "");
  const photo = fd.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return { ok: false, message: "Choisissez une photo.", errors: { photo: "Choisissez une photo." } };
  const db = await getDb();
  try {
    await db.transaction(async (tx) => {
      const photoFileId = await storePhoto(tx, photo, target.fileType, id, user.id);
      await tx.update(target.table).set({ photoFileId }).where(eq(target.table.id, id));
    });
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message, errors: { photo: e.message } };
    throw e;
  }
  await audit(user.id, "photo.update", String(fd.get("target")), id);
  revalidatePath(target.path(id));
  return { ok: true, message: "Photo mise à jour." };
}

const DOC_TARGETS = {
  employee: { perm: "hr.manage", path: (id: string) => `/admin/rh/${id}` },
  customer: { perm: "customers.manage", path: (id: string) => `/admin/clients/${id}` },
} as const;

export async function uploadEntityDocument(_prev: unknown, fd: FormData) {
  if (await isCrossSite()) return { ok: false, message: CROSS_SITE };
  const entityType = String(fd.get("entityType")) as keyof typeof DOC_TARGETS;
  const target = DOC_TARGETS[entityType];
  if (!target) return { ok: false, message: "Cible inconnue." };
  const user = await assertPermission(target.perm);
  const entityId = String(fd.get("entityId") ?? "");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choisissez un fichier.", errors: { file: "Choisissez un fichier." } };
  const err = validateFile(file);
  if (err) return { ok: false, message: err, errors: { file: err } };
  const docType = DOC_TYPES.find((d) => d.value === fd.get("docType"))?.value ?? "autre";
  const expiresAt = typeof fd.get("expiresAt") === "string" && /^\d{4}-\d{2}-\d{2}$/.test(String(fd.get("expiresAt"))) ? String(fd.get("expiresAt")) : null;
  const label = String(fd.get("label") ?? "").trim() || null;
  const db = await getDb();
  await db.transaction(async (tx) => {
    const fileId = await storeFile(tx, file, { entityType, entityId, uploadedBy: user.id });
    await tx.insert(schema.documents).values({ fileId, entityType, entityId, docType, label, expiresAt, status: "valide", uploadedBy: user.id });
  });
  await audit(user.id, "document.upload", entityType, entityId, { docType });
  revalidatePath(target.path(entityId));
  return { ok: true, message: "Document ajouté au dossier." };
}

export const deleteEntityDocument = buttonAction("dashboard.view", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [d] = await db.select().from(schema.documents).where(eq(schema.documents.id, id));
  const target = d ? DOC_TARGETS[d.entityType as keyof typeof DOC_TARGETS] : undefined;
  if (!d || !target) return { ok: false, message: "Document introuvable." };
  if (!can(user.role, target.perm)) return { ok: false, message: "Action non autorisée." };
  await db.delete(schema.files).where(eq(schema.files.id, d.fileId));
  await audit(user.id, "document.delete", d.entityType, d.entityId, { docType: d.docType });
  revalidatePath(target.path(d.entityId));
  return { ok: true, message: "Document supprimé." };
});

/* ───────── Congés et avances ───────── */

/** Les RH saisissent pour n'importe qui ; chacun peut faire sa propre demande. */
async function subjectEmployee(user: CurrentUser, fd: FormData) {
  const db = await getDb();
  const asked = str(fd, "employeeId");
  if (asked && can(user.role, "hr.manage")) {
    const [e] = await db.select().from(schema.employees).where(eq(schema.employees.id, asked));
    if (e) return e;
  }
  const me = await employeeOfUser(db, user.id);
  if (!me) throw new UserError("Votre compte n'est rattaché à aucun dossier du personnel. Demandez aux RH de le rattacher.");
  return me;
}

export const requestLeave = adminAction("self.service", async (user, fd) => {
  const db = await getDb();
  const e = await subjectEmployee(user, fd);
  const startDate = dateOrNull(fd, "startDate");
  const endDate = dateOrNull(fd, "endDate");
  if (!startDate) throw new UserError("Date de début requise.", { cause: "startDate" });
  if (!endDate || endDate < startDate) throw new UserError("La date de fin doit suivre la date de début.", { cause: "endDate" });
  const type = oneOf(fd, "type", LEAVE_TYPES);
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    const err = validateFile(file);
    if (err) throw new UserError(err, { cause: "file" });
  }
  const days = countDays(startDate, endDate);
  const result = await db.transaction(async (tx) => {
    const [l] = await tx
      .insert(schema.leaveRequests)
      .values({ employeeId: e.id, type, startDate, endDate, days, reason: str(fd, "reason"), requestedBy: user.id })
      .returning({ id: schema.leaveRequests.id });
    if (file instanceof File && file.size > 0) {
      const fileId = await storeFile(tx, file, { entityType: "employee", entityId: e.id, uploadedBy: user.id });
      await tx.update(schema.leaveRequests).set({ fileId }).where(eq(schema.leaveRequests.id, l.id));
    }
    return openApproval(tx, { kind: "leave", entityId: l.id, title: `${e.fullName} · ${days} jour(s) du ${startDate} au ${endDate}`, requester: user, subjectEmployeeId: e.id });
  });
  await audit(user.id, "leave.request", "employee", e.id, { days });
  refreshHr(e.id);
  revalidatePath("/admin/rh/conges");
  return { ok: true, message: result.autoApproved ? "Absence enregistrée et validée." : `Demande envoyée à ${result.approverLabel}.` };
});

export const cancelLeave = buttonAction("self.service", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [l] = await db.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.id, id));
  if (!l || l.status !== "en_attente") return { ok: false, message: "Seule une demande en attente peut être annulée." };
  if (l.requestedBy !== user.id && !can(user.role, "hr.manage")) return { ok: false, message: "Action non autorisée." };
  await db.update(schema.leaveRequests).set({ status: "annule" }).where(eq(schema.leaveRequests.id, id));
  await db.update(schema.approvals).set({ status: "annule", decidedBy: user.id, decidedAt: new Date() }).where(and(eq(schema.approvals.kind, "leave"), eq(schema.approvals.entityId, id), eq(schema.approvals.status, "en_attente")));
  await audit(user.id, "leave.cancel", "employee", l.employeeId);
  refreshHr(l.employeeId);
  revalidatePath("/admin/rh/conges");
  return { ok: true, message: "Demande annulée." };
});

export const requestAdvance = adminAction("self.service", async (user, fd) => {
  const db = await getDb();
  const e = await subjectEmployee(user, fd);
  const amount = int(fd, "amount");
  if (!amount || amount <= 0) throw new UserError("Montant invalide.", { cause: "amount" });
  const result = await db.transaction(async (tx) => {
    const [a] = await tx.insert(schema.salaryAdvances).values({ employeeId: e.id, amount, reason: str(fd, "reason"), requestedBy: user.id }).returning({ id: schema.salaryAdvances.id });
    return openApproval(tx, { kind: "advance", entityId: a.id, title: `Avance — ${e.fullName}`, amount, requester: user, subjectEmployeeId: e.id });
  });
  await audit(user.id, "advance.request", "employee", e.id, { amount });
  refreshHr(e.id);
  return { ok: true, message: result.autoApproved ? "Avance validée, à verser." : `Demande d'avance envoyée à ${result.approverLabel}.` };
});

export const payAdvance = adminAction("payroll.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "L'avance");
  const [a] = await db.select().from(schema.salaryAdvances).where(eq(schema.salaryAdvances.id, id));
  if (!a || a.status !== "approuve") throw new UserError("Seule une avance validée peut être versée.");
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const paidAt = dateOrNull(fd, "paidAt") ?? todayIso();
  if (paidAt > todayIso()) throw new UserError("La date ne peut pas être future.", { cause: "paidAt" });
  await assertPeriodOpen(db, paidAt);
  const proof = readProof(fd, method);
  const [e] = await db.select({ fullName: schema.employees.fullName }).from(schema.employees).where(eq(schema.employees.id, a.employeeId));
  await db.transaction(async (tx) => {
    const [x] = await tx
      .insert(schema.expenses)
      .values({
        category: "avance_personnel",
        label: `Avance sur salaire — ${e?.fullName ?? ""}`,
        amountHt: a.amount,
        taxAmount: 0,
        amountTtc: a.amount,
        spentAt: paidAt,
        employeeId: a.employeeId,
        paymentMethod: method,
        paymentReference: proof.reference,
        proofUrl: proof.proofUrl,
        status: "validee",
        approvedBy: user.id,
        approvedAt: new Date(),
        notes: "Avance validée par le circuit hiérarchique, à déduire de la paie.",
        createdBy: user.id,
      })
      .returning({ id: schema.expenses.id });
    if (proof.file) await storeExpenseProof(tx, x.id, proof.file, user.id, "Preuve de versement de l'avance");
    await tx.update(schema.salaryAdvances).set({ status: "verse", paidAt, method, reference: proof.reference, expenseId: x.id }).where(eq(schema.salaryAdvances.id, id));
  });
  await audit(user.id, "advance.pay", "employee", a.employeeId, { amount: a.amount });
  refreshHr(a.employeeId);
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: `Avance de ${fcfa(a.amount)} versée.` };
});

/* ───────── Paie ───────── */

export const generatePayslips = adminAction("payroll.manage", async (user, fd) => {
  const db = await getDb();
  const period = req(fd, "period", "La période");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new UserError("Période invalide (AAAA-MM).", { cause: "period" });
  const staff = await db
    .select()
    .from(schema.employees)
    .where(and(inArray(schema.employees.status, ["actif", "essai", "conge"]), eq(schema.employees.validationStatus, "valide")));
  const existing = new Set((await db.select({ e: schema.payslips.employeeId }).from(schema.payslips).where(eq(schema.payslips.period, period))).map((r) => r.e));
  let created = 0;
  let skipped = 0;
  for (const e of staff) {
    if (existing.has(e.id)) continue;
    if (!e.baseSalary) {
      skipped++;
      continue;
    }
    const adv = await db
      .select({ total: sql<number>`coalesce(sum(${schema.salaryAdvances.amount}), 0)::int` })
      .from(schema.salaryAdvances)
      .where(and(eq(schema.salaryAdvances.employeeId, e.id), eq(schema.salaryAdvances.status, "verse"), isNull(schema.salaryAdvances.payslipId)));
    const advances = adv[0]?.total ?? 0;
    const line = { baseSalary: e.baseSalary, allowances: e.allowances ?? 0, bonuses: 0, deductions: 0, advances };
    await db.insert(schema.payslips).values({ employeeId: e.id, period, ...line, netPay: netPay(line), createdBy: user.id });
    created++;
  }
  await audit(user.id, "payroll.generate", "payroll", period, { created, skipped });
  revalidatePath("/admin/rh/paie");
  return {
    ok: true,
    message: `${created} bulletin(s) préparé(s) pour ${period}.${skipped ? ` ${skipped} dossier(s) sans salaire de base ignoré(s).` : ""}`,
    redirectTo: `/admin/rh/paie?periode=${period}`,
  };
});

export const updatePayslip = adminAction("payroll.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "Le bulletin");
  const [p] = await db.select().from(schema.payslips).where(eq(schema.payslips.id, id));
  if (!p || p.status !== "brouillon") throw new UserError("Seul un brouillon peut être modifié.");
  const line = {
    baseSalary: int(fd, "baseSalary") ?? 0,
    allowances: int(fd, "allowances") ?? 0,
    bonuses: int(fd, "bonuses") ?? 0,
    deductions: int(fd, "deductions") ?? 0,
    advances: int(fd, "advances") ?? 0,
  };
  if (Object.values(line).some((v) => v < 0)) throw new UserError("Les montants doivent être positifs.");
  const net = netPay(line);
  if (net < 0) throw new UserError("Le net à payer ne peut pas être négatif.");
  await db.update(schema.payslips).set({ ...line, netPay: net, notes: str(fd, "notes") }).where(eq(schema.payslips.id, id));
  await audit(user.id, "payslip.update", "payslip", id);
  revalidatePath("/admin/rh/paie");
  return { ok: true, message: "Bulletin mis à jour." };
});

export const submitPayslips = buttonAction("payroll.manage", async (user, fd) => {
  const db = await getDb();
  const period = String(fd.get("period"));
  const rows = await db
    .select({ p: schema.payslips, name: schema.employees.fullName })
    .from(schema.payslips)
    .innerJoin(schema.employees, eq(schema.employees.id, schema.payslips.employeeId))
    .where(and(eq(schema.payslips.period, period), eq(schema.payslips.status, "brouillon")));
  if (!rows.length) return { ok: false, message: "Aucun brouillon à soumettre pour cette période." };
  let auto = 0;
  await db.transaction(async (tx) => {
    for (const { p, name } of rows) {
      await tx.update(schema.payslips).set({ status: "a_valider" }).where(eq(schema.payslips.id, p.id));
      const r = await openApproval(tx, { kind: "payslip", entityId: p.id, title: `Paie ${period} — ${name}`, amount: p.netPay, requester: user });
      if (r.autoApproved) auto++;
    }
  });
  await audit(user.id, "payroll.submit", "payroll", period, { count: rows.length });
  revalidatePath("/admin/rh/paie");
  return { ok: true, message: auto === rows.length ? `${rows.length} bulletin(s) validé(s).` : `${rows.length} bulletin(s) soumis à validation.` };
});

export const payPayslip = adminAction("payroll.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "Le bulletin");
  const [p] = await db.select().from(schema.payslips).where(eq(schema.payslips.id, id));
  if (!p || p.status !== "valide") throw new UserError("Le bulletin doit être validé avant le paiement.");
  const method = oneOf(fd, "method", PAYMENT_METHODS);
  const paidAt = dateOrNull(fd, "paidAt") ?? todayIso();
  if (paidAt > todayIso()) throw new UserError("La date ne peut pas être future.", { cause: "paidAt" });
  await assertPeriodOpen(db, paidAt);
  const proof = readProof(fd, method);
  const [e] = await db.select({ fullName: schema.employees.fullName }).from(schema.employees).where(eq(schema.employees.id, p.employeeId));
  await db.transaction(async (tx) => {
    const [x] = await tx
      .insert(schema.expenses)
      .values({
        category: "salaires",
        label: `Salaire ${p.period} — ${e?.fullName ?? ""}`,
        amountHt: p.netPay,
        taxAmount: 0,
        amountTtc: p.netPay,
        spentAt: paidAt,
        employeeId: p.employeeId,
        paymentMethod: method,
        paymentReference: proof.reference,
        proofUrl: proof.proofUrl,
        status: "validee",
        approvedBy: user.id,
        approvedAt: new Date(),
        notes: "Net versé d'un bulletin validé par le circuit hiérarchique.",
        createdBy: user.id,
      })
      .returning({ id: schema.expenses.id });
    if (proof.file) await storeExpenseProof(tx, x.id, proof.file, user.id, `Preuve de paiement du salaire ${p.period}`);
    await tx.update(schema.payslips).set({ status: "paye", paidAt, method, reference: proof.reference, expenseId: x.id }).where(eq(schema.payslips.id, id));
    if (p.advances > 0)
      await tx
        .update(schema.salaryAdvances)
        .set({ status: "deduit", payslipId: id })
        .where(and(eq(schema.salaryAdvances.employeeId, p.employeeId), eq(schema.salaryAdvances.status, "verse"), isNull(schema.salaryAdvances.payslipId)));
  });
  await audit(user.id, "payslip.pay", "payslip", id, { net: p.netPay });
  revalidatePath("/admin/rh/paie");
  revalidatePath("/admin/comptabilite");
  return { ok: true, message: `Salaire de ${fcfa(p.netPay)} payé.` };
});

export const cancelPayslip = buttonAction("payroll.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [p] = await db.select().from(schema.payslips).where(eq(schema.payslips.id, id));
  if (!p || p.status === "paye") return { ok: false, message: "Un bulletin payé ne peut pas être annulé." };
  await db.update(schema.payslips).set({ status: "annule" }).where(eq(schema.payslips.id, id));
  await db.update(schema.approvals).set({ status: "annule", decidedBy: user.id, decidedAt: new Date() }).where(and(eq(schema.approvals.kind, "payslip"), eq(schema.approvals.entityId, id), eq(schema.approvals.status, "en_attente")));
  await audit(user.id, "payslip.cancel", "payslip", id);
  revalidatePath("/admin/rh/paie");
  return { ok: true, message: "Bulletin annulé." };
});

/* ───────── Validations ───────── */

export const decideApproval = adminAction("dashboard.view", async (user, fd) => {
  const res = await decide(user, req(fd, "id", "La demande"), fd.get("decision") === "approve", str(fd, "comment"));
  if (!res.ok) throw new UserError(res.message, { cause: res.message.includes("motif") ? "comment" : undefined });
  revalidatePath("/admin", "layout");
  return res;
});
