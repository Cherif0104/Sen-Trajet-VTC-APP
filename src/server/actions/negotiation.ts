"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema, type DB } from "../db";
import { audit, markCustomerClient, notifyStaff, notifyUser, queueEmail } from "../core";
import { emailLayout } from "../email";
import { revisionOf } from "../documents";
import { depositOf } from "../deposits";
import { myCustomerIds } from "../queries/client";
import type { CurrentUser } from "../auth";
import { adminAction, dateOrNull, int, req, roleAction, str, UserError } from "../admin/util";
import { discountForTarget } from "@/lib/negotiation";
import type { NegotiationStep } from "../db/schema";
import { fcfa } from "@/lib/format";
import { SITE_URL } from "@/lib/site";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Quote = typeof schema.quotes.$inferSelect;

const todayIso = () => new Date().toISOString().slice(0, 10);

function refresh(q: Quote) {
  revalidatePath(`/admin/devis/${q.id}`);
  revalidatePath("/admin/a-traiter");
  if (q.requestId) revalidatePath(`/admin/demandes/${q.requestId}`);
  revalidatePath("/espace", "layout");
}

async function invoiced(tx: Tx | DB, quoteId: string) {
  const [inv] = await tx.select({ number: schema.invoices.number }).from(schema.invoices).where(and(eq(schema.invoices.quoteId, quoteId), inArray(schema.invoices.status, ["brouillon", "emise", "partielle", "payee"]))).limit(1);
  return inv?.number ?? null;
}

/** Porte le devis au montant convenu par une remise ; la version précédente reste dans l'historique. */
async function applyAmount(tx: Tx, q: Quote, amount: number, user: CurrentUser, reason: string, step: NegotiationStep, status: string) {
  const r = discountForTarget(q.items, q.taxRate, amount);
  if (!r.ok) throw new UserError(r.error, { cause: "amount" });
  const deposit = q.depositPct ? depositOf(r.totals.total, { pct: q.depositPct, amount: null }).amount : Math.min(q.depositAmount, r.totals.total);
  await tx
    .update(schema.quotes)
    .set({
      ...r.totals,
      depositAmount: deposit,
      revisions: [...q.revisions, revisionOf(q, user, reason)],
      negotiation: [...q.negotiation, step],
      status,
      ...(status === "accepte" ? { respondedAt: new Date() } : { sentAt: new Date() }),
      updatedAt: new Date(),
    })
    .where(eq(schema.quotes.id, q.id));
  return r.totals.total;
}

async function load(tx: Tx | DB, id: string) {
  const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, id));
  if (!q) throw new UserError("Devis introuvable.");
  return q;
}

async function contact(tx: Tx | DB, q: Quote) {
  const [c] = q.customerId ? await tx.select().from(schema.customers).where(eq(schema.customers.id, q.customerId)) : [];
  const [r] = q.requestId ? await tx.select().from(schema.requests).where(eq(schema.requests.id, q.requestId)) : [];
  return { userId: c?.userId ?? r?.userId ?? null, email: c?.email ?? r?.email ?? null, name: c?.fullName ?? r?.contactName ?? "" };
}

async function proposal(tx: Tx, q: Quote, amount: number, message: string | null, byName: string, userId: string) {
  if (q.status !== "envoye") throw new UserError("Une contre-proposition n'est possible que sur un devis envoyé et en attente de réponse.");
  if (q.validUntil && q.validUntil < todayIso()) throw new UserError("Ce devis a dépassé sa date de validité.");
  if (amount <= 0 || amount >= q.total) throw new UserError(`Proposez un montant inférieur au total actuel (${fcfa(q.total)} TTC).`, { cause: "amount" });
  const step: NegotiationStep = { at: new Date().toISOString(), side: "client", byName, amount, previousTotal: q.total, message };
  const done = await tx
    .update(schema.quotes)
    .set({ status: "negociation", negotiation: [...q.negotiation, step], updatedAt: new Date() })
    .where(and(eq(schema.quotes.id, q.id), eq(schema.quotes.status, "envoye")))
    .returning({ id: schema.quotes.id });
  if (!done.length) throw new UserError("Le devis vient de changer d'état : rechargez la page.");
  const [r] = q.requestId ? await tx.select({ status: schema.requests.status }).from(schema.requests).where(eq(schema.requests.id, q.requestId)) : [];
  if (q.requestId && r)
    await tx.insert(schema.requestHistory).values({ requestId: q.requestId, fromStatus: r.status, toStatus: r.status, note: `Contre-proposition du client sur le devis ${q.number} : ${fcfa(amount)} TTC au lieu de ${fcfa(q.total)}.`, byUserId: userId });
  await notifyStaff(tx, "quotes.manage", `Contre-proposition sur ${q.number}`, `${byName} propose ${fcfa(amount)} TTC (au lieu de ${fcfa(q.total)})`, `/admin/devis/${q.id}`);
}

/* ───────── Espace client ───────── */

export const proposeQuoteAmount = roleAction(["client"], async (user, fd) => {
  const id = req(fd, "quoteId", "Le devis");
  const amount = int(fd, "amount");
  if (!amount) throw new UserError("Indiquez le montant que vous proposez.", { cause: "amount" });
  const message = str(fd, "message")?.slice(0, 1000) ?? null;
  const db = await getDb();
  const ids = await myCustomerIds(user.id);
  const q = await load(db, id);
  if (!q.customerId || !ids.includes(q.customerId)) throw new UserError("Devis introuvable.");
  await db.transaction((tx) => proposal(tx, q, amount, message, user.fullName, user.id));
  await audit(user.id, "quote.counter_client", "quote", q.id, { amount });
  refresh(q);
  return { ok: true, message: "Votre proposition est transmise : notre équipe vous répond rapidement, ici et par e-mail." };
});

/* ───────── Équipe ───────── */

/** Proposition reçue par téléphone ou WhatsApp : saisie par l'équipe pour garder la trace. */
export const recordClientProposal = adminAction("quotes.manage", async (user, fd) => {
  const id = req(fd, "quoteId", "Le devis");
  const amount = int(fd, "amount");
  if (!amount) throw new UserError("Indiquez le montant proposé par le client.", { cause: "amount" });
  const db = await getDb();
  const q = await load(db, id);
  const who = await contact(db, q);
  await db.transaction((tx) => proposal(tx, q, amount, str(fd, "message")?.slice(0, 1000) ?? null, `${who.name || "Client"} (saisi par ${user.fullName})`, user.id));
  await audit(user.id, "quote.counter_client_recorded", "quote", q.id, { amount });
  refresh(q);
  return { ok: true, message: "Proposition du client enregistrée. Acceptez-la ou faites une contre-proposition." };
});

/** Accepter la proposition du client : le devis prend ce montant et passe à « accepté ». */
export const acceptClientProposal = adminAction("quotes.manage", async (user, fd) => {
  const id = req(fd, "quoteId", "Le devis");
  const db = await getDb();
  const q = await load(db, id);
  if (q.status !== "negociation") throw new UserError("Aucune proposition du client n'est en attente sur ce devis.");
  if (await invoiced(db, q.id)) throw new UserError("Ce devis est déjà facturé.");
  const last = q.negotiation.at(-1);
  if (!last || last.side !== "client") throw new UserError("Aucune proposition du client n'est en attente sur ce devis.");
  const who = await contact(db, q);
  const total = await db.transaction(async (tx) => {
    const t = await applyAmount(tx, q, last.amount, user, `Proposition du client acceptée (${fcfa(last.amount)} TTC)`, { at: new Date().toISOString(), side: "agence", byName: user.fullName, amount: last.amount, previousTotal: q.total, message: "Proposition acceptée" }, "accepte");
    await markCustomerClient(tx, q.customerId);
    if (q.requestId) {
      const [r] = await tx.select().from(schema.requests).where(eq(schema.requests.id, q.requestId));
      if (r && !["acceptee", "confirmee", "en_cours", "terminee"].includes(r.status)) {
        await tx.update(schema.requests).set({ status: "acceptee", updatedAt: new Date() }).where(eq(schema.requests.id, r.id));
        await tx.insert(schema.requestHistory).values({ requestId: r.id, fromStatus: r.status, toStatus: "acceptee", note: `Devis ${q.number} accepté au montant proposé par le client (${fcfa(last.amount)} TTC).`, byUserId: user.id });
      }
    }
    await notifyUser(tx, who.userId, `Proposition acceptée : devis ${q.number}`, `Nouveau montant : ${fcfa(t)} TTC`, `/espace/devis/${q.id}`);
    return t;
  });
  if (who.email)
    await queueEmail(
      who.email,
      `Votre proposition est acceptée — devis ${q.number}`,
      emailLayout(`Proposition acceptée`, [`Bonjour ${who.name},`, `Nous acceptons votre proposition : le devis ${q.number} est confirmé pour ${fcfa(total)} TTC.`, "Notre équipe revient vers vous pour l'acompte et l'organisation de la prestation."], who.userId ? { label: "Voir mon devis", url: `${SITE_URL}/espace/devis/${q.id}` } : undefined),
    );
  await audit(user.id, "quote.counter_accept", "quote", q.id, { amount: last.amount });
  refresh(q);
  return { ok: true, message: `Devis accepté à ${fcfa(total)} TTC. Le PDF et l'espace du client sont à jour.` };
});

/** Contre-proposition de l'agence : nouvelle offre adressée au client, qui l'accepte ou la refuse. */
export const counterPropose = adminAction("quotes.manage", async (user, fd) => {
  const id = req(fd, "quoteId", "Le devis");
  const amount = int(fd, "amount");
  if (!amount) throw new UserError("Indiquez le montant de votre contre-proposition.", { cause: "amount" });
  const message = str(fd, "message")?.slice(0, 1000) ?? null;
  const validUntil = dateOrNull(fd, "validUntil");
  if (validUntil && validUntil < todayIso()) throw new UserError("La nouvelle date de validité est déjà passée.", { cause: "validUntil" });
  const db = await getDb();
  const q = await load(db, id);
  if (q.status !== "negociation") throw new UserError("Une contre-proposition répond à une proposition du client en attente.");
  if (await invoiced(db, q.id)) throw new UserError("Ce devis est déjà facturé.");
  const last = q.negotiation.at(-1);
  if (last?.side === "client" && amount < last.amount) throw new UserError(`Le client propose déjà ${fcfa(last.amount)} : acceptez sa proposition plutôt que de descendre plus bas.`, { cause: "amount" });
  if (amount === q.total) throw new UserError("Le montant est identique au devis actuel : indiquez un nouveau montant, ou refusez la proposition.", { cause: "amount" });
  const who = await contact(db, q);
  const total = await db.transaction(async (tx) => {
    const t = await applyAmount(tx, q, amount, user, `Contre-proposition de l'agence (${fcfa(amount)} TTC)`, { at: new Date().toISOString(), side: "agence", byName: user.fullName, amount, previousTotal: q.total, message }, "envoye");
    if (validUntil) await tx.update(schema.quotes).set({ validUntil }).where(eq(schema.quotes.id, q.id));
    await notifyUser(tx, who.userId, `Nouvelle proposition : devis ${q.number}`, `${fcfa(t)} TTC`, `/espace/devis/${q.id}`);
    return t;
  });
  if (who.email)
    await queueEmail(
      who.email,
      `Notre contre-proposition — devis ${q.number}`,
      emailLayout(`Notre contre-proposition`, [`Bonjour ${who.name},`, `Suite à votre proposition, nous pouvons vous proposer ${fcfa(total)} TTC pour le devis ${q.number}${validUntil ? `, valable jusqu'au ${validUntil.split("-").reverse().join("/")}` : ""}.`, ...(message ? [message] : []), who.userId ? "Vous pouvez l'accepter ou la refuser depuis votre espace client." : "Répondez à ce message pour l'accepter."], who.userId ? { label: "Répondre", url: `${SITE_URL}/espace/devis/${q.id}` } : undefined),
    );
  await audit(user.id, "quote.counter_agency", "quote", q.id, { amount });
  refresh(q);
  return { ok: true, message: `Contre-proposition de ${fcfa(total)} TTC envoyée : le devis attend de nouveau la réponse du client.` };
});
