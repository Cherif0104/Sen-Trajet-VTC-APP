import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { getCurrentUser } from "@/server/auth";
import { audit } from "@/server/core";
import { officialPdfResponse } from "@/server/official-documents";
import { can } from "@/lib/permissions";

export async function GET(req: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Introuvable", { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new Response("Authentification requise", { status: 401 });
  if (!can(user.role, "contracts.manage")) return new Response("Accès refusé", { status: 403 });
  const db = await getDb();
  const [doc] = await db.select().from(schema.officialDocuments).where(eq(schema.officialDocuments.id, id));
  if (!doc) return new Response("Introuvable", { status: 404 });
  await audit(user.id, "pdf.official", "official_document", doc.id);
  return officialPdfResponse(doc, { download: new URL(req.url).searchParams.has("download") });
}
