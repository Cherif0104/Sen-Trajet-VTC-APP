import { activeShareLink, FICHE_FILE_NAME, fichePdfBytes, pdfResponse } from "@/server/company-file";

export async function GET(req: Request, ctx: RouteContext<"/dossier/[token]/fiche">) {
  const { token } = await ctx.params;
  const { link, reason } = await activeShareLink(token);
  if (!link) return new Response(reason === "introuvable" ? "Lien invalide." : "Ce lien n'est plus valable. Demandez-en un nouveau à SENTRAJET PREMIUM.", { status: reason === "introuvable" ? 404 : 410 });
  const bytes = await fichePdfBytes({ includeBank: link.includeBank, recipient: link.recipient });
  return pdfResponse(bytes, FICHE_FILE_NAME, new URL(req.url).searchParams.has("download"));
}
