import { Paperclip } from "lucide-react";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { ExpenseForm } from "@/components/app/expense-form";
import { PeriodFilter } from "@/components/app/period-filter";
import { ProofFields } from "@/components/app/proof-fields";
import { Card, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { ownerOptions, supplierOptions, vehicleOptions } from "@/server/queries/admin";
import { financeReport, periodOf } from "@/server/queries/finance";
import { employeeOptions } from "@/server/queries/hr";
import { attachExpenseProof, deleteExpense, recordOwnerPayout } from "@/server/actions/admin-finance";
import { EXPENSE_STATUSES, expenseCategoryLabel, paymentMethodLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";

export const metadata = { title: "Finances" };

export default async function FinancesPage({ searchParams }: PageProps<"/admin/finances">) {
  await requirePermission("finance.manage");
  const sp = await searchParams;
  const period = periodOf(sp);
  const preOwner = typeof sp.proprietaire === "string" ? sp.proprietaire : "";
  const [r, owners, vehicles, suppliers, employees] = await Promise.all([financeReport(period), ownerOptions(), vehicleOptions(true), supplierOptions(), employeeOptions()]);
  const t = r.totals;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <PageHeader
        title="Finances"
        description="Encaissements, reversements et dépenses. Une dépense n'entre dans les comptes qu'avec sa preuve et après validation hiérarchique."
        actions={
          <ButtonLink href="/admin/comptabilite" variant="outline">
            Journal comptable
          </ButtonLink>
        }
      />
      <PeriodFilter action="/admin/finances" from={period.from} to={period.to} />
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard label="Encaissements" value={fcfa(t.cashIn + t.tripIn)} hint={t.tripIn ? `dont ${fcfa(t.tripIn)} encaissés pendant les trajets` : undefined} />
        <StatCard label="Reversements propriétaires" value={fcfa(t.payouts)} />
        <StatCard label="Dépenses validées TTC" value={fcfa(t.expTtc)} hint={t.pendingTtc ? `${fcfa(t.pendingTtc)} en attente de validation` : undefined} />
        <StatCard label="Solde de trésorerie" value={<span className={t.net < 0 ? "text-red-600" : ""}>{fcfa(t.net)}</span>} hint="Encaissements − reversements − dépenses validées" />
      </div>
      {t.unprovenCount > 0 && (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {t.unprovenCount} dépense(s) de la période n&apos;ont pas de justificatif : elles sont exclues des comptes tant que la preuve n&apos;est pas jointe.
        </p>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <Card title={`Mouvements (${r.payments.length})`}>
            {r.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun mouvement sur la période.</p>
            ) : (
              <ul className="-my-2 divide-y divide-border text-sm">
                {r.payments.map(({ p, invoice, owner }) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                    <span>
                      <span className="font-medium">{p.direction === "encaissement" ? `Encaissement${invoice ? ` · ${invoice}` : ""}` : `Reversement · ${owner ?? "propriétaire"}`}</span>
                      <span className="block text-xs text-muted-foreground">
                        {fdate(p.paidAt)} · {paymentMethodLabel(p.method)}
                        {p.reference ? ` · ${p.reference}` : ""}
                      </span>
                    </span>
                    <span className={`font-semibold ${p.direction === "encaissement" ? "text-emerald-700" : "text-red-600"}`}>
                      {p.direction === "encaissement" ? "+" : "−"} {fcfa(p.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={`Dépenses (${r.expenses.length})`}>
            {r.expenses.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune dépense sur la période.</p>
            ) : (
              <ul className="-my-2 divide-y divide-border text-sm">
                {r.expenses.map(({ e, brand, model, docs }) => {
                  const proven = docs > 0 || !!e.paymentReference || !!e.proofUrl;
                  return (
                    <li key={e.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0">
                          <span className="font-medium">{e.label}</span>
                          <span className="block text-xs text-muted-foreground">
                            {fdate(e.spentAt)} · {expenseCategoryLabel(e.category)}
                            {brand ? ` · ${brand} ${model}` : ""}
                            {e.supplier ? ` · ${e.supplier}` : ""}
                            {e.paymentMethod ? ` · ${paymentMethodLabel(e.paymentMethod)}` : ""}
                            {e.paymentReference ? ` · réf. ${e.paymentReference}` : ""}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {proven && <Paperclip className="size-4 text-gold" aria-label="Preuve jointe" />}
                          <span className="font-semibold">{fcfa(e.amountTtc)}</span>
                          <StatusBadge list={EXPENSE_STATUSES} value={e.status} />
                        </span>
                      </div>
                      {(e.status === "sans_justificatif" || e.status === "rejetee" || (e.status === "a_valider" && !proven)) && (
                        <div className="mt-2 flex flex-wrap items-start gap-2">
                          <details>
                            <summary className="inline-flex cursor-pointer list-none rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:border-gold">Joindre la preuve</summary>
                            <ActionForm action={attachExpenseProof} className="mt-2 w-80 space-y-2">
                              <input type="hidden" name="id" value={e.id} />
                              <ProofFields defaultMethod={e.paymentMethod ?? "wave"} />
                              <SubmitButton size="sm" className="w-full">
                                Enregistrer
                              </SubmitButton>
                            </ActionForm>
                          </details>
                          <ConfirmActionButton action={deleteExpense} fields={{ id: e.id }} confirm={`Supprimer la dépense « ${e.label} » ?`} size="xs" variant="ghost" className="text-destructive">
                            Supprimer
                          </ConfirmActionButton>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Enregistrer une dépense">
            <ExpenseForm finance vehicles={vehicles} suppliers={suppliers} employees={employees} />
          </Card>
          <Card title="Reversement à un propriétaire">
            <div id="reversement" />
            <ActionForm action={recordOwnerPayout} className="space-y-4" resetOnSuccess>
              <SelectField name="ownerId" create="proprietaire" label="Propriétaire" required options={owners} placeholder="Choisir" defaultValue={preOwner} />
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField name="amount" type="number" label="Montant (FCFA)" required />
                <TextField name="paidAt" type="date" label="Date" defaultValue={today} max={today} />
              </div>
              <ProofFields />
              <TextAreaField name="notes" label="Période ou détail (visible par le propriétaire)" rows={2} />
              <SubmitButton className="w-full">Enregistrer le reversement</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
