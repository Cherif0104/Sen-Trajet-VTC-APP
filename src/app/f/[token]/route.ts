import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { EXPIRED_LINK, shareLinkExpired } from "@/lib/share-links";
import { commercialPdfResponse } from "@/server/commercial-pdf";

/** Lien de téléchargement envoyé au client : seule une facture émise est servie. */
export async function GET(req: Request, ctx: RouteContext<"/f/[token]">) {
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return new Response("Lien invalide.", { status: 404 });
  const db = await getDb();
  const [inv] = await db.select().from(schema.invoices).where(eq(schema.invoices.shareToken, token));
  if (!inv || inv.status === "brouillon" || inv.status === "annulee") return new Response("Cette facture n'est pas disponible.", { status: 404 });
  if (shareLinkExpired(inv.sentAt ?? inv.issuedAt)) return new Response(EXPIRED_LINK, { status: 410 });
  const res = await commercialPdfResponse("facture", inv, { download: new URL(req.url).searchParams.has("download") });
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}
