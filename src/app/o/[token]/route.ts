import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { EXPIRED_LINK, shareLinkExpired } from "@/lib/share-links";
import { officialPdfResponse } from "@/server/official-documents";

/** Lien envoyé au destinataire : seul un document émis, non annulé, est servi. */
export async function GET(req: Request, ctx: RouteContext<"/o/[token]">) {
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return new Response("Lien invalide.", { status: 404 });
  const db = await getDb();
  const [doc] = await db.select().from(schema.officialDocuments).where(eq(schema.officialDocuments.shareToken, token));
  if (!doc || doc.status === "brouillon" || doc.status === "annule") return new Response("Ce document n'est pas disponible.", { status: 404 });
  if (shareLinkExpired(doc.sentAt ?? doc.issuedAt)) return new Response(EXPIRED_LINK, { status: 410 });
  const res = await officialPdfResponse(doc, { download: new URL(req.url).searchParams.has("download") });
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}
