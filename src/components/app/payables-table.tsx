import { ProofFields } from "@/components/app/proof-fields";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { ActionForm, CheckboxField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { StatusBadge } from "@/components/app/ui";
import { WhatsAppComposer } from "@/components/app/whatsapp-composer";
import { payoutTemplates } from "@/lib/whatsapp";
import { cancelPayable, markPayablePaid, restorePayable } from "@/server/actions/admin-suppliers";
import type { schema } from "@/server/db";
import { PAYABLE_STATUSES, payableKindLabel, paymentMethodLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { daysLate, payablesSituation } from "@/lib/schedule";

type Payable = typeof schema.payables.$inferSelect;

export function PayablesTable({ rows, penaltyPerDay, today, partner }: { rows: Payable[]; penaltyPerDay?: number | null; today: string; partner?: { name: string; phone: string | null } }) {
  if (rows.length === 0) return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Aucune échéance.</p>;
  const st = payablesSituation(rows, today);
  return (
    <div className="space-y-3">
      <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Figure label="Déjà réglé" value={fcfa(st.paid)} hint={`${st.paidCount} échéance${st.paidCount > 1 ? "s" : ""}${st.unprovenCount ? `, dont ${fcfa(st.unproven)} sans pièce` : ""}`} tone="success" />
        <Figure label="En retard" value={fcfa(st.overdue)} hint={st.overdueCount ? `${st.overdueCount} échéance${st.overdueCount > 1 ? "s" : ""} passée${st.overdueCount > 1 ? "s" : ""} non réglée${st.overdueCount > 1 ? "s" : ""}` : "Aucun retard"} tone={st.overdue ? "danger" : "success"} />
        <Figure label="Reste à payer" value={fcfa(st.remaining)} hint={st.next ? `Prochaine : ${st.next.label}, ${fdate(st.next.dueDate)}` : "Plus rien à venir"} />
        <Figure label="Annulé" value={fcfa(st.cancelled)} hint={st.cancelledCount ? "Hors des montants dus. Rétablissez une ligne si elle a été payée." : "Aucune ligne annulée"} tone={st.cancelledCount ? "warning" : undefined} />
      </div>
      <p className="text-xs text-muted-foreground">
        Montants calculés à partir des échéances du contrat signé et des paiements réellement enregistrés. Les lignes à venir sont des prévisions contractuelles, pas des dépenses.
      </p>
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
                      {r.withholdingAmount ? ` · retenue à la source ${fcfa(r.withholdingAmount)}` : ""}
                    </span>
                    {r.notes && <span className={`block text-xs ${r.status === "annule" ? "text-muted-foreground" : "text-amber-700"}`}>{r.notes}</span>}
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
                    {r.status === "paye" && r.paidAt && partner && r.supplierId && (
                      <WhatsAppComposer
                        kind="fournisseur"
                        id={r.supplierId}
                        phone={partner.phone}
                        recipient="du partenaire"
                        size="sm"
                        label="Confirmer"
                        templates={payoutTemplates({ name: partner.name, label: payableKindLabel(r.kind), amount: r.amount, vat: 0, withholding: r.withholdingAmount, paidAt: r.paidAt, method: r.method ? paymentMethodLabel(r.method) : "virement", notes: r.label })}
                      />
                    )}
                    {r.status === "annule" && (
                      <ConfirmActionButton action={restorePayable} fields={{ id: r.id }} confirm={`Rétablir « ${r.label} » ? Elle redeviendra à payer et pourra être marquée réglée.`} size="sm" variant="outline">
                        Rétablir
                      </ConfirmActionButton>
                    )}
                    {r.status === "a_payer" && (
                      <details className="group text-right">
                        <summary className="inline-flex cursor-pointer list-none rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:border-gold">Régler</summary>
                        <div className="mt-2 w-80 space-y-2 rounded-lg border border-border bg-white p-3 text-left shadow-sm">
                          <ActionForm action={markPayablePaid} className="space-y-2">
                            <input type="hidden" name="id" value={r.id} />
                            <TextField name="paidAt" type="date" label="Payé le" defaultValue={r.dueDate < today ? r.dueDate : today} />
                            <ProofFields />
                            {r.ownerId ? (
                              <p className="text-xs text-muted-foreground">Enregistré comme versement au propriétaire, avec la TVA et la retenue de ses paramètres.</p>
                            ) : (
                              <>
                                <CheckboxField name="noProof" label="Déjà payé, sans pièce" hint="Paiement fait avant la mise en service ou reçu perdu : il sera signalé à régulariser." />
                                <TextAreaField name="justification" label="Motif si pas de pièce" placeholder="Ex. remis en main propre au bailleur le 5 novembre" rows={2} className="[&_textarea]:min-h-16" />
                              </>
                            )}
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

function Figure({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: "success" | "danger" | "warning" }) {
  const color = tone === "danger" ? "text-red-700" : tone === "success" ? "text-emerald-700" : tone === "warning" ? "text-amber-700" : "text-graphite";
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-semibold ${color}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
