"use server";

import { isCrossSite, CROSS_SITE } from "../admin/util";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { customerAccessForSend } from "../access";
import { getDb, schema } from "../db";
import { audit, notifyUser } from "../core";
import { OPEN_REQUEST, clientDocHref, customerUser, dueOf } from "../payments";
import { paymentRequestKindLabel } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { assertPermission } from "../auth";
import { markQuoteSent } from "../quotes";

/**
 * Trace un envoi par WhatsApp. Envoyer un devis en brouillon le fait passer à « envoyé »,
 * comme un envoi par e-mail : son lien devient consultable par le client.
 */
export type WaKind = "devis" | "facture" | "versement" | "proprietaire" | "fournisseur" | "document";

export async function logWhatsApp(kind: WaKind, id: string, template: string): Promise<{ ok: boolean; message?: string }> {
  if (await isCrossSite()) return { ok: false, message: CROSS_SITE };
  if (kind !== "devis" && kind !== "facture") return logOtherWhatsApp(kind, id, template);
  const user = await assertPermission(kind === "devis" ? "quotes.manage" : "invoices.manage");
  const db = await getDb();
  if (kind === "devis") {
    const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, id));
    if (!q) return { ok: false, message: "Devis introuvable." };
    if (q.status === "brouillon" && (template === "devis" || template === "acompte")) {
      const [c] = q.customerId ? await db.select().from(schema.customers).where(eq(schema.customers.id, q.customerId)) : [];
      const [r] = q.requestId ? await db.select().from(schema.requests).where(eq(schema.requests.id, q.requestId)) : [];
      await db.transaction((tx) => markQuoteSent(tx, q, user.id, { customer: c, request: r, channel: "WhatsApp" }));
    }
  }
  // Chaque modèle de facture contient le lien de la facture : le client l'a reçue.
  if (kind === "facture") await db.update(schema.invoices).set({ sentAt: new Date() }).where(and(eq(schema.invoices.id, id), isNull(schema.invoices.sentAt)));
  const [doc] =
    kind === "devis"
      ? await db.select({ customerId: schema.quotes.customerId }).from(schema.quotes).where(eq(schema.quotes.id, id))
      : await db.select({ customerId: schema.invoices.customerId }).from(schema.invoices).where(eq(schema.invoices.id, id));
  await customerAccessForSend(doc?.customerId, user.id);
  // Une demande d'acompte ou de paiement envoyée par WhatsApp apparaît aussi dans l'espace client,
  // où il déclare son règlement.
  let requested: string | null = null;
  if ((kind === "devis" && template === "acompte") || (kind === "facture" && template === "paiement")) {
    const ref = kind === "devis" ? { quoteId: id } : { invoiceId: id };
    const cond = kind === "devis" ? eq(schema.paymentRequests.quoteId, id) : eq(schema.paymentRequests.invoiceId, id);
    const [open] = await db.select({ id: schema.paymentRequests.id }).from(schema.paymentRequests).where(and(cond, inArray(schema.paymentRequests.status, [...OPEN_REQUEST])));
    const due = open ? null : await dueOf(db, ref);
    if (due) {
      const docRef = due.doc === "facture" ? { invoiceId: due.id } : { quoteId: due.id };
      const c = await customerUser(db, due.customerId);
      await db.transaction(async (tx) => {
        await tx.insert(schema.paymentRequests).values({ ...docRef, customerId: due.customerId, kind: due.kind, amount: due.amount, message: "Demande envoyée par WhatsApp.", requestedBy: user.id });
        await notifyUser(tx, c?.userId, `${paymentRequestKindLabel(due.kind)} à régler : ${fcfa(due.amount)}`, `${due.doc === "facture" ? "Facture" : "Devis"} ${due.number}`, clientDocHref(docRef));
      });
      requested = `${paymentRequestKindLabel(due.kind)} de ${fcfa(due.amount)} ajouté${due.kind === "echeance" ? "e" : ""} à l'espace du client.`;
    }
  }
  await audit(user.id, `${kind === "devis" ? "quote" : "invoice"}.whatsapp`, kind === "devis" ? "quote" : "invoice", id, { template, paymentRequest: !!requested });
  revalidatePath(kind === "devis" ? `/admin/devis/${id}` : `/admin/factures/${id}`);
  if (requested) revalidatePath("/espace", "layout");
  return { ok: true, message: requested ?? undefined };
}

const OTHER = {
  versement: { perm: "finance.manage", entity: "payment" },
  proprietaire: { perm: "owners.manage", entity: "owner" },
  fournisseur: { perm: "suppliers.manage", entity: "supplier" },
  document: { perm: "contracts.manage", entity: "official_document" },
} as const;

async function logOtherWhatsApp(kind: Exclude<WaKind, "devis" | "facture">, id: string, template: string) {
  const conf = OTHER[kind];
  const user = await assertPermission(conf.perm);
  if (kind === "document") {
    // Le message contient le lien du PDF : un document émis passe à « envoyé ».
    const db = await getDb();
    await db
      .update(schema.officialDocuments)
      .set({ status: "envoye", sentAt: new Date(), updatedAt: new Date() })
      .where(and(eq(schema.officialDocuments.id, id), eq(schema.officialDocuments.status, "emis")));
    revalidatePath(`/admin/documents/${id}`);
  }
  await audit(user.id, `${conf.entity}.whatsapp`, conf.entity, id, { template });
  return { ok: true };
}
