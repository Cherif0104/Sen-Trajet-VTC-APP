import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema, type DB } from "./db";
import { audit, notifyUser } from "./core";
import type { CurrentUser } from "./auth";
import { approvalKindLabel } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { invoiceFromQuote } from "./quotes";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;
type Approval = typeof schema.approvals.$inferSelect;

export type ApprovalKind = "expense" | "leave" | "advance" | "payslip" | "employee_create" | "employee_change" | "quote_validation" | "billing_request";

const DIRECTION_ROLES = ["super_admin", "admin"] as const;

export async function employeeOfUser(conn: Conn, userId: string) {
  const [e] = await conn.select().from(schema.employees).where(eq(schema.employees.userId, userId)).limit(1);
  return e ?? null;
}

/**
 * Valideur d'une demande : on remonte la hiérarchie (manager, puis manager du manager…)
 * jusqu'à trouver une personne disposant d'un compte, autre que le demandeur ;
 * à défaut, le responsable du département ; à défaut, la direction.
 */
export async function resolveApprover(conn: Conn, requesterUserId: string, subjectEmployeeId?: string | null): Promise<{ userId: string | null; label: string }> {
  const start = subjectEmployeeId
    ? (await conn.select().from(schema.employees).where(eq(schema.employees.id, subjectEmployeeId)).limit(1))[0]
    : await employeeOfUser(conn, requesterUserId);
  if (!start) return { userId: null, label: "Direction" };
  const seen = new Set<string>([start.id]);
  let managerId = start.managerId;
  while (managerId && !seen.has(managerId)) {
    seen.add(managerId);
    const [m] = await conn.select().from(schema.employees).where(eq(schema.employees.id, managerId)).limit(1);
    if (!m) break;
    if (m.userId && m.userId !== requesterUserId && m.status !== "sorti") return { userId: m.userId, label: `${m.fullName} (N+1)` };
    managerId = m.managerId;
  }
  if (start.departmentId) {
    const [d] = await conn
      .select({ userId: schema.employees.userId, name: schema.employees.fullName })
      .from(schema.departments)
      .innerJoin(schema.employees, eq(schema.employees.id, schema.departments.headEmployeeId))
      .where(eq(schema.departments.id, start.departmentId))
      .limit(1);
    if (d?.userId && d.userId !== requesterUserId) return { userId: d.userId, label: `${d.name} (responsable du département)` };
  }
  return { userId: null, label: "Direction" };
}

export function canDecide(user: Pick<CurrentUser, "id" | "role">, a: Pick<Approval, "requestedBy" | "approverUserId" | "status">) {
  if (a.status !== "en_attente") return false;
  if (a.requestedBy === user.id) return false;
  if (a.approverUserId === user.id) return true;
  return (DIRECTION_ROLES as readonly string[]).includes(user.role) && (a.approverUserId === null || user.role === "super_admin");
}

async function notifyDirection(conn: Conn, title: string, body: string, exceptUserId: string) {
  const rows = await conn.select({ id: schema.users.id }).from(schema.users).where(and(inArray(schema.users.role, [...DIRECTION_ROLES]), eq(schema.users.status, "actif")));
  for (const r of rows) if (r.id !== exceptUserId) await notifyUser(conn, r.id, title, body, "/admin/validations");
}

/**
 * Ouvre une demande de validation. Si personne n'est au-dessus du demandeur et qu'il fait
 * partie de la direction, la demande est validée immédiatement et tracée comme telle.
 */
export async function openApproval(
  conn: Conn,
  input: {
    kind: ApprovalKind;
    entityId: string;
    title: string;
    amount?: number | null;
    payload?: Record<string, unknown>;
    requester: CurrentUser;
    subjectEmployeeId?: string | null;
    /** Agent désigné par le demandeur, à la place du circuit hiérarchique. */
    assignee?: { userId: string; label: string } | null;
  },
): Promise<{ autoApproved: boolean; approverLabel: string }> {
  const approver = input.assignee ?? (await resolveApprover(conn, input.requester.id, input.subjectEmployeeId));
  const direct = !input.assignee && approver.userId === null && (DIRECTION_ROLES as readonly string[]).includes(input.requester.role);
  const [row] = await conn
    .insert(schema.approvals)
    .values({
      kind: input.kind,
      entityId: input.entityId,
      title: input.title,
      amount: input.amount ?? null,
      payload: input.payload ?? null,
      requestedBy: input.requester.id,
      approverUserId: approver.userId,
      approverLabel: approver.label,
      status: direct ? "approuve" : "en_attente",
      comment: direct ? "Validée directement par la direction (aucun supérieur hiérarchique défini)." : null,
      decidedBy: direct ? input.requester.id : null,
      decidedAt: direct ? new Date() : null,
    })
    .returning();
  if (direct) {
    await applyDecision(conn, row, true);
    return { autoApproved: true, approverLabel: "Direction" };
  }
  const body = `${approvalKindLabel(input.kind)} · ${input.title}${input.amount ? ` · ${fcfa(input.amount)}` : ""} — demandé par ${input.requester.fullName}`;
  if (approver.userId) await notifyUser(conn, approver.userId, "Une demande attend votre validation", body, "/admin/validations");
  else await notifyDirection(conn, "Une demande attend la validation de la direction", body, input.requester.id);
  return { autoApproved: false, approverLabel: approver.label };
}

/** Effets d'une décision sur l'élément concerné. */
async function applyDecision(conn: Conn, a: Approval, approved: boolean) {
  const id = a.entityId;
  switch (a.kind as ApprovalKind) {
    case "expense":
      await conn
        .update(schema.expenses)
        .set(approved ? { status: "validee", approvedBy: a.decidedBy, approvedAt: new Date() } : { status: "rejetee" })
        .where(eq(schema.expenses.id, id));
      break;
    case "leave":
      await conn.update(schema.leaveRequests).set({ status: approved ? "approuve" : "rejete" }).where(eq(schema.leaveRequests.id, id));
      break;
    case "advance":
      await conn.update(schema.salaryAdvances).set({ status: approved ? "approuve" : "rejete" }).where(eq(schema.salaryAdvances.id, id));
      break;
    case "payslip":
      await conn.update(schema.payslips).set({ status: approved ? "valide" : "brouillon" }).where(eq(schema.payslips.id, id));
      break;
    case "employee_create":
      await conn.update(schema.employees).set({ validationStatus: approved ? "valide" : "rejete", updatedAt: new Date() }).where(eq(schema.employees.id, id));
      break;
    case "quote_validation":
      if (approved) await conn.update(schema.quotes).set({ validatedBy: a.decidedBy, validatedAt: new Date(), updatedAt: new Date() }).where(eq(schema.quotes.id, id));
      break;
    case "billing_request":
      if (approved && a.decidedBy) {
        const invoiceId = await invoiceFromQuote(conn, id, a.decidedBy);
        if (invoiceId) await conn.update(schema.approvals).set({ payload: { ...(a.payload ?? {}), href: `/admin/factures/${invoiceId}` } }).where(eq(schema.approvals.id, a.id));
      }
      break;
    case "employee_change": {
      const changes = (a.payload?.changes ?? {}) as Partial<typeof schema.employees.$inferInsert>;
      if (approved && Object.keys(changes).length) await conn.update(schema.employees).set({ ...changes, updatedAt: new Date() }).where(eq(schema.employees.id, id));
      break;
    }
  }
}

export async function decide(user: CurrentUser, approvalId: string, approved: boolean, comment: string | null) {
  const db = await getDb();
  const [a] = await db.select().from(schema.approvals).where(eq(schema.approvals.id, approvalId)).limit(1);
  if (!a) return { ok: false, message: "Demande introuvable." };
  if (!canDecide(user, a)) return { ok: false, message: a.requestedBy === user.id ? "Vous ne pouvez pas valider votre propre demande." : "Cette demande n'est pas dans votre circuit de validation." };
  if (!approved && !comment) return { ok: false, message: "Indiquez le motif du refus." };
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(schema.approvals)
      .set({ status: approved ? "approuve" : "rejete", comment, decidedBy: user.id, decidedAt: new Date() })
      .where(and(eq(schema.approvals.id, approvalId), eq(schema.approvals.status, "en_attente")))
      .returning();
    if (!updated) throw new Error("Demande déjà traitée.");
    await applyDecision(tx, updated, approved);
    await notifyUser(
      tx,
      a.requestedBy,
      approved ? "Demande validée" : "Demande refusée",
      `${approvalKindLabel(a.kind)} · ${a.title}${comment ? ` — ${comment}` : ""}`,
      typeof a.payload?.href === "string" ? a.payload.href : "/admin/moi",
    );
  });
  await audit(user.id, approved ? "approval.approve" : "approval.reject", a.kind, a.entityId, { approval: approvalId, comment });
  return { ok: true, message: approved ? "Demande validée." : "Demande refusée." };
}

export async function pendingApprovalCount(user: CurrentUser) {
  const db = await getDb();
  const rows = await db
    .select({ requestedBy: schema.approvals.requestedBy, approverUserId: schema.approvals.approverUserId, status: schema.approvals.status })
    .from(schema.approvals)
    .where(eq(schema.approvals.status, "en_attente"));
  return rows.filter((a) => canDecide(user, a)).length;
}
