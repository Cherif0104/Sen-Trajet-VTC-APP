import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { dbMode } from "@/server/db";
import { deploymentEnv } from "@/server/db/target";
import { can } from "@/lib/permissions";

/** Diagnostic réservé aux administrateurs : environnement et référence de la base, jamais l'URL ni un secret. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "settings.manage")) return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  const mode = dbMode();
  return NextResponse.json(
    {
      environnement: deploymentEnv(),
      base:
        mode.kind === "postgres"
          ? { type: "postgres", reference: mode.ref, production: mode.isProduction }
          : { type: "pglite", raison: mode.reason === "isolation" ? "DATABASE_URL désigne la production : base isolée en mémoire" : "pas de DATABASE_URL" },
      migrationsAuBuild: mode.kind === "postgres" ? "appliquées" : "ignorées",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
