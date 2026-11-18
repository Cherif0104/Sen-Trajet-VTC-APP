import "server-only";
import { alias } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, ilike, inArray, notInArray, or, type SQL } from "drizzle-orm";
import { getDb, schema } from "../db";
import { canDecide } from "../approvals";
import type { CurrentUser } from "../auth";
import { STAFF_ROLES } from "@/lib/domain";

const manager = alias(schema.employees, "manager");

export async function employeeOptions() {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.employees.id, fullName: schema.employees.fullName, matricule: schema.employees.matricule })
    .from(schema.employees)
    .where(notInArray(schema.employees.status, ["sorti"]))
    .orderBy(asc(schema.employees.fullName));
  return rows.map((r) => ({ value: r.id, label: `${r.fullName} · ${r.matricule}` }));
}

export async function departmentOptions() {
  const db = await getDb();
  const rows = await db.select({ id: schema.departments.id, name: schema.departments.name }).from(schema.departments).orderBy(asc(schema.departments.name));
  return rows.map((r) => ({ value: r.id, label: r.name }));
}

export async function listEmployees(f: { q?: string; departmentId?: string; position?: string; status?: string }) {
  const db = await getDb();
  const conds: SQL[] = [];
  if (f.q) conds.push(or(ilike(schema.employees.fullName, `%${f.q}%`), ilike(schema.employees.matricule, `%${f.q}%`), ilike(schema.employees.phone, `%${f.q}%`))!);
  if (f.departmentId) conds.push(eq(schema.employees.departmentId, f.departmentId));
  if (f.position) conds.push(eq(schema.employees.position, f.position));
  if (f.status) conds.push(eq(schema.employees.status, f.status));
  else conds.push(notInArray(schema.employees.status, ["sorti"]));
  return db
    .select({ e: schema.employees, department: schema.departments.name, manager: manager.fullName })
    .from(schema.employees)
    .leftJoin(schema.departments, eq(schema.departments.id, schema.employees.departmentId))
    .leftJoin(manager, eq(manager.id, schema.employees.managerId))
    .where(and(...conds))
    .orderBy(asc(schema.employees.fullName))
    .limit(500);
}

export async function getDossier(id: string) {
  const db = await getDb();
  const [row] = await db
    .select({ e: schema.employees, department: schema.departments.name, manager: manager.fullName, managerId: manager.id })
    .from(schema.employees)
    .leftJoin(schema.departments, eq(schema.departments.id, schema.employees.departmentId))
    .leftJoin(manager, eq(manager.id, schema.employees.managerId))
    .where(eq(schema.employees.id, id))
    .limit(1);
  if (!row) return null;
  const [reports, documents, leaves, advances, payslips, approvals, contracts, account, driver] = await Promise.all([
    db.select({ id: schema.employees.id, fullName: schema.employees.fullName, position: schema.employees.position }).from(schema.employees).where(eq(schema.employees.managerId, id)).orderBy(asc(schema.employees.fullName)),
    db.select().from(schema.documents).where(and(eq(schema.documents.entityType, "employee"), eq(schema.documents.entityId, id))).orderBy(desc(schema.documents.createdAt)),
    db.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.employeeId, id)).orderBy(desc(schema.leaveRequests.startDate)).limit(30),
    db.select().from(schema.salaryAdvances).where(eq(schema.salaryAdvances.employeeId, id)).orderBy(desc(schema.salaryAdvances.createdAt)).limit(30),
    db.select().from(schema.payslips).where(eq(schema.payslips.employeeId, id)).orderBy(desc(schema.payslips.period)).limit(24),
    db
      .select({ a: schema.approvals, requester: schema.users.fullName })
      .from(schema.approvals)
      .leftJoin(schema.users, eq(schema.users.id, schema.approvals.requestedBy))
      .where(and(inArray(schema.approvals.kind, ["employee_create", "employee_change"]), eq(schema.approvals.entityId, id)))
      .orderBy(desc(schema.approvals.createdAt)),
    db.select().from(schema.contracts).where(eq(schema.contracts.employeeId, id)).orderBy(desc(schema.contracts.createdAt)),
    row.e.userId
      ? db.select({ id: schema.users.id, email: schema.users.email, role: schema.users.role, status: schema.users.status }).from(schema.users).where(eq(schema.users.id, row.e.userId)).then((r) => r[0] ?? null)
      : Promise.resolve(null),
    db.select({ id: schema.drivers.id }).from(schema.drivers).where(eq(schema.drivers.employeeId, id)).then((r) => r[0] ?? null),
  ]);
  return { ...row, reports, documents, leaves, advances, payslips, approvals, contracts, account, driver };
}

/** Comptes de l'équipe (et chauffeurs) pas encore rattachés à un dossier. */
export async function linkableUsers(currentUserId: string | null) {
  const db = await getDb();
  const linked = (await db.select({ u: schema.employees.userId }).from(schema.employees)).map((r) => r.u).filter((x): x is string => !!x && x !== currentUserId);
  const rows = await db
    .select({ id: schema.users.id, fullName: schema.users.fullName, email: schema.users.email })
    .from(schema.users)
    .where(and(inArray(schema.users.role, [...STAFF_ROLES, "chauffeur"]), linked.length ? notInArray(schema.users.id, linked) : undefined))
    .orderBy(asc(schema.users.fullName));
  return rows.map((r) => ({ value: r.id, label: `${r.fullName} · ${r.email}` }));
}

const requester = alias(schema.users, "requester");
const decider = alias(schema.users, "decider");

export async function approvalsFor(user: CurrentUser) {
  const db = await getDb();
  const base = db
    .select({ a: schema.approvals, requester: requester.fullName, decider: decider.fullName })
    .from(schema.approvals)
    .leftJoin(requester, eq(requester.id, schema.approvals.requestedBy))
    .leftJoin(decider, eq(decider.id, schema.approvals.decidedBy));
  const [pending, mine, decided] = await Promise.all([
    base.where(eq(schema.approvals.status, "en_attente")).orderBy(asc(schema.approvals.createdAt)),
    db
      .select({ a: schema.approvals, requester: requester.fullName, decider: decider.fullName })
      .from(schema.approvals)
      .leftJoin(requester, eq(requester.id, schema.approvals.requestedBy))
      .leftJoin(decider, eq(decider.id, schema.approvals.decidedBy))
      .where(eq(schema.approvals.requestedBy, user.id))
      .orderBy(desc(schema.approvals.createdAt))
      .limit(40),
    db
      .select({ a: schema.approvals, requester: requester.fullName, decider: decider.fullName })
      .from(schema.approvals)
      .leftJoin(requester, eq(requester.id, schema.approvals.requestedBy))
      .leftJoin(decider, eq(decider.id, schema.approvals.decidedBy))
      .where(eq(schema.approvals.decidedBy, user.id))
      .orderBy(desc(schema.approvals.decidedAt))
      .limit(40),
  ]);
  return { toDecide: pending.filter((r) => canDecide(user, r.a)), mine, decided: decided.filter((r) => r.a.requestedBy !== user.id) };
}

/** Détail lisible de l'élément à valider, pour décider en connaissance de cause. */
export async function approvalContext(kind: string, entityId: string) {
  const db = await getDb();
  switch (kind) {
    case "expense": {
      const [e] = await db.select().from(schema.expenses).where(eq(schema.expenses.id, entityId));
      const docs = await db.select({ fileId: schema.documents.fileId, label: schema.documents.label }).from(schema.documents).where(and(eq(schema.documents.entityType, "expense"), eq(schema.documents.entityId, entityId)));
      return e ? { expense: e, docs } : null;
    }
    case "leave": {
      const [l] = await db.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.id, entityId));
      return l ? { leave: l, docs: l.fileId ? [{ fileId: l.fileId, label: "Justificatif" }] : [] } : null;
    }
    case "advance": {
      const [a] = await db.select().from(schema.salaryAdvances).where(eq(schema.salaryAdvances.id, entityId));
      return a ? { advance: a, docs: [] } : null;
    }
    case "payslip": {
      const [p] = await db.select().from(schema.payslips).where(eq(schema.payslips.id, entityId));
      return p ? { payslip: p, docs: [] } : null;
    }
    default:
      return { docs: [] };
  }
}
