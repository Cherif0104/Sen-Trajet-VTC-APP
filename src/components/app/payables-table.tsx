import { ConfirmActionButton } from "@/components/app/confirm-action";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { Badge, StatusBadge } from "@/components/app/ui";
import { cancelPayable, markPayablePaid } from "@/server/actions/admin-suppliers";
import type { schema } from "@/server/db";
import { PAYABLE_STATUSES, PAYMENT_METHODS, payableKindLabel, paymentMethodLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { daysLate } from "@/lib/schedule";

type Payable = typeof schema.payables.$inferSelect;

export function PayablesTable({ rows, penaltyPerDay, today }: { rows: Payable[]; penaltyPerDay?: number | null; today: string }) {
  if (rows.length === 0) return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Aucune échéance.</p>;
  const open = rows.filter((r) => r.status === "a_payer");
  const due = open.filter((r) => r.dueDate <= today).reduce((s, r) => s + r.amount, 0);
  const paid = rows.filter((r) => r.status === "paye").reduce((s, r) => s + r.amount, 0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge tone={due > 0 ? "danger" : "success"}>Échu non payé : {fcfa(due)}</Badge>
        <Badge>Restant à payer : {fcfa(open.reduce((s, r) => s + r.amount, 0))}</Badge>
        <Badge tone="success">Déjà payé : {fcfa(paid)}</Badge>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-mist text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Échéance</th>
              <th className="px-3 py-2 font-medium">Libellé</th>
              <th className="px-3 py-2 text-right font-medium">Montant</th>
              <th className="px-3 py-2 font-medium">Statut</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => {
              const late = r.status === "a_payer" ? daysLate(r.dueDate, today) : 0;
              return (
                <tr key={r.id} className={late > 0 ? "bg-red-50/60" : undefined}>
                  <td className="px-3 py-2 whitespace-nowrap">{fdate(r.dueDate)}</td>
                  <td className="px-3 py-2">
                    <span className="block">{r.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {payableKindLabel(r.kind)}
                      {r.status === "paye" && r.paidAt ? ` · payé le ${fdate(r.paidAt)}${r.method ? ` (${paymentMethodLabel(r.method)})` : ""}` : ""}
                    </span>
                    {late > 0 && (
                      <span className="block text-xs font-medium text-destructive">
                        {late} jour{late > 1 ? "s" : ""} de retard
                        {penaltyPerDay ? ` · pénalité contractuelle estimée ${fcfa(late * penaltyPerDay)}` : ""}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{fcfa(r.amount)}</td>
                  <td className="px-3 py-2">
                    <StatusBadge list={PAYABLE_STATUSES} value={r.status} />
                  </td>
                  <td className="px-3 py-2">
                    {r.status === "a_payer" && (
                      <details className="group text-right">
                        <summary className="inline-flex cursor-pointer list-none rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:border-gold">Régler</summary>
                        <div className="mt-2 w-64 space-y-2 rounded-lg border border-border bg-white p-3 text-left shadow-sm">
                          <ActionForm action={markPayablePaid} className="space-y-2">
                            <input type="hidden" name="id" value={r.id} />
                            <TextField name="paidAt" type="date" label="Payé le" defaultValue={today} />
                            <SelectField name="method" label="Mode" options={PAYMENT_METHODS} defaultValue="wave" />
                            <SubmitButton className="w-full">Enregistrer le paiement</SubmitButton>
                          </ActionForm>
                          <ConfirmActionButton action={cancelPayable} fields={{ id: r.id }} confirm={`Annuler l'échéance « ${r.label} » ?`} size="sm" variant="ghost" className="w-full text-destructive">
                            Annuler l&apos;échéance
                          </ConfirmActionButton>
                        </div>
                      </details>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
