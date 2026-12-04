"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { customerAccessForSend } from "../access";
import { getDb, schema } from "../db";
import { audit } from "../core";
import { assertPermission } from "../auth";
import { markQuoteSent } from "../quotes";

/**
 * Trace un envoi par WhatsApp. Envoyer un devis en brouillon le fait passer à « envoyé »,
 * comme un envoi par e-mail : son lien devient consultable par le client.
 */
export async function logWhatsApp(kind: "devis" | "facture", id: string, template: string): Promise<{ ok: boolean; message?: string }> {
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
  await audit(user.id, `${kind === "devis" ? "quote" : "invoice"}.whatsapp`, kind === "devis" ? "quote" : "invoice", id, { template });
  revalidatePath(kind === "devis" ? `/admin/devis/${id}` : `/admin/factures/${id}`);
  return { ok: true };
}
