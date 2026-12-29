import { NextResponse } from "next/server";
import { PAYMENT_PROVIDERS } from "@/lib/navette";

/**
 * Point d'arrivée des notifications Wave / Orange Money. Aucun prestataire n'est connecté :
 * toute notification est refusée (503) et aucune réservation n'est confirmée par ce biais.
 * Le branchement réel utilisera `verifyHmacSignature` et `recordWebhookEvent` (src/server/navette/payments.ts).
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/navette/paiements/[provider]">) {
  const { provider } = await ctx.params;
  if (!PAYMENT_PROVIDERS.some((p) => p.value === provider)) return NextResponse.json({ error: "Prestataire inconnu." }, { status: 404 });
  return NextResponse.json({ error: "Intégration non connectée : aucune notification n'est traitée." }, { status: 503 });
}
