import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { schema, type DB } from "./db";
import { invoicePaid, invoiceOfMission, syncInvoice } from "./billing";
import { quoteDepositsReceived } from "./deposits";
import { storeFile } from "./files";
import { assertPeriodOpen } from "./accounting";
import { notifyStaff, notifyUser } from "./core";
import { UserError } from "./admin/util";
import { scheduleStatus } from "@/lib/installments";
import { fcfa, fdate } from "@/lib/format";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;

export type DocRef = { quoteId?: string | null; invoiceId?: string | null };
export type Due = {
  doc: "devis" | "facture";
  id: string;
  number: string;
  customerId: string | null;
  total: number;
  paid: number;
  rest: number;
  kind: "acompte" | "solde" | "echeance";
  amount: number;
  quoteId: string | null;
  invoiceId: string | null;
};

export const OPEN_REQUEST = ["demandee", "declaree"] as const;
const todayIso = () => new Date().toISOString().slice(0, 10);

export async function activeInvoiceOfQuote(conn: Conn, quoteId: string) {
  const [inv] = await conn
    .select()
    .from(schema.invoices)
    .where(and(eq(schema.invoices.quoteId, quoteId), inArray(schema.invoices.status, ["brouillon", "emise", "partielle", "payee"])))
    .limit(1);
  return inv ?? null;
}

/**
 * Ce que le client doit régler maintenant sur un devis ou une facture : l'acompte tant qu'il n'est
 * pas couvert, puis l'échéance en cours ou le solde. `full` demande tout le reste (prestation commencée).
 */
export async function dueOf(conn: Conn, ref: DocRef, opts: { full?: boolean } = {}): Promise<Due | null> {
  if (ref.invoiceId) {
    const [inv] = await conn.select().from(schema.invoices).where(eq(schema.invoices.id, ref.invoiceId));
    if (!inv || !["emise", "partielle"].includes(inv.status)) return null;
    const paid = await invoicePaid(conn, inv);
    const rest = inv.total - paid;
    if (rest <= 0) return null;
    const next = opts.full ? undefined : scheduleStatus(inv.schedule, paid, todayIso()).find((x) => x.status !== "payee");
    const amount = next ? Math.min(next.amount - next.covered, rest) : rest;
    return { doc: "facture", id: inv.id, number: inv.number, customerId: inv.customerId, total: inv.total, paid, rest, kind: next && amount < rest ? "echeance" : "solde", amount, quoteId: inv.quoteId, invoiceId: inv.id };
  }
  if (!ref.quoteId) return null;
  const [q] = await conn.select().from(schema.quotes).where(eq(schema.quotes.id, ref.quoteId));
  if (!q) return null;
  const inv = await activeInvoiceOfQuote(conn, q.id);
  if (inv && inv.status !== "brouillon") return dueOf(conn, { invoiceId: inv.id }, opts);
  if (!["envoye", "negociation", "accepte"].includes(q.status)) return null;
  const paid = await quoteDepositsReceived(conn, q.id, { includeInvoiced: true });
  const rest = q.total - paid;
  if (rest <= 0) return null;
  const base = { doc: "devis" as const, id: q.id, number: q.number, customerId: q.customerId, total: q.total, paid, rest, quoteId: q.id, invoiceId: inv?.id ?? null };
  if (!opts.full && q.depositAmount > paid) return { ...base, kind: "acompte", amount: Math.min(q.depositAmount - paid, rest) };
  if (q.status !== "accepte") return null;
  return { ...base, kind: "solde", amount: rest };
}

/**
 * Encaissement client sur un devis (acompte avant facture) ou une facture émise. Mêmes règles que
 * la saisie manuelle : pas de dépassement du reste dû, période comptable ouverte.
 */
export async function recordIncoming(
  tx: Tx,
  input: DocRef & { amount: number; method: string; reference: string | null; paidAt: string; proofFileId?: string | null; notes?: string | null; userId: string; category?: string | null },
) {
  if (!input.amount || input.amount <= 0) throw new UserError("Montant invalide.", { cause: "amount" });
  if (input.paidAt > todayIso()) throw new UserError("La date de paiement ne peut pas être future.", { cause: "paidAt" });
  await assertPeriodOpen(tx, input.paidAt);
  let invoiceId = input.invoiceId ?? null;
  let quoteId = input.quoteId ?? null;
  if (!invoiceId && quoteId) {
    const inv = await activeInvoiceOfQuote(tx, quoteId);
    if (inv?.status === "payee") throw new UserError(`La facture ${inv.number} est déjà entièrement réglée.`);
    if (inv && inv.status !== "brouillon") invoiceId = inv.id;
  }
  if (invoiceId) {
    const [inv] = await tx.select().from(schema.invoices).where(eq(schema.invoices.id, invoiceId));
    if (!inv || !["emise", "partielle"].includes(inv.status)) throw new UserError("La facture doit être émise et non soldée pour enregistrer un paiement.");
    const rest = inv.total - (await invoicePaid(tx, inv));
    if (input.amount > rest) throw new UserError(rest > 0 ? `Le montant dépasse le reste à payer (${fcfa(rest)}).` : "Cette facture est déjà entièrement réglée.", { cause: "amount" });
    const category = input.category ?? (input.amount === rest ? "solde" : inv.schedule.length ? "echeance" : "acompte");
    const [p] = await tx
      .insert(schema.payments)
      .values({ direction: "encaissement", invoiceId, amount: input.amount, method: input.method, reference: input.reference, paidAt: input.paidAt, notes: input.notes ?? null, category, proofFileId: input.proofFileId ?? null, createdBy: input.userId })
      .returning({ id: schema.payments.id });
    await syncInvoice(tx, invoiceId);
    return { paymentId: p.id, invoiceId, quoteId: inv.quoteId, rest: rest - input.amount };
  }
  if (!quoteId) throw new UserError("Document introuvable.");
  const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId));
  if (!q) throw new UserError("Devis introuvable.");
  if (q.status === "refuse" || q.status === "expire" || q.status === "brouillon") throw new UserError("Ce devis n'est pas en cours : aucun versement ne peut y être rattaché.");
  const draft = await activeInvoiceOfQuote(tx, quoteId);
  const received = await quoteDepositsReceived(tx, quoteId, { includeInvoiced: true });
  if (received + input.amount > q.total) throw new UserError(`Le total des versements dépasserait le montant du devis : il reste ${fcfa(Math.max(q.total - received, 0))}.`, { cause: "amount" });
  const category = input.category ?? (received + input.amount >= q.total ? "solde" : "acompte");
  const [p] = await tx
    .insert(schema.payments)
    .values({ direction: "encaissement", quoteId, invoiceId: draft?.id ?? null, amount: input.amount, method: input.method, reference: input.reference, paidAt: input.paidAt, notes: input.notes ?? `${category === "solde" ? "Solde" : "Acompte"} sur devis ${q.number}`, category, proofFileId: input.proofFileId ?? null, createdBy: input.userId })
    .returning({ id: schema.payments.id });
  quoteId = q.id;
  return { paymentId: p.id, invoiceId: draft?.id ?? null, quoteId, rest: q.total - received - input.amount };
}

/** Justificatif d'un paiement : fichier conservé et rattaché à son entité, consultable par les ayants droit. */
export async function storeProofFile(tx: Tx, file: File | null, entityType: "payment" | "payment_request", entityId: string, userId: string) {
  if (!file) return null;
  return storeFile(tx, file, { entityType, entityId, uploadedBy: userId });
}

/** Lien de la page où le client voit le document et peut déclarer son paiement. */
export const clientDocHref = (d: { quoteId?: string | null; invoiceId?: string | null }) => (d.invoiceId ? `/espace/factures/${d.invoiceId}` : `/espace/devis/${d.quoteId}`);

/** Remplace les demandes encore sans réponse du même document : une seule demande ouverte à la fois. */
export async function supersedeOpenRequests(tx: Tx, ref: DocRef) {
  const cond = ref.invoiceId ? eq(schema.paymentRequests.invoiceId, ref.invoiceId) : eq(schema.paymentRequests.quoteId, ref.quoteId!);
  await tx.update(schema.paymentRequests).set({ status: "annulee" }).where(and(cond, eq(schema.paymentRequests.status, "demandee")));
}

export async function customerUser(conn: Conn, customerId: string | null) {
  if (!customerId) return null;
  const [c] = await conn.select({ userId: schema.customers.userId, email: schema.customers.email, fullName: schema.customers.fullName, phone: schema.customers.phone }).from(schema.customers).where(eq(schema.customers.id, customerId));
  return c ?? null;
}

/**
 * Prestation commencée : l'acompte ne faisait que sécuriser la réservation, le solde devient
 * exigible en totalité. Une demande de solde est adressée au client et l'équipe est prévenue.
 */
export async function requireBalanceOnStart(tx: Tx, m: { id: string; reference: string; requestId: string | null }, actorId: string | null) {
  const inv = await invoiceOfMission(tx, m);
  let ref: DocRef | null = inv && inv.status !== "brouillon" ? { invoiceId: inv.id } : null;
  if (!ref && m.requestId) {
    const [q] = await tx
      .select({ id: schema.quotes.id })
      .from(schema.quotes)
      .where(and(eq(schema.quotes.requestId, m.requestId), eq(schema.quotes.status, "accepte")))
      .orderBy(desc(schema.quotes.createdAt))
      .limit(1);
    if (q) ref = { quoteId: q.id };
  }
  if (!ref) return null;
  const due = await dueOf(tx, ref, { full: true });
  if (!due) return null;
  const docCond = due.invoiceId && due.doc === "facture" ? eq(schema.paymentRequests.invoiceId, due.invoiceId) : eq(schema.paymentRequests.quoteId, due.id);
  const [open] = await tx
    .select({ id: schema.paymentRequests.id, kind: schema.paymentRequests.kind, status: schema.paymentRequests.status })
    .from(schema.paymentRequests)
    .where(and(docCond, inArray(schema.paymentRequests.status, [...OPEN_REQUEST])))
    .limit(1);
  if (open?.status === "declaree" || (open && open.kind === "solde")) return due;
  const docRef = due.doc === "facture" ? { invoiceId: due.id } : { quoteId: due.id };
  await supersedeOpenRequests(tx, docRef);
  await tx.insert(schema.paymentRequests).values({
    ...docRef,
    customerId: due.customerId,
    kind: "solde",
    amount: due.rest,
    message: `Prestation ${m.reference} commencée le ${fdate(new Date())} : le solde est à régler intégralement.`,
    requestedBy: actorId,
  });
  const c = await customerUser(tx, due.customerId);
  await notifyUser(tx, c?.userId, `Solde à régler : ${fcfa(due.rest)}`, `Votre prestation a commencé. Merci de régler le solde (${due.doc} ${due.number}).`, clientDocHref(docRef));
  await notifyStaff(tx, "invoices.manage", `Solde exigible : ${fcfa(due.rest)}`, `Prestation ${m.reference} commencée, ${due.doc} ${due.number} non soldé.`, due.doc === "facture" ? `/admin/factures/${due.id}` : `/admin/devis/${due.id}`);
  return due;
}
