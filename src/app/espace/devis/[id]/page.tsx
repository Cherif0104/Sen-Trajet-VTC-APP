import { notFound } from "next/navigation";
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { QuoteActions } from "@/components/app/quote-actions";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { FileActions } from "@/components/app/file-actions";
import { DocTotals } from "@/components/app/doc-extras";
import { NegotiationThread } from "@/components/app/negotiation";
import { CounterProposalForm } from "@/components/app/client-payment";
import { ClientPaymentSection } from "@/components/app/client-payment-section";
import { requireRole } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { myCustomerIds } from "@/server/queries/client";
import { activeInvoiceOfQuote, dueOf } from "@/server/payments";
import { getSettings } from "@/server/settings";
import { QUOTE_STATUSES } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import Link from "next/link";

export const metadata = { title: "Devis" };

export default async function MyQuotePage({ params }: PageProps<"/espace/devis/[id]">) {
  const { id } = await params;
  const user = await requireRole("client");
  const db = await getDb();
  const ids = await myCustomerIds(user.id);
  if (!ids.length || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [q] = await db
    .select()
    .from(schema.quotes)
    .where(and(eq(schema.quotes.id, id), inArray(schema.quotes.customerId, ids), ne(schema.quotes.status, "brouillon")));
  if (!q) notFound();
  const invoice = await activeInvoiceOfQuote(db, q.id);
  const [due, requests, payments, settings] = await Promise.all([
    dueOf(db, { quoteId: q.id }),
    db
      .select()
      .from(schema.paymentRequests)
      .where(invoice ? or(eq(schema.paymentRequests.quoteId, q.id), eq(schema.paymentRequests.invoiceId, invoice.id)) : eq(schema.paymentRequests.quoteId, q.id))
      .orderBy(schema.paymentRequests.createdAt),
    db
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.direction, "encaissement"), invoice ? or(eq(schema.payments.quoteId, q.id), eq(schema.payments.invoiceId, invoice.id)) : eq(schema.payments.quoteId, q.id)))
      .orderBy(schema.payments.paidAt),
    getSettings(),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const expired = !!q.validUntil && q.validUntil < today;
  const visibleInvoice = invoice && invoice.status !== "brouillon" ? invoice : null;

  return (
    <>
      <PageHeader
        back={{ href: "/espace/devis", label: "Mes devis" }}
        title={`Devis ${q.number}`}
        description={q.validUntil ? `Valable jusqu'au ${fdate(q.validUntil)}` : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge list={QUOTE_STATUSES} value={q.status} />
            <FileActions src={`/api/pdf/devis/${q.id}`} title={`Devis ${q.number}`} size="sm" />
          </div>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card title="Détail de l'offre">
            <ul className="divide-y divide-border text-sm">
              {q.items.map((it, i) => (
                <li key={i} className="flex justify-between gap-3 py-2">
                  <span>
                    {it.label}
                    <span className="block text-xs text-muted-foreground">
                      {it.quantity} × {fcfa(it.unitPrice)} HT
                    </span>
                  </span>
                  <span className="whitespace-nowrap font-medium">{fcfa(it.quantity * it.unitPrice)}</span>
                </li>
              ))}
            </ul>
            <DocTotals d={q} />
            {q.notes && <p className="mt-4 whitespace-pre-line rounded-xl bg-mist p-3 text-sm">{q.notes}</p>}
          </Card>

          {(q.negotiation.length > 0 || q.status === "envoye" || q.status === "negociation") && (
            <Card title="Votre réponse">
              <div className="space-y-4">
                <NegotiationThread steps={q.negotiation} clientLabel="Vous" />
                {q.status === "negociation" && <p className="rounded-xl bg-amber-50 p-3 text-sm">Votre proposition a bien été transmise. Notre équipe vous répond rapidement : acceptation ou contre-proposition, que vous verrez ici et par e-mail.</p>}
                {q.status === "envoye" &&
                  (expired ? (
                    <p className="text-sm text-muted-foreground">La validité de ce devis est dépassée : contactez-nous pour une offre à jour.</p>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-2">
                        <QuoteActions quoteId={q.id} />
                      </div>
                      <details className="rounded-xl border border-border p-3 open:pb-4">
                        <summary className="cursor-pointer text-sm font-semibold">Le montant ne vous convient pas ? Proposez le vôtre</summary>
                        <div className="mt-3">
                          <CounterProposalForm quoteId={q.id} total={q.total} />
                        </div>
                      </details>
                    </>
                  ))}
                {q.status === "accepte" && <p className="text-sm text-emerald-700">Vous avez accepté ce devis. Merci pour votre confiance !</p>}
                {q.status === "refuse" && <p className="text-sm text-muted-foreground">Ce devis a été refusé.</p>}
              </div>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          {q.status !== "refuse" && q.status !== "expire" && <ClientPaymentSection due={due} requests={requests.reverse()} payments={payments} waveLink={settings.finance.waveLink} total={visibleInvoice?.total ?? q.total} />}
          {visibleInvoice && (
            <Card title="Facture">
              <p className="text-sm">
                Facture <span className="font-mono">{visibleInvoice.number}</span> émise le {fdate(visibleInvoice.issuedAt)}.
              </p>
              <Link href={`/espace/factures/${visibleInvoice.id}`} className="mt-2 inline-block text-sm font-semibold text-gold hover:underline">
                Voir la facture
              </Link>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
