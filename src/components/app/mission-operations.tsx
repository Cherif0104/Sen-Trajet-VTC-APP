import { Paperclip, Trash2 } from "lucide-react";
import { Badge, Card, StatusBadge } from "@/components/app/ui";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { MissionExpenseForm, RevenueForm } from "@/components/app/mission-ops-forms";
import { deleteMissionExpense, deleteMissionRevenue } from "@/server/actions/missions";
import { attachExpenseProof } from "@/server/actions/admin-finance";
import { ProofFields } from "@/components/app/proof-fields";
import { ActionForm, SubmitButton } from "@/components/forms";
import type { missionOperations } from "@/server/missions";
import { EXPENSE_STATUSES, REVENUE_KINDS, expenseCategoryLabel, paymentMethodLabel, revenueKindLabel } from "@/lib/domain";
import { missionResult } from "@/lib/mission-result";
import { fcfa, fdate, fdatetime } from "@/lib/format";

type Ops = Awaited<ReturnType<typeof missionOperations>>;

export function MissionBalance({ ops, km, expected, compact = false }: { ops: Ops; km: number | null; expected?: number | null; compact?: boolean }) {
  const r = missionResult(
    ops.revenues,
    ops.expenses.map((x) => x.e),
    km,
  );
  const rows: [string, React.ReactNode][] = [
    ...REVENUE_KINDS.filter((k) => r.byRevenue[k.value]).map((k) => [k.label, fcfa(r.byRevenue[k.value])] as [string, React.ReactNode]),
    ["Recettes totales", <strong key="rt">{fcfa(r.revenue)}</strong>],
    ...Object.entries(r.byExpense).map(([c, v]) => [expenseCategoryLabel(c), `− ${fcfa(v)}`] as [string, React.ReactNode]),
    ["Dépenses totales", <strong key="dt">− {fcfa(r.cost)}</strong>],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Recettes" value={fcfa(r.revenue)} hint={expected ? `Prévu : ${fcfa(expected)}` : undefined} />
        <Kpi label="Dépenses" value={fcfa(r.cost)} hint={[r.unproven ? `dont ${fcfa(r.unproven)} sans justificatif` : null, r.pending ? `${fcfa(r.pending)} en attente de validation` : null].filter(Boolean).join(" · ") || undefined} warn={r.unproven > 0} />
        <Kpi label="Résultat" value={fcfa(r.net)} tone={r.net < 0 ? "danger" : "success"} />
        <Kpi label="Rentabilité" value={r.margin === null ? "—" : `${r.margin} %`} hint={r.costPerKm !== null ? `${fcfa(r.costPerKm)} / km · carburant ${fcfa(r.fuelPerKm ?? 0)} / km` : km === null ? "Kilométrage à renseigner" : undefined} />
      </div>
      {!compact && (r.revenue > 0 || r.cost > 0) && (
        <dl className="divide-y divide-border rounded-xl border border-border text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 px-4 py-2">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-3 bg-mist px-4 py-2 font-semibold">
            <dt>Résultat du trajet</dt>
            <dd className={r.net < 0 ? "text-red-700" : "text-emerald-700"}>{fcfa(r.net)}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}

function Kpi({ label, value, hint, tone, warn }: { label: string; value: string; hint?: string; tone?: "danger" | "success"; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-white p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-semibold ${tone === "danger" ? "text-red-700" : tone === "success" ? "text-emerald-700" : ""}`}>{value}</p>
      {hint && <p className={`text-[11px] ${warn ? "text-amber-700" : "text-muted-foreground"}`}>{hint}</p>}
    </div>
  );
}

/** Recettes et dépenses d'une mission, avec saisie rapide tant qu'elle n'est pas clôturée. */
export function MissionOperations({ missionId, ops, open, defaultRevenueKind }: { missionId: string; ops: Ops; open: boolean; defaultRevenueKind?: string }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title={`Recettes (${ops.revenues.length})`}>
        {ops.revenues.length > 0 && (
          <ul className="mb-4 divide-y divide-border text-sm">
            {ops.revenues.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{revenueKindLabel(r.kind)}</span>
                  {r.quantity > 1 && <span className="text-muted-foreground"> · {r.quantity} × {fcfa(r.unitPrice)}</span>}
                  <span className="block text-xs text-muted-foreground">
                    {r.label ? `${r.label} · ` : ""}
                    {paymentMethodLabel(r.paymentMethod)}
                    {r.paymentReference ? ` ${r.paymentReference}` : ""} · {r.collectedBy} · {fdatetime(r.receivedAt)}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="font-medium whitespace-nowrap">{fcfa(r.amount)}</span>
                  {open && (
                    <ConfirmActionButton action={deleteMissionRevenue} fields={{ id: r.id }} confirm="Supprimer cette recette ?" size="icon-xs" variant="ghost" >
                      <Trash2 className="size-3.5" />
                      <span className="sr-only">Supprimer</span>
                    </ConfirmActionButton>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {open ? <RevenueForm missionId={missionId} defaultKind={defaultRevenueKind} /> : ops.revenues.length === 0 && <p className="text-sm text-muted-foreground">Aucune recette enregistrée.</p>}
      </Card>
      <Card title={`Dépenses (${ops.expenses.length})`}>
        {ops.expenses.length > 0 && (
          <ul className="mb-4 divide-y divide-border text-sm">
            {ops.expenses.map(({ e, docs }) => (
              <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{expenseCategoryLabel(e.category)}</span>
                  {docs > 0 && <Paperclip className="ml-1 inline size-3.5 text-gold" aria-label="Justificatif joint" />}
                  <span className="block text-xs text-muted-foreground">
                    {e.label} · {e.paymentMethod ? paymentMethodLabel(e.paymentMethod) : "—"}
                    {e.paymentReference ? ` ${e.paymentReference}` : ""} · payé par {e.paidBy ?? "—"} · {fdate(e.spentAt)}
                  </span>
                  {e.status === "sans_justificatif" && e.notes && <span className="block text-xs text-amber-700">{e.notes}</span>}
                  {e.status === "sans_justificatif" && (
                    <details className="mt-1">
                      <summary className="inline-flex cursor-pointer list-none rounded-md border border-border px-2 py-0.5 text-xs font-medium hover:border-gold">Joindre la preuve</summary>
                      <ActionForm action={attachExpenseProof} className="mt-2 w-72 max-w-full space-y-2">
                        <input type="hidden" name="id" value={e.id} />
                        <ProofFields defaultMethod={e.paymentMethod ?? "wave"} />
                        <SubmitButton size="sm" className="w-full">
                          Enregistrer
                        </SubmitButton>
                      </ActionForm>
                    </details>
                  )}
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="font-medium whitespace-nowrap">{fcfa(e.amountTtc)}</span>
                  <span className="flex items-center gap-1">
                    <StatusBadge list={EXPENSE_STATUSES} value={e.status} />
                    {open && e.status !== "validee" && (
                      <ConfirmActionButton action={deleteMissionExpense} fields={{ id: e.id }} confirm="Supprimer cette dépense ?" size="icon-xs" variant="ghost" >
                        <Trash2 className="size-3.5" />
                        <span className="sr-only">Supprimer</span>
                      </ConfirmActionButton>
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {open ? <MissionExpenseForm missionId={missionId} /> : ops.expenses.length === 0 && <p className="text-sm text-muted-foreground">Aucune dépense enregistrée.</p>}
        {!open && ops.expenses.some((x) => x.e.status === "sans_justificatif") && (
          <p className="mt-3 text-xs text-amber-700">
            <Badge tone="warning">À régulariser</Badge> Joignez la pièce sur chaque dépense sans justificatif : elle part alors en validation.
          </p>
        )}
      </Card>
    </div>
  );
}
