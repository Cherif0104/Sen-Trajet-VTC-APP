import { FileText } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader, StatusBadge } from "@/components/app/ui";
import { DecisionForm } from "@/components/app/decision-form";
import { requirePermission } from "@/server/auth";
import { approvalContext, approvalsFor } from "@/server/queries/hr";
import { REQUEST_STATUSES_HR, approvalKindLabel, expenseCategoryLabel, leaveTypeLabel, paymentMethodLabel } from "@/lib/domain";
import { fcfa, fdate, fdatetime } from "@/lib/format";
import { FileLink } from "@/components/app/file-actions";

export const metadata = { title: "Validations" };

const FIELD_LABELS: Record<string, string> = {
  position: "Poste",
  departmentId: "Département",
  managerId: "Manager",
  employmentType: "Type de contrat",
  status: "Statut",
  endDate: "Date de fin",
  baseSalary: "Salaire de base",
  allowances: "Indemnités",
};

function show(k: string, v: unknown) {
  if (v === null || v === undefined || v === "") return "—";
  if ((k === "baseSalary" || k === "allowances") && typeof v === "number") return fcfa(v);
  return String(v);
}

export default async function ApprovalsPage() {
  const user = await requirePermission("dashboard.view");
  const { toDecide, mine, decided } = await approvalsFor(user);
  const contexts = await Promise.all(toDecide.map((r) => approvalContext(r.a.kind, r.a.entityId)));

  return (
    <>
      <PageHeader title="Validations" description="Demandes qui attendent votre décision en tant que supérieur hiérarchique (N+1), responsable de département ou direction." />
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          {toDecide.length === 0 ? (
            <EmptyState title="Rien à valider" text="Les demandes de votre équipe apparaîtront ici." />
          ) : (
            toDecide.map(({ a, requester }, i) => {
              const ctx = contexts[i] as Record<string, unknown> & { docs: { fileId: string; label: string | null }[] } | null;
              const expense = ctx?.expense as { category: string; spentAt: string; paymentMethod: string | null; paymentReference: string | null; proofUrl: string | null; supplier: string | null; notes: string | null } | undefined;
              const leave = ctx?.leave as { type: string; startDate: string; endDate: string; days: number; reason: string | null } | undefined;
              const advance = ctx?.advance as { reason: string | null } | undefined;
              const changes = (a.payload?.changes ?? null) as Record<string, unknown> | null;
              const from = (a.payload?.from ?? {}) as Record<string, unknown>;
              return (
                <Card key={a.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Badge tone="gold">{approvalKindLabel(a.kind)}</Badge>
                      <p className="mt-2 font-semibold">{a.title}</p>
                      <p className="text-xs text-muted-foreground">
                        Demandé par {requester ?? "—"} le {fdatetime(a.createdAt)} · circuit : {a.approverLabel}
                      </p>
                    </div>
                    {a.amount !== null && <p className="text-lg font-semibold">{fcfa(a.amount)}</p>}
                  </div>
                  <div className="mt-3 space-y-1 text-sm">
                    {expense && (
                      <>
                        <p>
                          {expenseCategoryLabel(expense.category)} · {fdate(expense.spentAt)}
                          {expense.supplier ? ` · ${expense.supplier}` : ""}
                        </p>
                        <p className="text-muted-foreground">
                          Paiement : {expense.paymentMethod ? paymentMethodLabel(expense.paymentMethod) : "—"}
                          {expense.paymentReference ? ` · réf. ${expense.paymentReference}` : ""}
                        </p>
                        {expense.proofUrl && (
                          <a href={expense.proofUrl} target="_blank" rel="noopener noreferrer" className="block text-gold underline">
                            Lien de la transaction
                          </a>
                        )}
                        {expense.notes && <p className="text-muted-foreground">{expense.notes}</p>}
                      </>
                    )}
                    {leave && (
                      <p>
                        {leaveTypeLabel(leave.type)} · du {fdate(leave.startDate)} au {fdate(leave.endDate)} ({leave.days} j){leave.reason ? ` · ${leave.reason}` : ""}
                      </p>
                    )}
                    {advance?.reason && <p>Motif : {advance.reason}</p>}
                    {typeof a.payload?.note === "string" && a.payload.note && <p className="rounded-lg bg-mist/60 p-3">{a.payload.note}</p>}
                    {typeof a.payload?.href === "string" && (
                      <a href={a.payload.href} className="inline-block font-medium text-gold underline">
                        Ouvrir le document
                      </a>
                    )}
                    {a.kind === "billing_request" && <p className="text-muted-foreground">En validant, la facture est créée en brouillon avec les acomptes déjà reçus : il ne reste qu&apos;à l&apos;émettre.</p>}
                    {a.kind === "quote_validation" && <p className="text-muted-foreground">En validant, le devis est marqué « validé » à votre nom ; le demandeur peut alors l&apos;envoyer.</p>}
                    {changes && (
                      <ul className="rounded-lg bg-mist/60 p-3">
                        {Object.entries(changes).map(([k, v]) => (
                          <li key={k}>
                            {FIELD_LABELS[k] ?? k} : <span className="text-muted-foreground line-through">{show(k, from[k])}</span> → <strong>{show(k, v)}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                    {ctx?.docs?.map((d) => (
                      <FileLink key={d.fileId} src={`/api/files/${d.fileId}`} title={d.label ?? "Pièce jointe"} className="flex items-center gap-2 text-gold hover:underline">
                        <FileText className="size-4" /> {d.label ?? "Pièce jointe"}
                      </FileLink>
                    ))}
                    {a.kind === "expense" && !ctx?.docs?.length && !expense?.proofUrl && !expense?.paymentReference && <p className="font-medium text-destructive">Aucune preuve jointe.</p>}
                  </div>
                  <div className="mt-4 border-t border-border pt-4">
                    <DecisionForm id={a.id} />
                  </div>
                </Card>
              );
            })
          )}
        </div>
        <div className="space-y-6">
          <Card title="Mes demandes">
            {mine.length === 0 ? (
              <p className="text-sm text-muted-foreground">Vous n&apos;avez fait aucune demande.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {mine.map(({ a, decider }) => (
                  <li key={a.id}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">{a.title}</span>
                      <StatusBadge list={REQUEST_STATUSES_HR} value={a.status} />
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {approvalKindLabel(a.kind)} · {a.status === "en_attente" ? `chez ${a.approverLabel}` : `par ${decider ?? "—"}`}
                      {a.comment ? ` · « ${a.comment} »` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Mes décisions récentes">
            {decided.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune décision pour l&apos;instant.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {decided.map(({ a, requester }) => (
                  <li key={a.id}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">{a.title}</span>
                      <StatusBadge list={REQUEST_STATUSES_HR} value={a.status} />
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {approvalKindLabel(a.kind)} · demandé par {requester ?? "—"} · {a.decidedAt ? fdatetime(a.decidedAt) : ""}
                    </span>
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
