import { Card, StatusBadge } from "@/components/app/ui";
import { DeclarePaymentForm } from "@/components/app/client-payment";
import { PAYMENT_REQUEST_STATUSES, paymentCategoryLabel, paymentMethodLabel, paymentRequestKindLabel } from "@/lib/domain";
import { fcfa, fdate, fdatetime } from "@/lib/format";
import type { Due } from "@/server/payments";
import type { schema } from "@/server/db";

type Request = typeof schema.paymentRequests.$inferSelect;
type Payment = typeof schema.payments.$inferSelect;

/** Paiement vu par le client : ce qu'il doit maintenant, sa déclaration avec preuve, ses reçus. */
export function ClientPaymentSection({ due, requests, payments, waveLink, total }: { due: Due | null; requests: Request[]; payments: Payment[]; waveLink?: string | null; total: number }) {
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const pending = requests.find((r) => r.status === "declaree");
  const asked = requests.find((r) => r.status === "demandee");
  const rejected = requests.find((r) => r.status === "rejetee");
  return (
    <Card title="Paiement">
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-mist p-2">
          <p className="text-xs text-muted-foreground">Total TTC</p>
          <p className="font-semibold">{fcfa(total)}</p>
        </div>
        <div className="rounded-xl bg-emerald-50 p-2">
          <p className="text-xs text-muted-foreground">Déjà réglé</p>
          <p className="font-semibold text-emerald-700">{fcfa(paid)}</p>
        </div>
        <div className="rounded-xl bg-amber-50 p-2">
          <p className="text-xs text-muted-foreground">Reste</p>
          <p className="font-semibold">{fcfa(Math.max(total - paid, 0))}</p>
        </div>
      </div>

      {pending ? (
        <p className="mt-4 rounded-xl bg-sky-50 p-3 text-sm">
          Votre paiement de <strong>{fcfa(pending.declaredAmount ?? pending.amount)}</strong> déclaré le {fdatetime(pending.declaredAt)} est en cours de vérification par notre service financier. Vous recevrez votre reçu dès sa confirmation.
        </p>
      ) : due ? (
        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-gold/40 bg-gold/5 p-3 text-sm">
            <p className="font-semibold">
              {paymentRequestKindLabel(due.kind)} à régler : {fcfa(due.amount)}
            </p>
            {due.kind === "acompte" && <p className="text-muted-foreground">L&apos;acompte confirme votre réservation. Le solde est à régler au plus tard au démarrage de la prestation.</p>}
            {due.kind === "solde" && <p className="text-muted-foreground">Le solde est dû dès le démarrage de la prestation.</p>}
            {asked?.message && <p className="mt-1 italic">« {asked.message} »</p>}
          </div>
          {rejected && rejected.decisionNote && !asked && (
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              Votre précédente déclaration n&apos;a pas pu être validée : {rejected.decisionNote}
            </p>
          )}
          <DeclarePaymentForm quoteId={due.doc === "devis" ? due.id : undefined} invoiceId={due.doc === "facture" ? due.id : undefined} amount={due.amount} rest={due.rest} waveLink={waveLink} />
        </div>
      ) : paid >= total && total > 0 ? (
        <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">Entièrement réglé. Merci ! Vos reçus sont ci-dessous.</p>
      ) : null}

      {payments.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Vos règlements</p>
          <ul className="divide-y divide-border text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {fdate(p.paidAt)} · {paymentMethodLabel(p.method)}
                  {p.category ? ` · ${paymentCategoryLabel(p.category)}` : ""}
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-medium">{fcfa(p.amount)}</span>
                  <a href={`/api/recu/${p.id}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-gold hover:underline">
                    Reçu PDF
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {requests.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-xs font-semibold tracking-wide text-muted-foreground uppercase">Historique des demandes</summary>
          <ul className="mt-2 space-y-1.5">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {fdate(r.createdAt)} · {paymentRequestKindLabel(r.kind)} {fcfa(r.declaredAmount ?? r.amount)}
                  {r.status === "rejetee" && r.decisionNote ? ` · ${r.decisionNote}` : ""}
                </span>
                <StatusBadge list={PAYMENT_REQUEST_STATUSES} value={r.status} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
