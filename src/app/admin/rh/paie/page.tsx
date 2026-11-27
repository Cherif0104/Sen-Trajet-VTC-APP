import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { Card, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { PayWithProofForm } from "@/components/app/hr-forms";
import { ActionForm, SubmitButton, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { cancelPayslip, generatePayslips, payPayslip, submitPayslips, updatePayslip } from "@/server/actions/admin-hr";
import { PAYSLIP_STATUSES, paymentMethodLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { currentPeriod, periodLabel } from "@/lib/hr";

export const metadata = { title: "Paie" };

export default async function PayrollPage({ searchParams }: PageProps<"/admin/rh/paie">) {
  await requirePermission("payroll.manage");
  const sp = await searchParams;
  const period = typeof sp.periode === "string" && /^\d{4}-\d{2}$/.test(sp.periode) ? sp.periode : currentPeriod();
  const db = await getDb();
  const [rows, periods] = await Promise.all([
    db
      .select({ p: schema.payslips, name: schema.employees.fullName, matricule: schema.employees.matricule, payMethod: schema.employees.salaryPaymentMethod, account: schema.employees.salaryAccount })
      .from(schema.payslips)
      .innerJoin(schema.employees, eq(schema.employees.id, schema.payslips.employeeId))
      .where(eq(schema.payslips.period, period))
      .orderBy(asc(schema.employees.fullName)),
    db.select({ period: schema.payslips.period, n: sql<number>`count(*)::int` }).from(schema.payslips).groupBy(schema.payslips.period).orderBy(sql`1 desc`).limit(12),
  ]);
  const live = rows.filter((r) => r.p.status !== "annule");
  const total = live.reduce((s, r) => s + r.p.netPay, 0);
  const paid = live.filter((r) => r.p.status === "paye").reduce((s, r) => s + r.p.netPay, 0);
  const drafts = live.filter((r) => r.p.status === "brouillon").length;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/rh", label: "Personnel" }}
        title={`Paie — ${periodLabel(period)}`}
        description="Préparer les bulletins, les soumettre à validation, puis payer chaque salaire avec sa preuve. Les retenues sociales et fiscales sont saisies selon les barèmes en vigueur : aucun taux n'est appliqué automatiquement."
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard label="Bulletins" value={live.length} />
        <StatCard label="Net à payer" value={fcfa(total)} />
        <StatCard label="Déjà payé" value={fcfa(paid)} />
        <StatCard label="Reste à payer" value={fcfa(total - paid)} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card
          title="Bulletins de la période"
          actions={
            drafts > 0 ? (
              <ConfirmActionButton action={submitPayslips} fields={{ period }} confirm={`Soumettre ${drafts} bulletin(s) à validation ?`} size="sm">
                Soumettre à validation ({drafts})
              </ConfirmActionButton>
            ) : undefined
          }
        >
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun bulletin pour cette période. Préparez-les avec le formulaire : seuls les dossiers validés avec un salaire de base sont repris.</p>
          ) : (
            <ul className="divide-y divide-border">
              {rows.map(({ p, name, matricule, payMethod, account }) => (
                <li key={p.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span>
                      <Link href={`/admin/rh/${p.employeeId}`} className="font-medium hover:text-gold">
                        {name}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {matricule} · base {fcfa(p.baseSalary)} + indemnités {fcfa(p.allowances)} + primes {fcfa(p.bonuses)} − retenues {fcfa(p.deductions)} − avances {fcfa(p.advances)}
                      </span>
                      {p.status === "paye" && (
                        <span className="block text-xs text-emerald-700">
                          Payé le {fdate(p.paidAt!)} · {paymentMethodLabel(p.method ?? "")}
                          {p.reference ? ` · réf. ${p.reference}` : ""}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-base font-semibold">{fcfa(p.netPay)}</span>
                      <StatusBadge list={PAYSLIP_STATUSES} value={p.status} />
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {p.status === "brouillon" && (
                      <details>
                        <summary className="inline-flex cursor-pointer list-none rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:border-gold">Ajuster</summary>
                        <ActionForm action={updatePayslip} className="mt-2 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-3">
                          <input type="hidden" name="id" value={p.id} />
                          <TextField name="baseSalary" type="number" min={0} label="Base" defaultValue={p.baseSalary} />
                          <TextField name="allowances" type="number" min={0} label="Indemnités" defaultValue={p.allowances} />
                          <TextField name="bonuses" type="number" min={0} label="Primes, heures sup." defaultValue={p.bonuses} />
                          <TextField name="deductions" type="number" min={0} label="Retenues" defaultValue={p.deductions} hint="Cotisations, impôt…" />
                          <TextField name="advances" type="number" min={0} label="Avances à déduire" defaultValue={p.advances} />
                          <TextField name="notes" label="Note" defaultValue={p.notes} />
                          <SubmitButton size="sm" className="sm:col-span-3">
                            Enregistrer
                          </SubmitButton>
                        </ActionForm>
                      </details>
                    )}
                    {p.status === "valide" && <PayWithProofForm action={payPayslip} id={p.id} label={`Payer${account ? ` (${account})` : ""}`} defaultMethod={payMethod} />}
                    {p.status !== "paye" && p.status !== "annule" && (
                      <ConfirmActionButton action={cancelPayslip} fields={{ id: p.id }} confirm={`Annuler le bulletin de ${name} ?`} size="xs" variant="ghost" className="text-destructive">
                        Annuler
                      </ConfirmActionButton>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="space-y-6">
          <Card title="Préparer les bulletins">
            <ActionForm action={generatePayslips} className="space-y-3">
              <TextField name="period" type="month" label="Mois" defaultValue={period} required />
              <p className="text-xs text-muted-foreground">Reprend le salaire de base, les indemnités fixes et les avances versées non encore déduites. Les bulletins existants ne sont pas modifiés.</p>
              <SubmitButton className="w-full">Préparer</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="Périodes">
            {periods.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune paie préparée.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {periods.map((r) => (
                  <li key={r.period}>
                    <Link href={`/admin/rh/paie?periode=${r.period}`} className={`flex justify-between capitalize hover:text-gold ${r.period === period ? "font-semibold" : ""}`}>
                      {periodLabel(r.period)} <span className="text-muted-foreground">{r.n}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
