import { and, eq, lte, or, lt, sum } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { getCurrentUser } from "@/server/auth";
import { myCustomerIds } from "@/server/queries/client";
import { audit, nextReference } from "@/server/core";
import { renderReceiptPdf } from "@/server/pdf";
import { loadFileBytes, loadImageBytes } from "@/server/brand-assets";
import { getSettings } from "@/server/settings";
import { can } from "@/lib/permissions";
import { contentDisposition, fileSlug } from "@/lib/file-names";
import { paymentCategoryLabel, paymentMethodLabel } from "@/lib/domain";
import { fdate } from "@/lib/format";

/** Reçu d'un encaissement client : numéroté à la première édition, puis identique à chaque téléchargement. */
export async function GET(req: Request, ctx: RouteContext<"/api/recu/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Introuvable", { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new Response("Authentification requise", { status: 401 });
  const db = await getDb();
  const [p] = await db.select().from(schema.payments).where(eq(schema.payments.id, id));
  if (!p || p.direction !== "encaissement" || (!p.invoiceId && !p.quoteId)) return new Response("Introuvable", { status: 404 });
  const [inv] = p.invoiceId ? await db.select().from(schema.invoices).where(eq(schema.invoices.id, p.invoiceId)) : [];
  const [quote] = p.quoteId ? await db.select().from(schema.quotes).where(eq(schema.quotes.id, p.quoteId)) : [];
  const doc = inv && inv.status !== "brouillon" ? inv : (quote ?? inv);
  if (!doc) return new Response("Introuvable", { status: 404 });
  if (!can(user.role, "invoices.manage") && !can(user.role, "quotes.manage")) {
    const ids = user.role === "client" ? await myCustomerIds(user.id) : [];
    if (!doc.customerId || !ids.includes(doc.customerId)) return new Response("Accès refusé", { status: 403 });
  }

  let number = p.receiptNumber;
  if (!number) {
    number = await db.transaction(async (tx) => {
      const [cur] = await tx.select({ n: schema.payments.receiptNumber }).from(schema.payments).where(eq(schema.payments.id, p.id));
      if (cur?.n) return cur.n;
      const n = await nextReference(tx, "receipt");
      await tx.update(schema.payments).set({ receiptNumber: n }).where(eq(schema.payments.id, p.id));
      return n;
    });
  }

  const isInvoice = doc === inv;
  const before = or(lt(schema.payments.paidAt, p.paidAt), and(eq(schema.payments.paidAt, p.paidAt), lte(schema.payments.createdAt, p.createdAt)));
  const [[paidRow], [collected]] = await Promise.all([
    db
      .select({ v: sum(schema.payments.amount) })
      .from(schema.payments)
      .where(and(eq(schema.payments.direction, "encaissement"), isInvoice ? eq(schema.payments.invoiceId, inv!.id) : eq(schema.payments.quoteId, quote!.id), before)),
    isInvoice && inv!.missionId
      ? db.select({ v: sum(schema.missionRevenues.amount) }).from(schema.missionRevenues).where(eq(schema.missionRevenues.missionId, inv!.missionId))
      : Promise.resolve([{ v: 0 }]),
  ]);
  const paidToDate = Number(paidRow?.v ?? 0) + Number(collected?.v ?? 0);
  const [customer] = doc.customerId ? await db.select().from(schema.customers).where(eq(schema.customers.id, doc.customerId)) : [];
  const settings = await getSettings();
  const [logo, stamp] = await Promise.all([loadImageBytes(settings.branding.documentLogoUrl), settings.documents.applyStamp ? loadFileBytes(settings.branding.stampFileId) : null]);
  const nature = paymentCategoryLabel(p.category) || (isInvoice ? "Règlement" : "Acompte");
  const bytes = await renderReceiptPdf({
    number,
    issuedOn: fdate(new Date()),
    client: { name: customer?.fullName ?? "Client", company: customer?.companyName, phone: customer?.phone, email: customer?.email },
    amount: p.amount,
    paidOn: fdate(p.paidAt),
    method: paymentMethodLabel(p.method),
    reference: p.reference,
    purpose: `${nature} — ${isInvoice ? "facture" : "devis"} ${doc.number}`,
    docLabel: `${isInvoice ? "de la facture" : "du devis"} ${doc.number}`,
    docTotal: doc.total,
    paidToDate,
    settled: paidToDate >= doc.total,
    settings,
    logo,
    stamp,
  });
  await audit(user.id, "pdf.recu", "payment", p.id);
  const who = fileSlug(customer?.companyName ?? customer?.fullName);
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(`${number}${who ? `_${who}` : ""}.pdf`, new URL(req.url).searchParams.has("download")),
      "Cache-Control": "private, no-store",
    },
  });
}
