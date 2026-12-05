import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { schema, type DB } from "./db";
import { draftNumber, notifyUser } from "./core";
import { attachQuoteDeposits } from "./deposits";
import { mergeSettings } from "@/lib/site-content";
import { fcfa } from "@/lib/format";

type Conn = DB | Parameters<Parameters<DB["transaction"]>[0]>[0];
type Quote = typeof schema.quotes.$inferSelect;

/** Passe le devis à « envoyé », fait avancer la demande liée et prévient le client dans son espace. */
export async function markQuoteSent(
  tx: Conn,
  q: Quote,
  userId: string,
  ctx: { customer?: { userId: string | null } | null; request?: typeof schema.requests.$inferSelect | null; channel?: string },
) {
  const resend = q.status === "envoye" || q.status === "negociation";
  const r = ctx.request;
  await tx.update(schema.quotes).set({ status: "envoye", sentAt: new Date(), updatedAt: new Date() }).where(eq(schema.quotes.id, q.id));
  if (!resend && r && ["nouvelle", "en_attente", "verification", "devis_envoye"].includes(r.status)) {
    await tx.update(schema.requests).set({ status: "attente_client", updatedAt: new Date() }).where(eq(schema.requests.id, r.id));
    await tx.insert(schema.requestHistory).values({
      requestId: r.id,
      fromStatus: r.status,
      toStatus: "attente_client",
      note: `Devis ${q.number} envoyé${ctx.channel ? ` par ${ctx.channel}` : ""} (${fcfa(q.total)} TTC).`,
      byUserId: userId,
    });
  }
  if (!resend) await notifyUser(tx, ctx.customer?.userId ?? r?.userId, `Nouveau devis ${q.number}`, `Montant : ${fcfa(q.total)} TTC`, `/espace/devis/${q.id}`);
}

/** Facture en brouillon établie à partir d'un devis accepté, acomptes reportés. Ne crée rien si une facture active existe. */
export async function invoiceFromQuote(tx: Conn, quoteId: string, userId: string): Promise<string | null> {
  const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId));
  if (!q) return null;
  const [existing] = await tx
    .select({ id: schema.invoices.id })
    .from(schema.invoices)
    .where(and(eq(schema.invoices.quoteId, quoteId), inArray(schema.invoices.status, ["brouillon", "emise", "partielle", "payee"])));
  if (existing) return existing.id;
  // Lu dans la transaction : une requête hors transaction attendrait sa fin (PGlite n'a qu'une connexion).
  const settings = mergeSettings(await tx.select({ key: schema.settings.key, value: schema.settings.value }).from(schema.settings));
  const [row] = await tx
    .insert(schema.invoices)
    .values({
      number: draftNumber(),
      customerId: q.customerId,
      quoteId: q.id,
      requestId: q.requestId,
      items: q.items,
      taxRate: q.taxRate,
      subtotal: q.subtotal,
      taxAmount: q.taxAmount,
      total: q.total,
      discountPct: q.discountPct,
      discountAmount: q.discountAmount,
      discountLabel: q.discountLabel,
      dueAt: new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10),
      notes: [`Selon devis ${q.number} accepté.`, settings.finance.paymentTerms].filter(Boolean).join("\n"),
      createdBy: userId,
    })
    .returning({ id: schema.invoices.id });
  await attachQuoteDeposits(tx, q.id, row.id);
  return row.id;
}
