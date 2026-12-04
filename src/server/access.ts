import "server-only";
import { and, eq, isNull, like } from "drizzle-orm";
import { getDb, schema } from "./db";
import { audit } from "./core";
import { hashPassword, verifyPassword } from "./password";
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
    knownPassword: account ? ((await accessReminder(row.userId))?.password ?? null) : null,
    account: account ? { ...account, lastLoginAt: account.lastLoginAt ? fdatetime(account.lastLoginAt) : null } : null,
  };
}

const ROW_TABLE = { client: schema.customers, proprietaire: schema.owners, chauffeur: schema.drivers } as const;

/**
 * Crée l'accès de la fiche s'il n'existe pas encore et qu'un mot de passe initial est réglé.
 * Appelé à la création d'une fiche et avant chaque envoi de devis ou de facture.
 */
export async function ensureSpaceAccess(kind: SpaceKind, entityId: string, byUserId: string | null) {
  const settings = await getAccessSettings();
  if (!settings.defaultPassword) return null;
  const db = await getDb();
  const t = ROW_TABLE[kind];
  const [row] = await db.select({ id: t.id, userId: t.userId, fullName: t.fullName, phone: t.phone }).from(t).where(eq(t.id, entityId));
  if (!row || row.userId) return row?.userId ?? null;
  const email = await suggestEmail(row.fullName, settings.domain);
  const passwordHash = await hashPassword(settings.defaultPassword);
  const userId = await db.transaction(async (tx) => {
    const [u] = await tx
      .insert(schema.users)
      .values({ email, fullName: row.fullName, phone: row.phone, role: SPACE_KINDS[kind].role, passwordHash, mustChangePassword: true })
      .returning({ id: schema.users.id });
    await tx.update(t).set({ userId: u.id }).where(and(eq(t.id, row.id), isNull(t.userId)));
    return u.id;
  });
  await audit(byUserId, "access.auto_create", kind, row.id, { userId, email });
  return userId;
}

export type AccessReminder = { email: string; password: string | null; loginUrl: string };

/**
 * Identifiants à rappeler au titulaire. Le mot de passe n'est connu que tant que le compte
 * garde le mot de passe initial des Paramètres ; un mot de passe personnel n'est jamais lisible.
 */
export async function accessReminder(userId: string | null | undefined): Promise<AccessReminder | null> {
  if (!userId) return null;
  const db = await getDb();
  const [u] = await db
    .select({ email: schema.users.email, hash: schema.users.passwordHash, mustChange: schema.users.mustChangePassword, status: schema.users.status })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  if (!u || u.status !== "actif") return null;
  const { defaultPassword } = await getAccessSettings();
  const password = u.mustChange && defaultPassword && (await verifyPassword(defaultPassword, u.hash)) ? defaultPassword : null;
  return { email: u.email, password, loginUrl: `${SITE_URL}/connexion` };
}

/** Le mot de passe provisoire vient d'être rappelé au titulaire : sa validité de 14 jours repart. */
export async function renewProvisional(userId: string | null | undefined) {
  if (!userId) return;
  const db = await getDb();
  await db.update(schema.users).set({ updatedAt: new Date() }).where(and(eq(schema.users.id, userId), eq(schema.users.mustChangePassword, true)));
}

/** Variante qui n'empêche jamais l'enregistrement de la fiche : l'accès reste créable à la main. */
export async function autoSpaceAccess(kind: SpaceKind, entityId: string, byUserId: string | null) {
  try {
    return await ensureSpaceAccess(kind, entityId, byUserId);
  } catch (e) {
    console.error("Création automatique de l'accès impossible", e);
    return null;
  }
}

/** Avant l'envoi d'un devis ou d'une facture : accès créé si besoin, identifiants à rappeler, validité renouvelée. */
export async function customerAccessForSend(customerId: string | null | undefined, byUserId: string | null) {
  if (!customerId) return null;
  const db = await getDb();
  const [c] = await db.select({ userId: schema.customers.userId }).from(schema.customers).where(eq(schema.customers.id, customerId));
  if (!c) return null;
  const userId = c.userId ?? (await autoSpaceAccess("client", customerId, byUserId));
  const reminder = await accessReminder(userId);
  if (reminder?.password) await renewProvisional(userId);
  return reminder;
}

/** Fiches sans accès, par espace. */
export async function missingAccessCounts() {
  const db = await getDb();
  const [client, proprietaire, chauffeur] = await Promise.all([
    db.$count(schema.customers, isNull(schema.customers.userId)),
    db.$count(schema.owners, isNull(schema.owners.userId)),
    db.$count(schema.drivers, isNull(schema.drivers.userId)),
  ]);
  return { client, proprietaire, chauffeur };
}
