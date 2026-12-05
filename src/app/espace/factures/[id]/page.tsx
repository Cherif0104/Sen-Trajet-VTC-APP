import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { FileActions } from "@/components/app/file-actions";
import { DocTotals } from "@/components/app/doc-extras";
import { ClientPaymentSection } from "@/components/app/client-payment-section";
import { requireRole } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { myCustomerIds } from "@/server/queries/client";
import { dueOf } from "@/server/payments";
import { getSettings } from "@/server/settings";
import { INVOICE_STATUSES } from "@/lib/domain";
import { scheduleStatus } from "@/lib/installments";
import { fcfa, fdate } from "@/lib/format";

export const metadata = { title: "Facture" };

export default async function MyInvoicePage({ params }: PageProps<"/espace/factures/[id]">) {
  const { id } = await params;
  const user = await requireRole("client");
  const db = await getDb();
  const ids = await myCustomerIds(user.id);
  if (!ids.length || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [inv] = await db
    .select()
    .from(schema.invoices)
    .where(and(eq(schema.invoices.id, id), inArray(schema.invoices.customerId, ids), ne(schema.invoices.status, "brouillon")));
  if (!inv) notFound();
  const [due, requests, payments, settings] = await Promise.all([
    dueOf(db, { invoiceId: inv.id }),
    db
      .select()
      .from(schema.paymentRequests)
      .where(inv.quoteId ? or(eq(schema.paymentRequests.invoiceId, inv.id), eq(schema.paymentRequests.quoteId, inv.quoteId)) : eq(schema.paymentRequests.invoiceId, inv.id))
      .orderBy(schema.paymentRequests.createdAt),
    db
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.direction, "encaissement"), eq(schema.payments.invoiceId, inv.id)))
      .orderBy(schema.payments.paidAt),
    getSettings(),
  ]);
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const schedule = inv.schedule.length ? scheduleStatus(inv.schedule, paid, new Date().toISOString().slice(0, 10)) : [];

  return (
    <>
      <PageHeader
        back={{ href: "/espace/factures", label: "Mes factures" }}
        title={`Facture ${inv.number}`}
        description={`Émise le ${fdate(inv.issuedAt)}${inv.dueAt ? ` · échéance ${fdate(inv.dueAt)}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge list={INVOICE_STATUSES} value={inv.status} />
            <FileActions src={`/api/pdf/facture/${inv.id}`} title={`Facture ${inv.number}`} size="sm" />
          </div>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card title="Détail">
            <ul className="divide-y divide-border text-sm">
              {inv.items.map((it, i) => (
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
            <DocTotals d={inv} />
          </Card>
          {schedule.length > 0 && (
            <Card title="Échéancier">
              <ul className="divide-y divide-border text-sm">
                {schedule.map((s, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2">
                    <span>
                      Échéance {i + 1} · {fdate(s.dueDate)}
                    </span>
                    <span className={s.status === "payee" ? "text-emerald-700" : s.status === "en_retard" ? "text-destructive" : ""}>
                      {fcfa(s.amount)} {s.status === "payee" ? "· réglée" : s.status === "en_retard" ? "· en retard" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {inv.quoteId && (
            <Link href={`/espace/devis/${inv.quoteId}`} className="inline-block text-sm font-semibold text-gold hover:underline">
              Voir le devis d&apos;origine
            </Link>
          )}
        </div>
        <div className="space-y-6">
          {inv.status !== "annulee" && <ClientPaymentSection due={due} requests={requests.reverse()} payments={payments} waveLink={settings.finance.waveLink} total={inv.total} />}
          {inv.status === "payee" && (
            <Card title="Facture acquittée">
              <p className="text-sm text-muted-foreground">Votre facture est entièrement réglée. Le PDF ci-dessus fait foi et chaque règlement dispose de son reçu.</p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
