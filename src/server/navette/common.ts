import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, schema, dbMode, type DB } from "../db";
import { isProductionDeployment } from "../db/target";
import { UserError } from "../admin/util";
import { mergeNavetteSettings, type NavetteSettings } from "@/lib/navette";

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type Conn = DB | Tx;

export const NAVETTE_SETTINGS_KEY = "navette";

export async function loadNavetteSettings(conn: Conn): Promise<NavetteSettings> {
  const [row] = await conn.select({ value: schema.settings.value }).from(schema.settings).where(eq(schema.settings.key, NAVETTE_SETTINGS_KEY));
  return mergeNavetteSettings(row?.value);
}

export const getNavetteSettings = cache(async () => loadNavetteSettings(await getDb()));

/**
 * Dernière barrière avant toute écriture navette : un déploiement qui n'est pas la production
 * n'écrit jamais dans la base de production, même si sa configuration la désigne.
 */
export function assertNavetteWritable() {
  const mode = dbMode();
  if (mode.kind === "postgres" && mode.isProduction && !isProductionDeployment()) {
    throw new UserError("Écriture refusée : ce déploiement de test est relié à la base de production. Aucune donnée navette n'y est enregistrée.");
  }
}

/** Bandeau affiché hors production : données de test, jamais réelles. */
export function testEnvironmentNotice(): string | null {
  if (isProductionDeployment()) return null;
  const mode = dbMode();
  if (mode.kind === "pglite" && mode.reason === "isolation")
    return "Environnement de test isolé : données fictives en mémoire, remises à zéro à chaque redémarrage. Aucun paiement réel.";
  return "Environnement de test : données fictives uniquement. Aucun paiement réel.";
}

export const lockDeparture = async (tx: Tx, id: string) => {
  const [row] = await tx.select().from(schema.navDepartures).where(eq(schema.navDepartures.id, id)).for("update");
  if (!row) throw new UserError("Départ introuvable.");
  return row;
};
