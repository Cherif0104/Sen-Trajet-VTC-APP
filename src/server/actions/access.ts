"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit } from "../core";
import { hashPassword } from "../password";
import { ACCESS_KEY, DEFAULT_ACCESS_DOMAIN, SPACE_KINDS, getAccessSettings, type SpaceKind } from "../access";
import { assertPermission } from "../auth";
import { adminAction, req, str, UserError } from "../admin/util";
import type { ActionState } from "@/lib/action-state";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const saveAccessSettings = adminAction("settings.manage", async (user, fd) => {
  const domain = (str(fd, "domain") ?? DEFAULT_ACCESS_DOMAIN).toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) throw new UserError("Domaine invalide (ex. sen-trajet.com).", { cause: "domain" });
  const current = await getAccessSettings();
  const typed = str(fd, "defaultPassword");
  if (typed && typed.length < 8) throw new UserError("8 caractères minimum.", { cause: "defaultPassword" });
  const value = { domain, defaultPassword: typed ?? current.defaultPassword };
  const db = await getDb();
  await db.insert(schema.settings).values({ key: ACCESS_KEY, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  await audit(user.id, "settings.access", "settings", ACCESS_KEY, { domain, passwordChanged: !!typed });
  revalidatePath("/admin/parametres");
  return { ok: true, message: "Réglages des accès enregistrés." };
});

async function target(kind: SpaceKind, id: string) {
  const db = await getDb();
  const t = { client: schema.customers, proprietaire: schema.owners, chauffeur: schema.drivers }[kind];
  const [row] = await db.select({ id: t.id, userId: t.userId, fullName: t.fullName, phone: t.phone }).from(t).where(eq(t.id, id));
  if (!row) throw new UserError("Fiche introuvable.");
  return { t, row };
}

function kindOf(fd: FormData): SpaceKind {
  const k = String(fd.get("kind"));
  if (!(k in SPACE_KINDS)) throw new UserError("Espace inconnu.");
  return k as SpaceKind;
}

async function passwordOf(fd: FormData) {
  const password = str(fd, "password") ?? (await getAccessSettings()).defaultPassword;
  if (!password) throw new UserError("Saisissez un mot de passe initial ou définissez-le dans Paramètres › Accès aux espaces.", { cause: "password" });
  if (password.length < 8) throw new UserError("8 caractères minimum.", { cause: "password" });
  return password;
}

/** Crée le compte de l'espace (client, propriétaire, chauffeur) et le rattache à la fiche. */
export async function createSpaceAccess(prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const kind = kindOf(fd);
    const meta = SPACE_KINDS[kind];
    const user = await assertPermission(meta.permission);
    const { t, row } = await target(kind, req(fd, "id", "La fiche"));
    if (row.userId) throw new UserError("Cette fiche a déjà un accès.");
    const email = req(fd, "email", "L'identifiant").toLowerCase();
    if (!EMAIL.test(email)) throw new UserError("Identifiant invalide : il doit avoir la forme d'une adresse e-mail.", { cause: "email" });
    const password = await passwordOf(fd);
    const db = await getDb();
    const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (exists) throw new UserError("Cet identifiant est déjà utilisé.", { cause: "email" });
    const created = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(schema.users)
        .values({ email, fullName: row.fullName, phone: row.phone, role: meta.role, passwordHash: await hashPassword(password), mustChangePassword: true })
        .returning({ id: schema.users.id });
      await tx.update(t).set({ userId: u.id }).where(eq(t.id, row.id));
      return u;
    });
    await audit(user.id, "access.create", kind, row.id, { userId: created.id, email });
    revalidatePath("/admin", "layout");
    return { ok: true, message: `Accès à l'${meta.label} créé.`, values: { email, password } };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message, errors: typeof e.cause === "string" ? { [e.cause]: e.message } : undefined, values: { email: String(fd.get("email") ?? "") } };
    throw e;
  }
}

/** Remet le mot de passe initial (ou celui saisi) : à la prochaine connexion, il faudra le changer. */
export async function resetSpaceAccess(prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const kind = kindOf(fd);
    const meta = SPACE_KINDS[kind];
    const user = await assertPermission(meta.permission);
    const { row } = await target(kind, req(fd, "id", "La fiche"));
    if (!row.userId) throw new UserError("Cette fiche n'a pas encore d'accès.");
    const password = await passwordOf(fd);
    const db = await getDb();
    const [u] = await db
      .update(schema.users)
      .set({ passwordHash: await hashPassword(password), mustChangePassword: true, updatedAt: new Date() })
      .where(and(eq(schema.users.id, row.userId), eq(schema.users.role, meta.role)))
      .returning({ email: schema.users.email });
    if (!u) throw new UserError("Le compte rattaché n'est pas un compte d'espace : passez par Utilisateurs & rôles.");
    await db.delete(schema.sessions).where(eq(schema.sessions.userId, row.userId));
    await audit(user.id, "access.reset", kind, row.id, { userId: row.userId });
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Mot de passe initial remis. Le compte devra le changer à la prochaine connexion.", values: { email: u.email, password } };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message, errors: typeof e.cause === "string" ? { [e.cause]: e.message } : undefined };
    throw e;
  }
}
