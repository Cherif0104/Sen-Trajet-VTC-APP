import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import { billableMissions } from "../billing";
import { pendingApprovalCount } from "../approvals";
import type { CurrentUser } from "../auth";
import { can } from "@/lib/permissions";
import { fcfa, fdate, isoDayFromNow } from "@/lib/format";
import { isDraftNumber } from "@/lib/file-names";

export type Step = { key: string; group: string; title: string; detail: string; href: string; cta: string; late?: boolean };

export const STEP_GROUPS = ["Validations", "Demandes", "Devis", "Acomptes", "Facturation", "Encaissements", "Catalogue"] as const;

/**
 * Prochaines étapes de chaque dossier, d'un module à l'autre : demande → devis → acompte →
 * facture → encaissement. Chaque ligne mène à l'écran où l'étape se fait en un geste.
 */
export async function nextSteps(user: CurrentUser): Promise<Step[]> {
  const db = await getDb();
  const today = isoDayFromNow(0);
  const steps: Step[] = [];
  const who = (c: { fullName: string | null; companyName: string | null } | null) => c?.companyName || c?.fullName || "client";

  const approvals = await pendingApprovalCount(user);
  if (approvals)
    steps.push({ key: "approvals", group: "Validations", title: `${approvals} demande${approvals > 1 ? "s" : ""} attend${approvals > 1 ? "ent" : ""} votre décision`, detail: "Devis à valider, factures à établir, dépenses, congés…", href: "/admin/validations", cta: "Décider" });

  if (can(user.role, "requests.manage")) {
    const rows = await db.select().from(schema.requests).where(eq(schema.requests.status, "nouvelle")).orderBy(asc(schema.requests.createdAt)).limit(20);
    for (const r of rows)
      steps.push({ key: `req:${r.id}`, group: "Demandes", title: `${r.reference} · ${r.contactName}`, detail: `Reçue le ${fdate(r.createdAt)}${r.destination ? ` · ${[r.pickup, r.destination].filter(Boolean).join(" → ")}` : ""}`, href: `/admin/demandes/${r.id}`, cta: "Préparer le devis" });
  }

  if (can(user.role, "quotes.manage") || can(user.role, "invoices.manage")) {
    const quotes = await db
      .select({ q: schema.quotes, fullName: schema.customers.fullName, companyName: schema.customers.companyName })
      .from(schema.quotes)
      .leftJoin(schema.customers, eq(schema.customers.id, schema.quotes.customerId))
      .where(inArray(schema.quotes.status, ["brouillon", "envoye", "negociation", "accepte"]))
      .orderBy(asc(schema.quotes.createdAt));
    const ids = quotes.map((r) => r.q.id);
    const [invoiced, deposits] = ids.length
      ? await Promise.all([
          db.select({ quoteId: schema.invoices.quoteId }).from(schema.invoices).where(and(inArray(schema.invoices.quoteId, ids), inArray(schema.invoices.status, ["brouillon", "emise", "partielle", "payee"]))),
          db
            .select({ quoteId: schema.payments.quoteId, v: sql<number>`sum(${schema.payments.amount})::int` })
            .from(schema.payments)
            .where(inArray(schema.payments.quoteId, ids))
            .groupBy(schema.payments.quoteId),
        ])
      : [[], []];
    const hasInvoice = new Set(invoiced.map((r) => r.quoteId));
    const received = new Map(deposits.map((r) => [r.quoteId, Number(r.v)]));
    const staleBefore = new Date(Date.now() - 5 * 86_400_000);
    const soon = isoDayFromNow(3);
    for (const { q, ...c } of quotes) {
      const name = who(c);
      if (hasInvoice.has(q.id)) continue;
      if (q.status === "brouillon" && can(user.role, "quotes.manage"))
        steps.push({ key: `qd:${q.id}`, group: "Devis", title: `${q.number} · ${name}`, detail: `Brouillon de ${fcfa(q.total)} TTC${q.validatedAt ? " · validé" : ""}`, href: `/admin/devis/${q.id}`, cta: "Envoyer" });
      if (q.status === "envoye" && can(user.role, "quotes.manage") && ((q.sentAt && q.sentAt < staleBefore) || (q.validUntil && q.validUntil <= soon))) {
        const expired = !!q.validUntil && q.validUntil < today;
        steps.push({ key: `qr:${q.id}`, group: "Devis", title: `${q.number} · ${name}`, detail: expired ? `Validité dépassée le ${fdate(q.validUntil!)}` : q.validUntil && q.validUntil <= soon ? `Expire le ${fdate(q.validUntil)}` : `Sans réponse depuis le ${fdate(q.sentAt!)}`, href: `/admin/devis/${q.id}`, cta: expired ? "Dupliquer ou clore" : "Relancer sur WhatsApp", late: expired });
      }
      const lastStep = q.negotiation.at(-1);
      if (q.status === "negociation" && lastStep?.side === "client" && can(user.role, "quotes.manage"))
        steps.push({ key: `qn:${q.id}`, group: "Devis", title: `${q.number} · ${name}`, detail: `Le client propose ${fcfa(lastStep.amount)} au lieu de ${fcfa(lastStep.previousTotal)}`, href: `/admin/devis/${q.id}`, cta: "Accepter ou contre-proposer", late: true });
      const due = q.depositAmount - (received.get(q.id) ?? 0);
      if ((q.status === "envoye" || q.status === "negociation" || q.status === "accepte") && due > 0)
        steps.push({ key: `qa:${q.id}`, group: "Acomptes", title: `${q.number} · ${name}`, detail: `Acompte attendu : ${fcfa(due)}`, href: `/admin/devis/${q.id}`, cta: "Demander par WhatsApp" });
      if (q.status === "accepte" && can(user.role, "invoices.manage"))
        steps.push({ key: `qi:${q.id}`, group: "Facturation", title: `${q.number} · ${name}`, detail: `Devis accepté de ${fcfa(q.total)} TTC, pas encore facturé`, href: `/admin/factures/nouvelle?devis=${q.id}`, cta: "Établir la facture" });
    }
  }

  if (can(user.role, "invoices.manage") || can(user.role, "quotes.manage")) {
    const pr = schema.paymentRequests;
    const open = await db
      .select({ r: pr, quoteNumber: schema.quotes.number, invoiceNumber: schema.invoices.number, fullName: schema.customers.fullName, companyName: schema.customers.companyName })
      .from(pr)
      .leftJoin(schema.quotes, eq(schema.quotes.id, pr.quoteId))
      .leftJoin(schema.invoices, eq(schema.invoices.id, pr.invoiceId))
      .leftJoin(schema.customers, eq(schema.customers.id, pr.customerId))
      .where(inArray(pr.status, ["declaree", "demandee"]))
      .orderBy(asc(pr.createdAt))
      .limit(40);
    for (const { r, quoteNumber, invoiceNumber, ...c } of open) {
      const href = r.invoiceId ? `/admin/factures/${r.invoiceId}` : `/admin/devis/${r.quoteId}`;
      const doc = invoiceNumber ?? quoteNumber ?? "";
      if (r.status === "declaree" && can(user.role, "invoices.manage"))
        steps.push({ key: `pd:${r.id}`, group: "Encaissements", title: `${doc} · ${who(c)}`, detail: `Paiement de ${fcfa(r.declaredAmount ?? r.amount)} déclaré par le client, justificatif joint`, href, cta: "Vérifier et confirmer", late: true });
      else if (r.status === "demandee" && r.kind === "solde")
        steps.push({ key: `ps:${r.id}`, group: "Encaissements", title: `${doc} · ${who(c)}`, detail: `Solde de ${fcfa(r.amount)} demandé le ${fdate(r.createdAt)}, pas encore réglé`, href, cta: "Relancer", late: r.createdAt < new Date(Date.now() - 86_400_000) });
    }
  }

  if (can(user.role, "invoices.manage")) {
    for (const { m, customer, company } of await billableMissions())
      steps.push({ key: `mi:${m.id}`, group: "Facturation", title: `Mission ${m.reference} · ${company || customer || "client"}`, detail: `Terminée${m.endAt ? ` le ${fdate(m.endAt)}` : ""}, pas encore facturée`, href: "/admin/factures?facturer=1", cta: "Facturer" });
    const invoices = await db
      .select({ i: schema.invoices, fullName: schema.customers.fullName, companyName: schema.customers.companyName })
      .from(schema.invoices)
      .leftJoin(schema.customers, eq(schema.customers.id, schema.invoices.customerId))
      .where(inArray(schema.invoices.status, ["brouillon", "emise", "partielle"]))
      .orderBy(asc(schema.invoices.createdAt));
    for (const { i, ...c } of invoices) {
      const name = who(c);
      if (i.status === "brouillon")
        steps.push({ key: `id:${i.id}`, group: "Facturation", title: `${isDraftNumber(i.number) ? "Facture en brouillon" : i.number} · ${name}`, detail: `${fcfa(i.total)} TTC à vérifier puis émettre`, href: `/admin/factures/${i.id}`, cta: "Émettre" });
      else if (i.dueAt && i.dueAt < today)
        steps.push({ key: `il:${i.id}`, group: "Encaissements", title: `${i.number} · ${name}`, detail: `${fcfa(i.total - i.amountPaid)} restant dû depuis le ${fdate(i.dueAt)}`, href: `/admin/factures/${i.id}`, cta: "Relancer avec le lien Wave", late: true });
      else if (!i.sentAt)
        steps.push({ key: `is:${i.id}`, group: "Encaissements", title: `${i.number} · ${name}`, detail: `Émise, pas encore envoyée au client`, href: `/admin/factures/${i.id}`, cta: "Envoyer sur WhatsApp" });
    }
  }

  if (can(user.role, "vehicles.publish")) {
    const rows = await db.select({ id: schema.vehicles.id, brand: schema.vehicles.brand, model: schema.vehicles.model }).from(schema.vehicles).where(eq(schema.vehicles.publicationStatus, "a_valider")).limit(20);
    for (const v of rows) steps.push({ key: `vp:${v.id}`, group: "Catalogue", title: `${v.brand} ${v.model}`, detail: "Fiche soumise pour mise en ligne", href: `/admin/vehicules/${v.id}`, cta: "Vérifier et publier" });
  }
  if (can(user.role, "reviews.manage")) {
    const r = schema.vehicleReviews;
    const [{ pending, reported }] = await db
      .select({ pending: sql<number>`count(*) filter (where ${r.status} = 'en_attente')::int`, reported: sql<number>`count(*) filter (where ${r.reportCount} > 0 and ${r.status} = 'publie')::int` })
      .from(r);
    if (pending) steps.push({ key: "reviews", group: "Catalogue", title: `${pending} avis client${pending > 1 ? "s" : ""} à modérer`, detail: "Déposés après une prestation terminée", href: "/admin/avis", cta: "Modérer" });
    if (reported) steps.push({ key: "reviews-reported", group: "Catalogue", title: `${reported} avis signalé${reported > 1 ? "s" : ""}`, detail: "Signalés par des visiteurs du site", href: "/admin/avis?filtre=signales", cta: "Examiner", late: true });
  }
  return steps;
}

/** Nombre d'étapes en retard ou en attente, pour le badge du menu. */
export async function nextStepsCount(user: CurrentUser) {
  return (await nextSteps(user)).length;
}

