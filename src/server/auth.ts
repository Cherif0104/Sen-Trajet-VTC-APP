import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, ne } from "drizzle-orm";
import { getDb, schema } from "./db";
import { can, type Permission } from "@/lib/permissions";
import type { Role } from "@/lib/domain";

export { hashPassword, verifyPassword } from "./password";

export const SESSION_COOKIE = "st_session";
/** « Plus tard » sur la page de première connexion : vaut pour la session du navigateur seulement. */
export const PASSWORD_LATER_COOKIE = "st_pw_later";
/** Indice lisible par le navigateur (sans secret) : évite d'interroger /api/session pour les visiteurs anonymes. */
const SIGNED_HINT_COOKIE = "st_signed";
const SESSION_DAYS = 30;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string) {
  const db = await getDb();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  const ua = (await headers()).get("user-agent")?.slice(0, 250) ?? null;
  await db.insert(schema.sessions).values({ id: hashToken(token), userId, expiresAt, userAgent: ua });
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, userId));
  (await cookies()).delete(PASSWORD_LATER_COOKIE);
  (await cookies()).set(SIGNED_HINT_COOKIE, "1", { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

/** Déconnecte toutes les autres sessions de l'utilisateur (après un changement de mot de passe). */
export async function revokeOtherSessions(userId: string) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const db = await getDb();
  await db.delete(schema.sessions).where(token ? and(eq(schema.sessions.userId, userId), ne(schema.sessions.id, hashToken(token))) : eq(schema.sessions.userId, userId));
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(schema.sessions).where(eq(schema.sessions.id, hashToken(token)));
  }
  jar.delete(SESSION_COOKIE);
  jar.delete(PASSWORD_LATER_COOKIE);
  jar.delete(SIGNED_HINT_COOKIE);
}

/** Le mot de passe provisoire doit être changé avant d'entrer, sauf report choisi pour cette session. */
export async function mustChangeNow(user: CurrentUser) {
  if (!user.mustChangePassword) return false;
  return (await cookies()).get(PASSWORD_LATER_COOKIE)?.value !== user.id;
}

export async function postponePasswordChange(userId: string) {
  (await cookies()).set(PASSWORD_LATER_COOKIE, userId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
}

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  accountType: string;
  companyName: string | null;
  /** Mot de passe initial communiqué par l'équipe : à remplacer avant d'utiliser l'espace. */
  mustChangePassword: boolean;
};

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const rows = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      fullName: schema.users.fullName,
      phone: schema.users.phone,
      role: schema.users.role,
      accountType: schema.users.accountType,
      companyName: schema.users.companyName,
      status: schema.users.status,
      mustChangePassword: schema.users.mustChangePassword,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, hashToken(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  const u = rows[0];
  if (!u || u.status !== "actif") return null;
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    role: u.role as Role,
    accountType: u.accountType,
    companyName: u.companyName,
    mustChangePassword: u.mustChangePassword,
  };
});

async function currentPath() {
  const h = await headers();
  return h.get("x-pathname") ?? "/";
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(await currentPath())}`);
  if (await mustChangeNow(user)) redirect(`/premiere-connexion?next=${encodeURIComponent(await currentPath())}`);
  return user;
}

export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/acces-refuse");
  return user;
}

export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, permission)) redirect("/acces-refuse");
  return user;
}

/** Variante pour les Server Actions : lève une erreur au lieu de rediriger. */
export async function assertPermission(permission: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user || (await mustChangeNow(user)) || !can(user.role, permission)) throw new Error("Action non autorisée.");
  return user;
}

export async function assertRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user || (await mustChangeNow(user)) || !roles.includes(user.role)) throw new Error("Action non autorisée.");
  return user;
}
