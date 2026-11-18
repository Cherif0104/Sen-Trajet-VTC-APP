import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Card, EmptyState, KeyValues, PageHeader, StatusBadge } from "@/components/app/ui";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { ExpenseForm } from "@/components/app/expense-form";
import { AdvanceRequestForm, LeaveRequestForm } from "@/components/app/hr-forms";
import { PersonAvatar } from "@/components/app/person-avatar";
import type { CurrentUser } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { cancelLeave } from "@/server/actions/admin-hr";
import { getDossier } from "@/server/queries/hr";
import { EXPENSE_STATUSES, PAYSLIP_STATUSES, REQUEST_STATUSES_HR, employeePositionLabel, leaveTypeLabel, roleLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { periodLabel } from "@/lib/hr";

/** Libre-service RH partagé par le back-office et l'espace chauffeur. */
export async function MyFile({ user, validationsHref }: { user: CurrentUser; validationsHref?: string }) {
  const db = await getDb();
  const [link] = await db.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.userId, user.id)).limit(1);
  const d = link ? await getDossier(link.id) : null;
  const myExpenses = await db.select().from(schema.expenses).where(eq(schema.expenses.createdBy, user.id)).orderBy(desc(schema.expenses.createdAt)).limit(20);

  return (
    <>
      <PageHeader title="Mon dossier" description="Vos informations RH, vos demandes de congé et d'avance, vos notes de frais et vos bulletins." />
      {!d ? (
        <EmptyState title="Aucun dossier du personnel rattaché à votre compte" text="Les RH doivent rattacher votre compte à votre dossier pour que vous puissiez faire vos demandes. Vous pouvez déjà déclarer une note de frais ci-dessous." />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_2fr]">
          <Card>
            <div className="flex items-center gap-4">
              <PersonAvatar name={d.e.fullName} fileId={d.e.photoFileId} size="lg" />
              <div>
                <p className="text-lg font-semibold">{d.e.fullName}</p>
                <p className="text-sm text-muted-foreground">{d.e.jobTitle ?? employeePositionLabel(d.e.position)}</p>
                <p className="text-xs text-muted-foreground">
                  {d.e.matricule} · {roleLabel(user.role)}
                </p>
              </div>
            </div>
            <KeyValues
              className="mt-5"
              items={[
                ["Département", d.department ?? "—"],
                ["Manager (N+1)", d.manager ?? "Direction"],
                ["Embauche", d.e.hireDate ? fdate(d.e.hireDate) : "—"],
                ["Congés approuvés", `${d.leaves.filter((l) => l.status === "approuve").reduce((s, l) => s + l.days, 0)} jour(s)`],
              ]}
            />
            {validationsHref && d.reports.length > 0 && (
              <p className="mt-4 text-sm">
                Vous validez les demandes de {d.reports.length} personne(s).{" "}
                <Link href={validationsHref} className="font-medium text-gold hover:underline">
                  Voir les validations
                </Link>
              </p>
            )}
          </Card>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Demander un congé ou une absence">
              <LeaveRequestForm />
              {d.leaves.length > 0 && (
                <ul className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
                  {d.leaves.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-2">
                      <span>
                        {leaveTypeLabel(l.type)} · {l.days} j<span className="block text-xs text-muted-foreground">du {fdate(l.startDate)} au {fdate(l.endDate)}</span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <StatusBadge list={REQUEST_STATUSES_HR} value={l.status} />
                        {l.status === "en_attente" && (
                          <ConfirmActionButton action={cancelLeave} fields={{ id: l.id }} confirm="Annuler cette demande ?" size="xs" variant="ghost">
                            Annuler
                          </ConfirmActionButton>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Demander une avance sur salaire">
              <AdvanceRequestForm />
              {d.advances.length > 0 && (
                <ul className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
                  {d.advances.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-2">
                      <span>
                        {fcfa(a.amount)}
                        <span className="block text-xs text-muted-foreground">{fdate(a.createdAt)}</span>
                      </span>
                      <StatusBadge list={REQUEST_STATUSES_HR} value={a.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Mes bulletins de paie" className="lg:col-span-2">
              {d.payslips.filter((p) => p.status === "paye" || p.status === "valide").length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun bulletin validé pour l&apos;instant.</p>
              ) : (
                <ul className="divide-y divide-border text-sm">
                  {d.payslips
                    .filter((p) => p.status === "paye" || p.status === "valide")
                    .map((p) => (
                      <li key={p.id} className="flex items-center justify-between py-2">
                        <span className="capitalize">{periodLabel(p.period)}</span>
                        <span className="flex items-center gap-2">
                          <span className="font-medium">{fcfa(p.netPay)}</span>
                          <StatusBadge list={PAYSLIP_STATUSES} value={p.status} />
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr]">
        <Card title="Déclarer une note de frais">
          <ExpenseForm finance={false} />
        </Card>
        <Card title="Mes dépenses déclarées">
          {myExpenses.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune dépense déclarée.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {myExpenses.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    {e.label}
                    <span className="block text-xs text-muted-foreground">{fdate(e.spentAt)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{fcfa(e.amountTtc)}</span>
                    <StatusBadge list={EXPENSE_STATUSES} value={e.status} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
