import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, ne, notInArray, or, sql, sum } from "drizzle-orm";
import { getDb, schema, type DB } from "./db";
import { notifyUser, queueEmail } from "./core";
import { emailLayout } from "./email";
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
  if (!inv || inv.status === "brouillon" || inv.status === "annulee") return { emailed: false, url: null };
  let token = inv.shareToken;
  if (!token) {
    token = newShareToken();
    await conn.update(schema.invoices).set({ shareToken: token }).where(eq(schema.invoices.id, inv.id));
  }
  const [c] = inv.customerId ? await conn.select().from(schema.customers).where(eq(schema.customers.id, inv.customerId)) : [];
  await notifyUser(conn, c?.userId, `Facture ${inv.number}`, `${fcfa(inv.total)} TTC${inv.dueAt ? `, échéance ${fdate(inv.dueAt)}` : ""}`, "/espace/factures");
  const url = shareUrl(token);
  let emailed = false;
  if (opts.email && c?.email) {
    const rest = Math.max(inv.total - inv.amountPaid, 0);
    await queueEmail(
      c.email,
      `Facture ${inv.number} — SENTRAJET PREMIUM`,
      emailLayout(
        `Votre facture ${inv.number}`,
        [
          `Bonjour ${c.fullName},`,
          `Veuillez trouver notre facture d'un montant de ${fcfa(inv.total)} TTC${inv.dueAt ? `, à régler avant le ${fdate(inv.dueAt)}` : ""}.`,
          rest === 0 ? "Elle est entièrement réglée : merci." : `Reste à payer : ${fcfa(rest)}.`,
          c.userId ? "Elle est aussi disponible dans votre espace client." : "Le bouton ci-dessous permet de la télécharger en PDF.",
        ],
        { label: "Télécharger la facture", url },
      ),
    );
    emailed = true;
  }
  await conn.update(schema.invoices).set({ sentAt: new Date() }).where(eq(schema.invoices.id, inv.id));
  return { emailed, url };
}

/** Recalcule le réglé et le statut d'une facture émise à partir des encaissements réels. */
export async function syncInvoice(conn: Conn, invoiceId: string) {
  const [inv] = await conn.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
  if (!inv || inv.status === "brouillon" || inv.status === "annulee") return;
  const amountPaid = Math.min(await invoicePaid(conn, inv), inv.total);
  await conn.update(schema.invoices).set({ amountPaid, status: statusForPaid(amountPaid, inv.total), updatedAt: new Date() }).where(eq(schema.invoices.id, invoiceId));
}

export async function syncMissionInvoices(conn: Conn, missionId: string) {
  const rows = await conn.select({ id: schema.invoices.id }).from(schema.invoices).where(eq(schema.invoices.missionId, missionId));
  for (const r of rows) await syncInvoice(conn, r.id);
}
