import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { InvoiceForm } from "@/components/app/invoice-form";
import { Card, KeyValues, PageHeader, StatusBadge } from "@/components/app/ui";
import { isDraftNumber } from "@/lib/file-names";
import { NextStep } from "@/components/app/next-step";
import { accessReminder, autoSpaceAccess } from "@/server/access";
import { requirePermission } from "@/server/auth";
import { SuperAdminBar } from "@/components/app/super-admin-bar";
import { can } from "@/lib/permissions";
import { getDb, schema } from "@/server/db";
import { cancelInvoice, deleteDraftInvoice, issueInvoice, saveInvoiceNotes } from "@/server/actions/admin-finance";
import { DocNotesForm, DocTotals, RevisionsCard } from "@/components/app/doc-extras";
import { InvoicePayment, InvoiceSchedule, InvoiceShare } from "@/components/app/billing-forms";
import { scheduleStatus } from "@/lib/installments";
import { shareUrl } from "@/server/billing";
import { INVOICE_STATUSES, paymentCategoryLabel, paymentMethodLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { FileActions } from "@/components/app/file-actions";
import { WhatsAppComposer } from "@/components/app/whatsapp-composer";
import { getSettings } from "@/server/settings";
import { invoiceTemplates } from "@/lib/whatsapp";
import { PaymentRequestsCard } from "@/components/app/payment-requests";
import { FileLink } from "@/components/app/file-actions";
import { dueOf } from "@/server/payments";
import { paymentRequestsFor } from "@/server/queries/payments";

export default async function InvoiceDetail({ params }: PageProps<"/admin/factures/[id]">) {
  const user = await requirePermission("invoices.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.id, id)).limit(1);
  if (!inv) notFound();
  const [customer, payments, quote, request, mission, collected] = await Promise.all([
    inv.customerId ? db.select().from(schema.customers).where(eq(schema.customers.id, inv.customerId)).then((r) => r[0]) : undefined,
    db.select().from(schema.payments).where(eq(schema.payments.invoiceId, id)).orderBy(desc(schema.payments.paidAt)),
    inv.quoteId ? db.select({ id: schema.quotes.id, number: schema.quotes.number }).from(schema.quotes).where(eq(schema.quotes.id, inv.quoteId)).then((r) => r[0]) : undefined,
    inv.requestId ? db.select({ id: schema.requests.id, reference: schema.requests.reference }).from(schema.requests).where(eq(schema.requests.id, inv.requestId)).then((r) => r[0]) : undefined,
    inv.missionId ? db.select({ id: schema.missions.id, reference: schema.missions.reference }).from(schema.missions).where(eq(schema.missions.id, inv.missionId)).then((r) => r[0]) : undefined,
    inv.missionId
      ? db
          .select({ id: schema.missionRevenues.id, amount: schema.missionRevenues.amount, method: schema.missionRevenues.paymentMethod, at: schema.missionRevenues.receivedAt, label: schema.missionRevenues.label })
          .from(schema.missionRevenues)
          .where(eq(schema.missionRevenues.missionId, inv.missionId))
      : Promise.resolve([]),
  ]);
  // Montant réglé recalculé à partir des encaissements et des recettes de la prestation.
  inv.amountPaid = payments.filter((p) => p.direction === "encaissement").reduce((s, p) => s + p.amount, 0) + collected.reduce((s, r) => s + r.amount, 0);
  const [due, payRequests] = await Promise.all([dueOf(db, { invoiceId: inv.id }), paymentRequestsFor({ invoiceId: inv.id, alsoQuoteId: inv.quoteId })]);
  const remaining = inv.total - inv.amountPaid;
  const draft = inv.status === "brouillon";
  const next = scheduleStatus(inv.schedule, inv.amountPaid, new Date().toISOString().slice(0, 10)).find((x) => x.status !== "payee");
  const nextDue = next ? Math.min(next.amount - next.covered, remaining) : null;
  const settings = await getSettings();
  const today = new Date().toISOString().slice(0, 10);
  const access = customer ? await accessReminder(customer.userId ?? (await autoSpaceAccess("client", customer.id, user.id))) : null;
  const waTemplates =
    inv.shareToken && inv.status !== "annulee"
      ? invoiceTemplates({
          name: customer?.fullName,
          number: inv.number,
          total: inv.total,
          paid: inv.amountPaid,
          url: shareUrl(inv.shareToken),
          dueAt: inv.dueAt,
          overdue: !!inv.dueAt && inv.dueAt < today && remaining > 0,
          waveLink: settings.finance.waveLink,
          access,
        })
      : null;
  return (
    <>
      {can(user.role, "data.correct") && <SuperAdminBar type="invoice" id={inv.id} what={`la facture ${inv.number} et ses paiements`} backToDraft={inv.status !== "brouillon"} />}
      <PageHeader
        back={{ href: "/admin/factures", label: "Facturation" }}
        title={isDraftNumber(inv.number) ? "Facture en brouillon" : `Facture ${inv.number}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge list={INVOICE_STATUSES} value={inv.status} />
            {inv.issuedAt && `Émise le ${fdate(inv.issuedAt)}`}
            {quote && (
              <a href={`/admin/devis/${quote.id}`} className="text-gold hover:underline">
                · Devis {quote.number}
              </a>
            )}
            {mission && (
              <a href={`/admin/missions/${mission.id}`} className="text-gold hover:underline">
                · Prestation {mission.reference}
              </a>
            )}
            {request && (
              <a href={`/admin/demandes/${request.id}`} className="text-gold hover:underline">
                · Demande {request.reference}
              </a>
            )}
          </span>
        }
        actions={
          <>
            <FileActions src={`/api/pdf/facture/${inv.id}`} title={isDraftNumber(inv.number) ? "Facture en brouillon" : `Facture ${inv.number}`} viewLabel="Voir le PDF" />
            {waTemplates && <WhatsAppComposer kind="facture" id={inv.id} phone={customer?.phone ?? null} templates={waTemplates} initial={remaining > 0 && inv.sentAt ? "paiement" : "facture"} label={remaining > 0 ? "WhatsApp et paiement Wave" : "WhatsApp"} />}
            {draft && (
              <ConfirmActionButton action={issueInvoice} fields={{ id: inv.id }} confirm={`Émettre cette facture (${fcfa(inv.total)} TTC) ? ${isDraftNumber(inv.number) ? "Elle reçoit le prochain numéro officiel de la suite des factures. " : ""}Le client sera notifié. Une correction restera possible, avec son motif.`}>
                Émettre la facture
              </ConfirmActionButton>
            )}
            {inv.status !== "annulee" && inv.amountPaid === 0 && (
              <ConfirmActionButton action={cancelInvoice} fields={{ id: inv.id }} confirm="Annuler cette facture ? Elle restera dans l'historique." variant="ghost" className="text-destructive">
                Annuler
              </ConfirmActionButton>
            )}
          </>
        }
      />
      <NextStep user={user} id={inv.id} self={`/admin/factures/${inv.id}`} />
      {draft ? (
        <div className="space-y-4">
          <Card title="Modifier le brouillon">
            <InvoiceForm invoice={inv} defaults={{ taxRate: inv.taxRate }} />
          </Card>
          {payments.length > 0 && (
            <Card title="Acomptes déjà reçus">
              <ul className="divide-y divide-border text-sm">
                {payments.map((p) => (
                  <li key={p.id} className="flex justify-between py-2">
                    <span>
                      {fdate(p.paidAt)} · {paymentMethodLabel(p.method)}
                      {p.reference ? ` · ${p.reference}` : ""}
                    </span>
                    <span className="font-medium">{fcfa(p.amount)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">Reportés du devis : ils seront déduits du reste à payer dès l&apos;émission et figurent déjà sur le PDF.</p>
            </Card>
          )}
          <div className="flex justify-end">
            <ConfirmActionButton action={deleteDraftInvoice} fields={{ id: inv.id }} confirm={payments.length ? "Supprimer ce brouillon ? Les acomptes reçus retournent sur le devis." : "Supprimer définitivement ce brouillon ?"} variant="ghost" className="text-destructive">
              Supprimer le brouillon
            </ConfirmActionButton>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
          <Card title="Détail">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="pb-2 font-medium">Désignation</th>
                  <th className="pb-2 text-right font-medium">Qté</th>
                  <th className="pb-2 text-right font-medium">PU HT</th>
                  <th className="pb-2 text-right font-medium">Total HT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {inv.items.map((it, i) => (
                  <tr key={i}>
                    <td className="py-2">{it.label}</td>
                    <td className="py-2 text-right">{it.quantity}</td>
                    <td className="py-2 text-right">{fcfa(it.unitPrice)}</td>
                    <td className="py-2 text-right">{fcfa(it.quantity * it.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <DocTotals d={inv}>
              <p className="flex justify-between text-emerald-700"><span>Déjà réglé</span><span>{fcfa(inv.amountPaid)}</span></p>
              <p className="flex justify-between font-semibold"><span>Reste dû</span><span>{fcfa(remaining)}</span></p>
            </DocTotals>
            {inv.status !== "annulee" && (
              <details className="mt-5 rounded-xl border border-border p-3 open:pb-4">
                <summary className="cursor-pointer text-sm font-semibold">Corriger la facture (lignes, remise, client, échéance)</summary>
                <p className="mt-2 mb-4 text-xs text-muted-foreground">
                  Le numéro reste le même ; la version précédente et le motif sont gardés dans l&apos;historique. Le PDF et le lien du client sont mis à jour aussitôt.
                  {inv.amountPaid > 0 ? ` Le nouveau total ne peut pas être inférieur aux ${fcfa(inv.amountPaid)} déjà réglés.` : ""}
                </p>
                <InvoiceForm invoice={inv} defaults={{ taxRate: inv.taxRate }} />
              </details>
            )}
          </Card>
          <div className="space-y-6">
            {inv.status !== "annulee" && <DocNotesForm action={saveInvoiceNotes} id={inv.id} notes={inv.notes} title="Mentions et conditions" hint="Modifiables à tout moment : le PDF de la facture est mis à jour dès l'enregistrement." />}
            <RevisionsCard revisions={inv.revisions} />
            <Card title="Client">
              <KeyValues
                className="sm:grid-cols-1"
                items={[
                  ["Client", customer ? <a key="c" href={`/admin/clients/${customer.id}`} className="text-gold hover:underline">{customer.companyName ?? customer.fullName}</a> : "—"],
                  ["E-mail", customer?.email],
                  ["Échéance", inv.dueAt ? fdate(inv.dueAt) : null],
                ]}
              />
            </Card>
            {inv.shareToken && inv.status !== "annulee" && (
              <Card title="Mettre à disposition du client">
                <p className="mb-3 text-sm text-muted-foreground">
                  {inv.sentAt ? `Dernier envoi le ${fdate(inv.sentAt)}.` : "Pas encore envoyée."}{" "}
                  {customer?.userId ? "Le client la retrouve aussi dans son espace." : "Le client n'a pas de compte : le lien ci-dessous lui permet de télécharger le PDF."}
                </p>
                <InvoiceShare id={inv.id} url={shareUrl(inv.shareToken)} phone={customer?.phone ?? null} emailed={!!inv.sentAt} templates={waTemplates ?? []} />
              </Card>
            )}
            {["emise", "partielle"].includes(inv.status) && (
              <Card title="Statut du paiement">
                <InvoicePayment id={inv.id} total={inv.total} paid={inv.amountPaid} nextDue={nextDue} />
              </Card>
            )}
            {inv.status !== "annulee" && (payRequests.length > 0 || due) && (
              <PaymentRequestsCard due={due} rows={payRequests} docRef={{ invoiceId: inv.id }} canRequest={can(user.role, "quotes.manage") || can(user.role, "invoices.manage")} canConfirm={can(user.role, "invoices.manage")} />
            )}
            {inv.status !== "annulee" && (inv.status !== "payee" || inv.schedule.length > 0) && (
              <Card title="Échéancier de paiement">
                <InvoiceSchedule id={inv.id} total={inv.total} paid={inv.amountPaid} schedule={inv.schedule} editable={inv.status !== "payee"} />
              </Card>
            )}
            <Card title="Paiements reçus">
              {payments.length === 0 && collected.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun paiement.</p>
              ) : (
                <ul className="-my-2 divide-y divide-border text-sm">
                  {collected.map((r) => (
                    <li key={r.id} className="flex items-center justify-between py-2.5">
                      <span>
                        {fdate(r.at)} · {paymentMethodLabel(r.method)}
                        <span className="block text-xs text-muted-foreground">Encaissé pendant la prestation {mission?.reference}{r.label ? ` · ${r.label}` : ""}</span>
                      </span>
                      <span className="font-medium">{fcfa(r.amount)}</span>
                    </li>
                  ))}
                  {payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                      <span>
                        {fdate(p.paidAt)} · {paymentMethodLabel(p.method)}
                        {p.category && ` · ${paymentCategoryLabel(p.category)}`}
                        {p.reference && <span className="block text-xs text-muted-foreground">{p.reference}</span>}
                        <span className="mt-0.5 flex gap-3 text-xs">
                          {p.direction === "encaissement" && (
                            <a href={`/api/recu/${p.id}`} target="_blank" rel="noreferrer" className="text-gold hover:underline">
                              Reçu{p.receiptNumber ? ` ${p.receiptNumber}` : ""}
                            </a>
                          )}
                          {p.proofFileId && (
                            <FileLink src={`/api/files/${p.proofFileId}`} title="Justificatif" className="text-gold hover:underline">
                              Justificatif
                            </FileLink>
                          )}
                        </span>
                      </span>
                      <span className="font-medium">{fcfa(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
