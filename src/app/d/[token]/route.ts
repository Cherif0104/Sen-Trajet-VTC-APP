import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { EXPIRED_LINK, shareLinkExpired } from "@/lib/share-links";
import { commercialPdfResponse } from "@/server/commercial-pdf";

/** Lien du devis envoyé au client : un brouillon n'est jamais servi. */
export async function GET(req: Request, ctx: RouteContext<"/d/[token]">) {
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return new Response("Lien invalide.", { status: 404 });
  const db = await getDb();
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.shareToken, token));
  if (!q || q.status === "brouillon") return new Response("Ce devis n'est pas disponible.", { status: 404 });
  if (shareLinkExpired(q.sentAt ?? q.createdAt)) return new Response(EXPIRED_LINK, { status: 410 });
  const res = await commercialPdfResponse("devis", q, { download: new URL(req.url).searchParams.has("download") });
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}
