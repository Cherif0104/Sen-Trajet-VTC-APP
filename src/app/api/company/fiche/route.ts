import { getCurrentUser } from "@/server/auth";
import { can } from "@/lib/permissions";
import { FICHE_FILE_NAME, fichePdfBytes, pdfResponse } from "@/server/company-file";

/** Aperçu interne de la fiche, coordonnées bancaires comprises. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "settings.manage")) return new Response("Accès refusé.", { status: 403 });
  const bytes = await fichePdfBytes({ includeBank: true });
  return pdfResponse(bytes, FICHE_FILE_NAME, new URL(req.url).searchParams.has("download"));
}
