import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { renderCommercialPdf } from "@/server/pdf";
import { loadFileBytes, loadImageBytes } from "@/server/brand-assets";
import { getSettings } from "@/server/settings";
import { invoicePaid } from "@/server/billing";
import { quoteDepositsReceived } from "@/server/deposits";
import { fcfa, fdate } from "@/lib/format";
import { commercialFileName, contentDisposition } from "@/lib/file-names";

type Quote = typeof schema.quotes.$inferSelect;
type Invoice = typeof schema.invoices.$inferSelect;

/** PDF d'un devis ou d'une facture, avec logo et cachet de l'entreprise (sauf document annulé). */
export async function commercialPdfResponse(kind: "devis" | "facture", doc: Quote | Invoice, opts: { download?: boolean } = {}) {
  const db = await getDb();
  const [customer] = doc.customerId ? await db.select().from(schema.customers).where(eq(schema.customers.id, doc.customerId)).limit(1) : [];
  const [request] = doc.requestId
    ? await db.select({ reference: schema.requests.reference }).from(schema.requests).where(eq(schema.requests.id, doc.requestId)).limit(1)
    : [];
  const settings = await getSettings();
  const isQuote = kind === "devis";
  const quote = doc as typeof schema.quotes.$inferSelect;
  const invoice = doc as typeof schema.invoices.$inferSelect;
  const isFinal = doc.status !== "brouillon" && doc.status !== "annulee";
  const paid = isQuote ? await quoteDepositsReceived(db, quote.id, { includeInvoiced: true }) : invoice.status === "brouillon" ? await invoicePaid(db, invoice) : invoice.amountPaid;
  const [logo, stamp] = await Promise.all([
    loadImageBytes(settings.branding.documentLogoUrl),
    doc.status !== "annulee" && settings.documents.applyStamp ? loadFileBytes(settings.branding.stampFileId) : null,
  ]);

  const bytes = await renderCommercialPdf({
    kind: isQuote ? "DEVIS" : "FACTURE",
    number: doc.number,
    date: fdate(isQuote ? quote.createdAt : (invoice.issuedAt ?? invoice.createdAt)),
    secondaryDate: isQuote
      ? quote.validUntil
        ? { label: "Valable jusqu'au", value: fdate(quote.validUntil) }
        : undefined
      : invoice.dueAt
        ? { label: "Échéance", value: fdate(invoice.dueAt) }
        : undefined,
    reference: request?.reference,
    client: {
      name: customer?.fullName ?? "Client",
      company: customer?.companyName,
      email: customer?.email,
      phone: customer?.phone,
      address: [customer?.address, customer?.city].filter(Boolean).join(", ") || null,
    },
    items: doc.items,
    subtotal: doc.subtotal,
    discount: doc.discountAmount ? { amount: doc.discountAmount, pct: doc.discountPct, label: doc.discountLabel } : null,
    taxRate: doc.taxRate,
    taxAmount: doc.taxAmount,
    total: doc.total,
    amountPaid: paid,
    deposit: isQuote && quote.depositAmount ? { amount: quote.depositAmount, pct: quote.depositPct } : null,
    notes: doc.notes,
    scheduleText: !isQuote && invoice.schedule.length ? invoice.schedule.map((s, i) => `${i + 1}. Avant le ${fdate(s.dueDate)} : ${fcfa(s.amount)}`).join("\n") : null,
    settings,
    isFinal,
    logo,
    stamp,
  });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(commercialFileName(kind, doc.number, customer?.companyName ?? customer?.fullName), !!opts.download),
      "Cache-Control": "private, no-store",
    },
  });
}
