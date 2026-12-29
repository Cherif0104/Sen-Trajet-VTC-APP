import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, ne, notInArray, or, sql, sum } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { customerAccessForSend } from "./access";
import { accessLines } from "@/lib/whatsapp";
import { getDb, schema, type DB } from "./db";
import { attachQuoteDeposits } from "./deposits";
import { draftNumber, markCustomerClient, nextReference, notifyUser, queueEmail } from "./core";
import { getSettings } from "./settings";
import { emailLayout, type EmailOutcome } from "./email";
import { fcfa, fdate } from "@/lib/format";
import { SITE_URL } from "@/lib/site";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;
type Invoice = typeof schema.invoices.$inferSelect;

export const ACTIVE_INVOICE = ["brouillon", "emise", "partielle", "payee"] as const;

/** Prestations terminées pour un client (location, mise à disposition…) sans facture active. */
export async function billableMissions() {
  const db = await getDb();
  const invoiced = db
    .select({ id: schema.invoices.missionId })
    .from(schema.invoices)
    .where(and(isNotNull(schema.invoices.missionId), inArray(schema.invoices.status, [...ACTIVE_INVOICE])));
  const rows = await db
    .select({
      m: schema.missions,
      customer: schema.customers.fullName,
      company: schema.customers.companyName,
      customerEmail: schema.customers.email,
      vehicle: sql<string | null>`${schema.vehicles.brand} || ' ' || ${schema.vehicles.model}`,
      collected: sql<number>`coalesce((select sum(${schema.missionRevenues.amount}) from ${schema.missionRevenues} where ${schema.missionRevenues.missionId} = ${schema.missions.id}), 0)::int`,
    })
    .from(schema.missions)
    .leftJoin(schema.customers, eq(schema.customers.id, schema.missions.customerId))
    .leftJoin(schema.vehicles, eq(schema.vehicles.id, schema.missions.vehicleId))
    .where(
      and(
        eq(schema.missions.status, "terminee"),
        or(ne(schema.missions.kind, "voyage_commercial"), isNotNull(schema.missions.customerId)),
        notInArray(schema.missions.id, invoiced),
        // Une demande déjà facturée (depuis son devis) couvre ses missions.
        sql`not exists (select 1 from ${schema.invoices} i where i.request_id = ${schema.missions.requestId} and i.status in ('brouillon', 'emise', 'partielle', 'payee'))`,
      ),
    )
    .orderBy(desc(schema.missions.startAt));
  return rows;
}

/** Montant réglé d'une facture : paiements enregistrés + recettes déjà encaissées sur la prestation. */
export async function invoicePaid(conn: Conn, inv: Pick<Invoice, "id" | "missionId">) {
  const [[p], [r]] = await Promise.all([
    conn.select({ v: sum(schema.payments.amount) }).from(schema.payments).where(and(eq(schema.payments.invoiceId, inv.id), eq(schema.payments.direction, "encaissement"))),
    inv.missionId ? conn.select({ v: sum(schema.missionRevenues.amount) }).from(schema.missionRevenues).where(eq(schema.missionRevenues.missionId, inv.missionId)) : Promise.resolve([{ v: 0 }]),
  ]);
  return Number(p?.v ?? 0) + Number(r?.v ?? 0);
}

/** Facture active qui couvre déjà une mission : liée directement, ou via sa demande. */
export async function invoiceOfMission(conn: Conn, m: { id: string; requestId: string | null }) {
  const [row] = await conn
    .select({ id: schema.invoices.id, number: schema.invoices.number, status: schema.invoices.status })
    .from(schema.invoices)
    .where(and(m.requestId ? or(eq(schema.invoices.missionId, m.id), eq(schema.invoices.requestId, m.requestId)) : eq(schema.invoices.missionId, m.id), inArray(schema.invoices.status, [...ACTIVE_INVOICE])))
    .orderBy(desc(schema.invoices.createdAt))
    .limit(1);
  return row ?? null;
}

export const statusForPaid = (paid: number, total: number) => (paid <= 0 ? "emise" : paid < total ? "partielle" : "payee");

export const newShareToken = () => randomBytes(24).toString("base64url");
export const shareUrl = (token: string) => `${SITE_URL}/f/${token}`;

/**
 * Met la facture à disposition du client : espace client, e-mail avec lien de téléchargement.
 * Hors transaction : l'envoi d'e-mail ouvre sa propre connexion.
 */
export async function deliverInvoice(invoiceId: string, opts: { email: boolean }) {
  const conn = await getDb();
  const [inv] = await conn.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (!inv || inv.status === "brouillon" || inv.status === "annulee") return { emailed: false, email: null, url: null };
  let token = inv.shareToken;
  if (!token) {
    token = newShareToken();
    await conn.update(schema.invoices).set({ shareToken: token }).where(eq(schema.invoices.id, inv.id));
  }
  const [c] = inv.customerId ? await conn.select().from(schema.customers).where(eq(schema.customers.id, inv.customerId)) : [];
  await markCustomerClient(conn, inv.customerId);
  await notifyUser(conn, c?.userId, `Facture ${inv.number}`, `${fcfa(inv.total)} TTC${inv.dueAt ? `, échéance ${fdate(inv.dueAt)}` : ""}`, `/espace/factures/${inv.id}`);
  const url = shareUrl(token);
  let email: EmailOutcome | null = null;
  if (opts.email && c?.email) {
    const rest = Math.max(inv.total - inv.amountPaid, 0);
    const access = await customerAccessForSend(c.id, null);
    email = await queueEmail(
      c.email,
      `Facture ${inv.number} — SENTRAJET PREMIUM`,
      emailLayout(
        `Votre facture ${inv.number}`,
        [
          `Bonjour ${c.fullName},`,
          `Veuillez trouver notre facture d'un montant de ${fcfa(inv.total)} TTC${inv.dueAt ? `, à régler avant le ${fdate(inv.dueAt)}` : ""}.`,
          rest === 0 ? "Elle est entièrement réglée : merci." : `Reste à payer : ${fcfa(rest)}.`,
          "Le bouton ci-dessous permet de la télécharger en PDF.",
          ...accessLines(access, "Elle est aussi disponible dans votre espace client").filter(Boolean),
        ],
        { label: "Télécharger la facture", url },
      ),
    );
  }
  const emailed = email === "envoye";
  if (emailed) await conn.update(schema.invoices).set({ sentAt: new Date() }).where(eq(schema.invoices.id, inv.id));
  return { emailed, email, url };
}

/** Recalcule le réglé et le statut d'une facture émise à partir des encaissements réels. */
export async function syncInvoice(conn: Conn, invoiceId: string) {
  const [inv] = await conn.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (!inv || inv.status === "brouillon" || inv.status === "annulee") return;
  const amountPaid = Math.min(await invoicePaid(conn, inv), inv.total);
  await conn.update(schema.invoices).set({ amountPaid, status: statusForPaid(amountPaid, inv.total), updatedAt: new Date() }).where(eq(schema.invoices.id, invoiceId));
}

/** Pages qui affichent une facture, ses paiements ou leurs effets comptables. */
export function revalidateInvoice(id?: string) {
  if (id) revalidatePath(`/admin/factures/${id}`);
  revalidatePath("/admin/factures");
  revalidatePath("/admin/comptabilite");
  revalidatePath("/admin");
  revalidatePath("/espace", "layout");
}

export async function syncMissionInvoices(conn: Conn, missionId: string) {
  const rows = await conn.select({ id: schema.invoices.id }).from(schema.invoices).where(eq(schema.invoices.missionId, missionId));
  for (const r of rows) await syncInvoice(conn, r.id);
}

/**
 * Devis accepté qui couvre une mission : celui cité dans ses consignes (« Selon devis … »), sinon celui
 * de sa demande. Aucun rapprochement approximatif : en cas de doute, la facture se fait à la main.
 */
export async function acceptedQuoteForMission(conn: Conn, m: { customerId: string | null; requestId: string | null; quoteId?: string | null; notes?: string | null }) {
  if (!m.customerId) return null;
  const notInvoiced = sql`not exists (select 1 from ${schema.invoices} i where i.quote_id = ${schema.quotes.id} and i.status <> 'annulee')`;
  const base = and(eq(schema.quotes.status, "accepte"), notInvoiced);
  if (m.quoteId) {
    const [q] = await conn.select().from(schema.quotes).where(and(base, eq(schema.quotes.id, m.quoteId))).limit(1);
    return q ?? null;
  }
  const cited = m.notes?.match(/Selon devis (\S+?)[ .:]/)?.[1];
  if (cited) {
    const [q] = await conn.select().from(schema.quotes).where(and(base, eq(schema.quotes.number, cited), eq(schema.quotes.customerId, m.customerId))).limit(1);
    if (q) return q;
  }
  if (m.requestId) {
    const [q] = await conn.select().from(schema.quotes).where(and(base, eq(schema.quotes.requestId, m.requestId))).orderBy(desc(schema.quotes.respondedAt)).limit(1);
    if (q) return q;
  }
  return null;
}

export type AutoInvoiceResult =
  | { ok: true; id: string; number: string; issued: boolean }
  | { ok: false; reason: "no_customer" | "already_invoiced" | "period_closed" | "no_price" | "not_finished" };

/** Phrase à ajouter au message de clôture. */
export function autoInvoiceMessage(r: AutoInvoiceResult) {
  if (r.ok) return r.issued ? ` Facture ${r.number} émise selon le devis accepté.` : ` Facture ${r.number} préparée en brouillon : vérifiez le montant puis émettez-la.`;
  switch (r.reason) {
    case "period_closed":
      return " Facture non générée : le mois comptable en cours est clôturé. Rouvrez-le ou facturez le mois prochain.";
    case "no_price":
      return " Facture non générée : ni devis accepté ni recette prévue. Facturez-la depuis « Prestations à facturer ».";
    case "no_customer":
      return " Aucune facture : la mission n'a pas de client.";
    default:
      return "";
  }
}

/**
 * Facture générée à la clôture d'une mission pour un client : définitive (émise) quand un devis
 * accepté fixe le prix, brouillon à vérifier quand seule une recette prévue est connue.
 */
export async function autoInvoiceMission(missionId: string, userId: string): Promise<AutoInvoiceResult> {
  const db = await getDb();
  const [m] = await db.select().from(schema.missions).where(eq(schema.missions.id, missionId));
  if (!m || m.status !== "terminee") return { ok: false, reason: "not_finished" };
  if (!m.customerId) return { ok: false, reason: "no_customer" };
  if (await invoiceOfMission(db, m)) return { ok: false, reason: "already_invoiced" };
  const today = new Date().toISOString().slice(0, 10);
  const [closed] = await db.select({ id: schema.accountingClosures.id }).from(schema.accountingClosures).where(eq(schema.accountingClosures.period, today.slice(0, 7)));
  if (closed) return { ok: false, reason: "period_closed" };
  const quote = await acceptedQuoteForMission(db, m);
  if (!quote && !m.expectedRevenue) return { ok: false, reason: "no_price" };
  const { taxRate: defaultTax } = (await getSettings()).finance;
  const dueAt = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
  // La recette prévue est le montant TTC attendu du client : le brouillon en déduit le hors taxes.
  const expectedHt = quote ? 0 : Math.round((m.expectedRevenue! * 100) / (100 + defaultTax));
  const items = quote ? quote.items : [{ label: `Prestation ${m.reference}${[m.pickup, m.destination].filter(Boolean).length ? ` — ${[m.pickup, m.destination].filter(Boolean).join(" → ")}` : ""}`, quantity: 1, unitPrice: expectedHt }];
  const taxRate = quote ? quote.taxRate : defaultTax;
  const totals = quote ? { subtotal: quote.subtotal, taxAmount: quote.taxAmount, total: quote.total } : { subtotal: expectedHt, taxAmount: m.expectedRevenue! - expectedHt, total: m.expectedRevenue! };
  const issued = !!quote;
  const inv = await db.transaction(async (tx) => {
    const number = issued ? await nextReference(tx, "invoice") : draftNumber();
    const [row] = await tx
      .insert(schema.invoices)
      .values({
        number,
        customerId: m.customerId,
        requestId: m.requestId ?? quote?.requestId ?? null,
        quoteId: quote?.id ?? null,
        missionId: m.id,
        items,
        taxRate,
        ...totals,
        ...(quote ? { discountPct: quote.discountPct, discountAmount: quote.discountAmount, discountLabel: quote.discountLabel } : {}),
        status: issued ? "emise" : "brouillon",
        issuedAt: issued ? today : null,
        dueAt,
        shareToken: issued ? newShareToken() : null,
        notes: issued ? `Selon devis ${quote!.number} accepté.` : "Générée à la clôture à partir de la recette prévue : vérifiez le montant avant d'émettre.",
        createdBy: userId,
      })
      .returning({ id: schema.invoices.id, number: schema.invoices.number });
    await attachQuoteDeposits(tx, quote?.id ?? null, row.id);
    if (issued) await syncInvoice(tx, row.id);
    return row;
  });
  if (issued) await deliverInvoice(inv.id, { email: false });
  return { ok: true, ...inv, issued };
}
