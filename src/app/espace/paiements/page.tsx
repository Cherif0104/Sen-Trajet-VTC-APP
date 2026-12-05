import Link from "next/link";
import { Card, DataTable, EmptyState, PageHeader, StatusBadge } from "@/components/app/ui";
import { requireRole } from "@/server/auth";
import { clientDues, paymentRequestsOfCustomers, paymentsOfCustomers } from "@/server/queries/payments";
import { PAYMENT_REQUEST_STATUSES, paymentCategoryLabel, paymentMethodLabel, paymentRequestKindLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";

export const metadata = { title: "Mes paiements" };

const docHref = (r: { quoteId: string | null; invoiceId: string | null }) => (r.invoiceId ? `/espace/factures/${r.invoiceId}` : r.quoteId ? `/espace/devis/${r.quoteId}` : "/espace");

export default async function MyPaymentsPage() {
  const user = await requireRole("client");
  const { ids, dues } = await clientDues(user);
  const [requests, payments] = await Promise.all([paymentRequestsOfCustomers(ids), paymentsOfCustomers(ids)]);
  const pending = requests.filter((x) => x.r.status === "declaree");
  const totalPaid = payments.reduce((s, x) => s + x.p.amount, 0);

  return (
    <>
      <PageHeader title="Mes paiements" description="Ce qu'il reste à régler, vos déclarations en cours de vérification et tous vos reçus." />
      <div className="space-y-6">
        <Card title="À régler maintenant">
          {dues.length ? (
            <ul className="divide-y divide-border">
              {dues.map((d) => (
                <li key={`${d.doc}-${d.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <span>
                    <span className="font-semibold">
                      {paymentRequestKindLabel(d.kind)} · {fcfa(d.amount)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {d.doc === "devis" ? "Devis" : "Facture"} {d.number} · déjà réglé {fcfa(d.paid)} sur {fcfa(d.total)}
                    </span>
                  </span>
                  <Link href={d.doc === "devis" ? `/espace/devis/${d.id}` : `/espace/factures/${d.id}`} className="rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink/90">
                    Payer ou déclarer
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Rien à régler pour le moment.</p>
          )}
          {pending.length > 0 && (
            <p className="mt-3 rounded-xl bg-sky-50 p-3 text-sm">
              {pending.length === 1 ? "1 paiement déclaré est" : `${pending.length} paiements déclarés sont`} en cours de vérification par notre service financier.
            </p>
          )}
        </Card>

        <div>
          <h2 className="mb-3 text-lg font-semibold">
            Mes règlements <span className="text-sm font-normal text-muted-foreground">· {fcfa(totalPaid)} au total</span>
          </h2>
          <DataTable
            columns={[
              { key: "date", label: "Date" },
              { key: "doc", label: "Document" },
              { key: "nature", label: "Nature" },
              { key: "method", label: "Moyen" },
              { key: "amount", label: "Montant" },
              { key: "receipt", label: "", className: "text-right" },
            ]}
            rows={payments.map(({ p, quoteNumber, invoiceNumber }) => ({
              key: p.id,
              cells: {
                date: fdate(p.paidAt),
                doc: (
                  <Link href={docHref(p)} className="font-mono text-xs hover:text-gold">
                    {invoiceNumber ?? quoteNumber ?? "—"}
                  </Link>
                ),
                nature: paymentCategoryLabel(p.category) || "Règlement",
                method: paymentMethodLabel(p.method),
                amount: <span className="font-medium">{fcfa(p.amount)}</span>,
                receipt: (
                  <a href={`/api/recu/${p.id}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-gold hover:underline">
                    Reçu PDF
                  </a>
                ),
              },
            }))}
            empty={<EmptyState title="Aucun règlement" text="Vos acomptes et paiements confirmés apparaîtront ici, chacun avec son reçu." />}
          />
        </div>

        {requests.length > 0 && (
          <div>
            <h2 className="mb-3 text-lg font-semibold">Demandes et déclarations</h2>
            <DataTable
              columns={[
                { key: "date", label: "Date" },
                { key: "doc", label: "Document" },
                { key: "kind", label: "Objet" },
                { key: "amount", label: "Montant" },
                { key: "status", label: "Statut" },
              ]}
              rows={requests.map(({ r, quoteNumber, invoiceNumber }) => ({
                key: r.id,
                cells: {
                  date: fdate(r.createdAt),
                  doc: (
                    <Link href={docHref(r)} className="font-mono text-xs hover:text-gold">
                      {invoiceNumber ?? quoteNumber ?? "—"}
                    </Link>
                  ),
                  kind: (
                    <span>
                      {paymentRequestKindLabel(r.kind)}
                      {r.status === "rejetee" && r.decisionNote && <span className="block text-xs text-destructive">{r.decisionNote}</span>}
                    </span>
                  ),
                  amount: fcfa(r.declaredAmount ?? r.amount),
                  status: <StatusBadge list={PAYMENT_REQUEST_STATUSES} value={r.status} />,
                },
              }))}
            />
          </div>
        )}
      </div>
    </>
  );
}
