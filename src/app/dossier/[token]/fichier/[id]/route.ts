import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { activeShareLink } from "@/server/company-file";
import { contentDisposition } from "@/lib/file-names";

/** Justificatif du dossier : servi seulement s'il est partagé, et le RIB seulement sur un lien avec coordonnées bancaires. */
export async function GET(req: Request, ctx: RouteContext<"/dossier/[token]/fichier/[id]">) {
  const { token, id } = await ctx.params;
  const { link, reason } = await activeShareLink(token);
  if (!link) return new Response(reason === "introuvable" ? "Lien invalide." : "Ce lien n'est plus valable.", { status: reason === "introuvable" ? 404 : 410 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Document introuvable.", { status: 404 });
  const db = await getDb();
  const [row] = await db
    .select({ cf: schema.companyFiles, file: schema.files })
    .from(schema.companyFiles)
    .innerJoin(schema.files, eq(schema.files.id, schema.companyFiles.fileId))
    .where(and(eq(schema.companyFiles.id, id), eq(schema.companyFiles.isShared, true)));
  if (!row || (row.cf.category === "rib" && !link.includeBank)) return new Response("Document introuvable.", { status: 404 });
  return new Response(new Uint8Array(row.file.data), {
    headers: {
      "Content-Type": row.file.mime,
      "Content-Disposition": contentDisposition(row.file.name, new URL(req.url).searchParams.has("download")),
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
