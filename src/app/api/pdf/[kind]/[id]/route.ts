import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { getCurrentUser } from "@/server/auth";
import { myCustomerIds } from "@/server/queries/client";
import { audit } from "@/server/core";
import { commercialPdfResponse } from "@/server/commercial-pdf";
import { can } from "@/lib/permissions";

export async function GET(req: Request, ctx: RouteContext<"/api/pdf/[kind]/[id]">) {
  const { kind, id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || (kind !== "devis" && kind !== "facture")) return new Response("Introuvable", { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new Response("Authentification requise", { status: 401 });
  const db = await getDb();

  const doc =
    kind === "devis"
      ? (await db.select().from(schema.quotes).where(eq(schema.quotes.id, id)).limit(1))[0]
      : (await db.select().from(schema.invoices).where(eq(schema.invoices.id, id)).limit(1))[0];
  if (!doc) return new Response("Introuvable", { status: 404 });

  const staffAllowed = can(user.role, kind === "devis" ? "quotes.manage" : "invoices.manage");
  if (!staffAllowed) {
    const ids = user.role === "client" ? await myCustomerIds(user.id) : [];
    if (!doc.customerId || !ids.includes(doc.customerId) || doc.status === "brouillon") return new Response("Accès refusé", { status: 403 });
  }

  await audit(user.id, `pdf.${kind}`, kind === "devis" ? "quote" : "invoice", doc.id);
  return commercialPdfResponse(kind, doc, { download: new URL(req.url).searchParams.has("download") });
}
