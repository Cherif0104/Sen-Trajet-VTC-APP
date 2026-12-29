import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { schema, type DB } from "../db";
import { PAYMENT_PROVIDERS } from "@/lib/navette";

/**
 * Interface commune des prestataires de paiement mobile. Aucun n'est branché aujourd'hui :
 * `connected` reste faux tant que le compte marchand, ses clés et le format de ses notifications
 * ne sont pas fournis (Q11). Rien n'est simulé : une notification reçue est refusée.
 */
export type ProviderStatus = {
  id: (typeof PAYMENT_PROVIDERS)[number]["value"];
  label: string;
  connected: boolean;
  /** Ce qui manque pour brancher le prestataire. */
  missing: string[];
};

const ENV: Record<ProviderStatus["id"], { key: string; secret: string }> = {
  wave: { key: "NAVETTE_WAVE_API_KEY", secret: "NAVETTE_WAVE_WEBHOOK_SECRET" },
  orange_money: { key: "NAVETTE_OM_API_KEY", secret: "NAVETTE_OM_WEBHOOK_SECRET" },
};

export function providerStatuses(env: NodeJS.ProcessEnv = process.env): ProviderStatus[] {
  return PAYMENT_PROVIDERS.map((p) => {
    const missing = ["Compte marchand avec accès API", "Format de notification documenté par le prestataire"];
    if (!env[ENV[p.value].key]) missing.push(`Clé API (${ENV[p.value].key})`);
    if (!env[ENV[p.value].secret]) missing.push(`Secret de signature (${ENV[p.value].secret})`);
    // Même avec les clés, l'adaptateur du prestataire reste à écrire : il n'est jamais déclaré connecté par défaut.
    return { id: p.value, label: p.label, connected: false, missing };
  });
}

export function webhookSecret(provider: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const e = ENV[provider as ProviderStatus["id"]];
  return e ? env[e.secret] ?? null : null;
}

/** Signature HMAC-SHA256 du corps brut, comparée en temps constant (hex ou base64). */
export function verifyHmacSignature(secret: string, rawBody: string, signature: string | null): boolean {
  if (!signature) return false;
  const given = signature.replace(/^sha256=/, "").trim();
  const mac = createHmac("sha256", secret).update(rawBody);
  const digest = mac.digest();
  for (const expected of [digest.toString("hex"), digest.toString("base64")]) {
    const a = Buffer.from(expected);
    const b = Buffer.from(given);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}

/**
 * Enregistre une notification de prestataire une seule fois (index unique prestataire + événement).
 * Renvoie `false` si l'événement a déjà été reçu : un rejeu ne déclenche aucun second traitement.
 */
export async function recordWebhookEvent(db: DB, input: { provider: string; eventId: string; signatureValid: boolean; payload: unknown; error?: string | null }) {
  const rows = await db
    .insert(schema.navPaymentWebhooks)
    .values({ provider: input.provider, eventId: input.eventId, signatureValid: input.signatureValid, payload: input.payload ?? null, error: input.error ?? null })
    .onConflictDoNothing()
    .returning({ id: schema.navPaymentWebhooks.id });
  return rows.length > 0;
}
