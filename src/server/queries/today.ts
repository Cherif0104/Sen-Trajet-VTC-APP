import "server-only";
import { and, eq, inArray, isNull, lt, lte, gte, ne, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { pendingApprovalCount } from "@/server/approvals";
import type { CurrentUser } from "@/server/auth";
import { can, type Permission } from "@/lib/permissions";
import { scheduleStatus } from "@/lib/installments";
import { fcfa } from "@/lib/format";

export type Task = { key: string; count: number; label: string; detail?: string; href: string; tone: "danger" | "warning" | "info" };

const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Ce que l'utilisateur a à faire maintenant, selon ses droits : seules les lignes non nulles sont rendues. */
export async function todayTasks(user: CurrentUser, billable: number): Promise<Task[]> {
  const db = await getDb();
  const show = (p: Permission) => can(user.role, p);
  const today = day();
  const now = new Date();
  const startOfDay = new Date(`${today}T00:00:00Z`);
  const endOfDay = new Date(`${today}T23:59:59Z`);
  const none = Promise.resolve(0);

  const [newRequests, quotesExpiring, toClose, missionsToday, drafts, overdue, scheduled, approvals, maint, payables, submissions, unproven] = await Promise.all([
    show("requests.manage") ? db.$count(schema.requests, eq(schema.requests.status, "nouvelle")) : none,
    show("quotes.manage") ? db.$count(schema.quotes, and(eq(schema.quotes.status, "envoye"), lte(schema.quotes.validUntil, day(3)))) : none,
    show("missions.manage")
      ? db.$count(
          schema.missions,
          and(
            inArray(schema.missions.status, ["planifiee", "en_cours", "terminee"]),
            isNull(schema.missions.closedAt),
            or(lt(schema.missions.endAt, now), and(isNull(schema.missions.endAt), lt(schema.missions.startAt, startOfDay))),
          ),
        )
      : none,
    show("missions.manage") ? db.$count(schema.missions, and(ne(schema.missions.status, "annulee"), gte(schema.missions.startAt, startOfDay), lte(schema.missions.startAt, endOfDay))) : none,
    show("invoices.manage") ? db.$count(schema.invoices, eq(schema.invoices.status, "brouillon")) : none,
    show("invoices.manage")
      ? db
          .select({ n: sql<number>`count(*)::int`, rest: sql<number>`coalesce(sum(${schema.invoices.total} - ${schema.invoices.amountPaid}), 0)::int` })
          .from(schema.invoices)
          .where(and(inArray(schema.invoices.status, ["emise", "partielle"]), lt(schema.invoices.dueAt, today), sql`jsonb_array_length(${schema.invoices.schedule}) = 0`))
          .then((r) => r[0])
      : Promise.resolve({ n: 0, rest: 0 }),
    show("invoices.manage")
      ? db
          .select({ schedule: schema.invoices.schedule, paid: schema.invoices.amountPaid })
          .from(schema.invoices)
          .where(and(inArray(schema.invoices.status, ["emise", "partielle"]), sql`jsonb_array_length(${schema.invoices.schedule}) > 0`))
      : Promise.resolve([]),
    pendingApprovalCount(user),
    show("maintenance.manage") ? db.$count(schema.maintenance, and(eq(schema.maintenance.status, "planifie"), lte(schema.maintenance.scheduledDate, today))) : none,
    show("suppliers.manage") ? db.$count(schema.payables, and(eq(schema.payables.status, "a_payer"), lt(schema.payables.dueDate, today))) : none,
    show("owners.manage") ? db.$count(schema.ownerSubmissions, eq(schema.ownerSubmissions.status, "soumis")) : none,
    show("finance.manage") ? db.$count(schema.expenses, eq(schema.expenses.status, "sans_justificatif")) : none,
  ]);

  const lateTranches = scheduled.flatMap((i) => scheduleStatus(i.schedule, i.paid, today).filter((s) => s.status === "en_retard"));
  const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);

  const tasks: Task[] = [
    { key: "approvals", count: approvals, label: plural(approvals, "validation attend votre décision", "validations attendent votre décision"), href: "/admin/validations", tone: "warning" },
    { key: "requests", count: newRequests, label: plural(newRequests, "nouvelle demande à traiter", "nouvelles demandes à traiter"), href: "/admin/demandes?status=nouvelle", tone: "warning" },
    { key: "quotes", count: quotesExpiring, label: plural(quotesExpiring, "devis sans réponse expire sous 3 jours", "devis sans réponse expirent sous 3 jours"), detail: "Relancez le client ou dupliquez le devis.", href: "/admin/devis?status=envoye", tone: "info" },
    { key: "today", count: missionsToday, label: plural(missionsToday, "mission aujourd'hui", "missions aujourd'hui"), href: "/admin/missions", tone: "info" },
    { key: "close", count: toClose, label: plural(toClose, "mission terminée à clôturer", "missions terminées à clôturer"), detail: "Kilométrage, recettes et dépenses : la facture suit la clôture.", href: "/admin/missions?when=a_cloturer", tone: "warning" },
    { key: "billable", count: billable, label: plural(billable, "prestation à facturer", "prestations à facturer"), href: "/admin/factures", tone: "warning" },
    { key: "drafts", count: drafts, label: plural(drafts, "facture en brouillon à émettre", "factures en brouillon à émettre"), href: "/admin/factures?status=brouillon", tone: "info" },
    { key: "overdue", count: overdue.n, label: plural(overdue.n, "facture échue non payée", "factures échues non payées"), detail: overdue.rest ? `${fcfa(overdue.rest)} à relancer.` : undefined, href: "/admin/factures?status=emise", tone: "danger" },
    { key: "tranches", count: lateTranches.length, label: plural(lateTranches.length, "tranche d'échéancier en retard", "tranches d'échéancier en retard"), detail: `${fcfa(lateTranches.reduce((s, t) => s + t.amount - t.covered, 0))} attendus.`, href: "/admin/factures?status=partielle", tone: "danger" },
    { key: "maint", count: maint, label: plural(maint, "entretien prévu à faire", "entretiens prévus à faire"), href: "/admin/maintenance", tone: "warning" },
    { key: "payables", count: payables, label: plural(payables, "échéance de contrat en retard", "échéances de contrats en retard"), detail: "Loyers de loueurs ou forfaits de propriétaires.", href: "/admin/contrats", tone: "danger" },
    { key: "unproven", count: unproven, label: plural(unproven, "dépense sans justificatif à régulariser", "dépenses sans justificatif à régulariser"), detail: "Joignez le reçu ou la facture : la dépense part alors en validation.", href: "/admin/finances", tone: "warning" },
    { key: "subs", count: submissions, label: plural(submissions, "véhicule proposé par un propriétaire à étudier", "véhicules proposés par des propriétaires à étudier"), href: "/admin/proprietaires/soumissions", tone: "info" },
  ];
  const order = { danger: 0, warning: 1, info: 2 };
  return tasks.filter((t) => t.count > 0).sort((a, b) => order[a.tone] - order[b.tone]);
}
