import "server-only";
import { eq, like } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { Permission } from "@/lib/permissions";
import type { Role } from "@/lib/domain";
import { SITE_URL } from "@/lib/site";
import { fdatetime } from "@/lib/format";

/**
 * Réglages des accès générés par l'équipe. Clé distincte des réglages du site : ceux-ci sont
 * transmis au navigateur (pied de page), le mot de passe initial ne doit jamais l'être.
 */
export type AccessSettings = { domain: string; defaultPassword: string | null };

export const ACCESS_KEY = "access";
export const DEFAULT_ACCESS_DOMAIN = "sen-trajet.com";

export async function getAccessSettings(): Promise<AccessSettings> {
  const db = await getDb();
  const [row] = await db.select({ value: schema.settings.value }).from(schema.settings).where(eq(schema.settings.key, ACCESS_KEY));
  const v = (row?.value ?? {}) as Partial<AccessSettings>;
  return { domain: v.domain || DEFAULT_ACCESS_DOMAIN, defaultPassword: v.defaultPassword || null };
}

export const SPACE_KINDS = {
  client: { role: "client" as Role, permission: "customers.manage" as Permission, table: "customers", label: "espace client", path: "/espace" },
  proprietaire: { role: "proprietaire" as Role, permission: "owners.manage" as Permission, table: "owners", label: "espace propriétaire partenaire", path: "/proprietaire" },
  chauffeur: { role: "chauffeur" as Role, permission: "drivers.manage" as Permission, table: "drivers", label: "espace chauffeur", path: "/chauffeur" },
} as const;
export type SpaceKind = keyof typeof SPACE_KINDS;

export function emailSlug(name: string) {
  const parts = name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean);
  return (parts.length > 1 ? `${parts[0]}.${parts.slice(1).join("")}` : parts[0] ?? "acces").slice(0, 40);
}

/** prenom.nom@domaine, suffixé d'un chiffre si l'identifiant est déjà pris. */
export async function suggestEmail(name: string, domain: string) {
  const db = await getDb();
  const base = emailSlug(name);
  const taken = new Set(
    (await db.select({ email: schema.users.email }).from(schema.users).where(like(schema.users.email, `${base}%@${domain}`))).map((r) => r.email),
  );
  for (let i = 1; ; i++) {
    const email = `${base}${i === 1 ? "" : i}@${domain}`;
    if (!taken.has(email)) return email;
  }
}

/** Données de la carte « Accès à l'espace » d'une fiche client, propriétaire ou chauffeur. */
export async function spaceAccessProps(kind: SpaceKind, row: { id: string; userId: string | null; fullName: string; companyName?: string | null; phone: string | null }) {
  const db = await getDb();
  const settings = await getAccessSettings();
  const [account] = row.userId
    ? await db
        .select({ email: schema.users.email, mustChangePassword: schema.users.mustChangePassword, lastLoginAt: schema.users.lastLoginAt, status: schema.users.status })
        .from(schema.users)
        .where(eq(schema.users.id, row.userId))
    : [];
  return {
    kind,
    id: row.id,
    name: row.fullName,
    phone: row.phone,
    loginUrl: `${SITE_URL}/connexion`,
    hasDefaultPassword: !!settings.defaultPassword,
    suggestedEmail: account ? account.email : await suggestEmail(row.fullName, settings.domain),
    account: account ? { ...account, lastLoginAt: account.lastLoginAt ? fdatetime(account.lastLoginAt) : null } : null,
  };
}
