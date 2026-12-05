import "server-only";
import { aliasedTable, and, desc, eq, inArray, or } from "drizzle-orm";
import { getDb, schema } from "../db";
import { dueOf, type DocRef } from "../payments";
import { myCustomerIds } from "./client";
import type { CurrentUser } from "../auth";

const requester = aliasedTable(schema.users, "requester");
const decider = aliasedTable(schema.users, "decider");

export type PaymentRequestRow = Awaited<ReturnType<typeof paymentRequestsFor>>[number];

/** Demandes et déclarations de paiement d'un devis (et de sa facture) ou d'une facture, les plus récentes d'abord. */
export async function paymentRequestsFor(ref: DocRef & { alsoInvoiceId?: string | null; alsoQuoteId?: string | null }) {
  const db = await getDb();
  const conds = [
    ref.quoteId ? eq(schema.paymentRequests.quoteId, ref.quoteId) : undefined,
    ref.alsoQuoteId ? eq(schema.paymentRequests.quoteId, ref.alsoQuoteId) : undefined,
    ref.invoiceId ? eq(schema.paymentRequests.invoiceId, ref.invoiceId) : undefined,
    ref.alsoInvoiceId ? eq(schema.paymentRequests.invoiceId, ref.alsoInvoiceId) : undefined,
  ].filter((c) => c !== undefined);
  if (!conds.length) return [];
  return db
    .select({ r: schema.paymentRequests, requestedByName: requester.fullName, decidedByName: decider.fullName })
    .from(schema.paymentRequests)
    .leftJoin(requester, eq(requester.id, schema.paymentRequests.requestedBy))
    .leftJoin(decider, eq(decider.id, schema.paymentRequests.decidedBy))
    .where(or(...conds))
    .orderBy(desc(schema.paymentRequests.createdAt));
}

/** Demandes ouvertes et déclarations d'un client, pour sa fiche et son espace. */
export async function paymentRequestsOfCustomers(customerIds: string[]) {
  if (!customerIds.length) return [];
  const db = await getDb();
  return db
    .select({ r: schema.paymentRequests, quoteNumber: schema.quotes.number, invoiceNumber: schema.invoices.number })
    .from(schema.paymentRequests)
    .leftJoin(schema.quotes, eq(schema.quotes.id, schema.paymentRequests.quoteId))
    .leftJoin(schema.invoices, eq(schema.invoices.id, schema.paymentRequests.invoiceId))
    .where(inArray(schema.paymentRequests.customerId, customerIds))
    .orderBy(desc(schema.paymentRequests.createdAt))
    .limit(60);
}

/** Encaissements d'un client (acomptes sur devis, règlements de factures), avec leur reçu. */
export async function paymentsOfCustomers(customerIds: string[]) {
  if (!customerIds.length) return [];
  const db = await getDb();
  return db
    .select({ p: schema.payments, quoteNumber: schema.quotes.number, invoiceNumber: schema.invoices.number })
    .from(schema.payments)
    .leftJoin(schema.quotes, eq(schema.quotes.id, schema.payments.quoteId))
    .leftJoin(schema.invoices, eq(schema.invoices.id, schema.payments.invoiceId))
    .where(and(eq(schema.payments.direction, "encaissement"), or(inArray(schema.quotes.customerId, customerIds), inArray(schema.invoices.customerId, customerIds))))
    .orderBy(desc(schema.payments.paidAt), desc(schema.payments.createdAt))
    .limit(100);
}

/** Ce que le client a à régler maintenant, document par document. */
export async function clientDues(user: CurrentUser) {
  const db = await getDb();
  const ids = await myCustomerIds(user.id);
  if (!ids.length) return { ids, dues: [] };
  const [quotes, invoices] = await Promise.all([
    db.select({ id: schema.quotes.id }).from(schema.quotes).where(and(inArray(schema.quotes.customerId, ids), inArray(schema.quotes.status, ["envoye", "negociation", "accepte"]))),
    db.select({ id: schema.invoices.id }).from(schema.invoices).where(and(inArray(schema.invoices.customerId, ids), inArray(schema.invoices.status, ["emise", "partielle"]))),
  ]);
  const seen = new Set<string>();
  const dues = [];
  for (const ref of [...invoices.map((i) => ({ invoiceId: i.id })), ...quotes.map((q) => ({ quoteId: q.id }))]) {
    const d = await dueOf(db, ref);
    if (!d || seen.has(`${d.doc}:${d.id}`)) continue;
    seen.add(`${d.doc}:${d.id}`);
    dues.push(d);
  }
  return { ids, dues };
}
