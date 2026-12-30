import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { schema, type DB } from "../db";
import { isProductionDeployment } from "../db/target";
import { hashPassword, verifyPassword } from "../password";
import { findCustomer } from "../customers";
import { UserError } from "../admin/util";
import { assertNavetteWritable, type Conn } from "./common";
import { NAVETTE_DEFAULTS, formatSenegalPhone, normalizeSenegalPhone, phoneOnlyEmail, type NavetteSettings } from "@/lib/navette";
import { isTrivialPin } from "@/lib/pin-input";

export const PIN_MAX_FAILURES = 5;
/** Au-delà de ce nombre d'échecs depuis une même adresse IP en 15 minutes, la connexion par PIN est suspendue. */
export const PIN_MAX_FAILURES_PER_IP = 20;

export function checkPin(pin: string, length: number = NAVETTE_DEFAULTS.pinLength, field = "password") {
  if (!new RegExp(`^\\d{${length}}$`).test(pin)) throw new UserError(`Le code PIN comporte exactement ${length} chiffres.`, { cause: field });
  if (isTrivialPin(pin)) throw new UserError("Ce code est trop facile à deviner : choisissez-en un autre.", { cause: field });
}

/** Verrouillage progressif : 15 min au 5e échec, puis le double à chaque nouvel échec (24 h au plus). */
export function lockDelayMinutes(failures: number): number {
  if (failures < PIN_MAX_FAILURES) return 0;
  return Math.min(15 * 2 ** (failures - PIN_MAX_FAILURES), 24 * 60);
}

/**
 * Inscription par téléphone (§6.1). Aucun fournisseur SMS n'est branché : on n'envoie et on
 * n'invente aucun code. Le compte est créé « numéro non vérifié » (phone_verified_at vide).
 * Hors production : autorisé pour les tests. En production : fermé tant que le paramètre
 * `allowUnverifiedPhoneSignupInProduction` est faux (valeur par défaut).
 */
export async function registerByPhone(
  db: DB,
  input: { phone: string; firstName: string; lastName: string; pin: string; settings: NavetteSettings; production?: boolean },
) {
  assertNavetteWritable();
  const production = input.production ?? isProductionDeployment();
  if (production && !input.settings.allowUnverifiedPhoneSignupInProduction)
    throw new UserError("L'inscription en ligne ouvrira avec la vérification du numéro par SMS. En attendant, un agent SEN TRAJET peut réserver pour vous.");
  const phone = normalizeSenegalPhone(input.phone);
  if (!phone) throw new UserError("Numéro sénégalais invalide (ex. 77 123 45 67).", { cause: "phone" });
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (firstName.length < 2) throw new UserError("Indiquez votre prénom.", { cause: "firstName" });
  if (lastName.length < 2) throw new UserError("Indiquez votre nom.", { cause: "lastName" });
  checkPin(input.pin, input.settings.pinLength);
  const fullName = `${firstName} ${lastName}`;
  return db.transaction(async (tx) => {
    const [exists] = await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.phoneE164, phone));
    if (exists) throw new UserError("Ce numéro a déjà un compte : connectez-vous avec votre PIN.", { cause: "phone" });
    const [user] = await tx
      .insert(schema.users)
      .values({
        email: phoneOnlyEmail(phone),
        // Mot de passe aléatoire jamais communiqué : ce compte se connecte uniquement par téléphone + PIN.
        passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
        fullName,
        phone: formatSenegalPhone(phone),
        phoneE164: phone,
        pinHash: await hashPassword(input.pin),
        role: "client",
      })
      .returning();
    await attachCustomer(tx, { userId: user.id, fullName, phone });
    return user;
  });
}

/** Rattache le voyageur à la fiche CRM existante (même téléphone) ou en crée une : pas de second CRM. */
export async function attachCustomer(conn: Conn, input: { userId: string | null; fullName: string; phone: string }): Promise<string> {
  const existing = await findCustomer(conn, { phone: input.phone });
  if (existing && (!existing.userId || existing.userId === input.userId)) {
    if (input.userId && !existing.userId) await conn.update(schema.customers).set({ userId: input.userId, updatedAt: new Date() }).where(eq(schema.customers.id, existing.id));
    return existing.id;
  }
  const [c] = await conn
    .insert(schema.customers)
    .values({ userId: input.userId, fullName: input.fullName, phone: formatSenegalPhone(input.phone), type: "particulier", source: "navette" })
    .returning({ id: schema.customers.id });
  return c.id;
}

export type PinLoginResult = { ok: true; userId: string } | { ok: false; message: string };

/** Connexion téléphone + PIN avec verrouillage progressif par compte et limite par adresse IP. */
export async function loginWithPin(db: DB, input: { phone: string; pin: string; ip: string | null; now?: Date }): Promise<PinLoginResult> {
  const now = input.now ?? new Date();
  const generic = { ok: false as const, message: "Numéro ou PIN incorrect." };
  if (input.ip) {
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.auditLogs)
      .where(and(eq(schema.auditLogs.action, "navette.pin_failed"), eq(schema.auditLogs.ip, input.ip), gt(schema.auditLogs.createdAt, new Date(now.getTime() - 15 * 60_000))));
    if (Number(n) >= PIN_MAX_FAILURES_PER_IP) return { ok: false, message: "Trop d'essais depuis cet appareil. Réessayez dans 15 minutes." };
  }
  const phone = normalizeSenegalPhone(input.phone);
  const fail = async (userId: string | null) => {
    await db.insert(schema.auditLogs).values({ userId, action: "navette.pin_failed", entityType: "user", entityId: userId, ip: input.ip, createdAt: now });
  };
  if (!phone) return generic;
  const [u] = await db.select().from(schema.users).where(eq(schema.users.phoneE164, phone));
  if (!u || !u.pinHash || u.status !== "actif") {
    await fail(null);
    return generic;
  }
  if (u.pinLockedUntil && u.pinLockedUntil > now) {
    const t = u.pinLockedUntil;
    return { ok: false, message: `Trop d'essais : compte bloqué jusqu'à ${String(t.getUTCHours()).padStart(2, "0")}h${String(t.getUTCMinutes()).padStart(2, "0")} (heure de Dakar).` };
  }
  if (!(await verifyPassword(input.pin, u.pinHash))) {
    const failures = u.pinFailedCount + 1;
    const delay = lockDelayMinutes(failures);
    await db
      .update(schema.users)
      .set({ pinFailedCount: failures, pinLockedUntil: delay ? new Date(now.getTime() + delay * 60_000) : null })
      .where(eq(schema.users.id, u.id));
    await fail(u.id);
    if (delay) return { ok: false, message: `Trop d'essais : compte bloqué ${delay} minutes.` };
    return generic;
  }
  await db.update(schema.users).set({ pinFailedCount: 0, pinLockedUntil: null }).where(eq(schema.users.id, u.id));
  return { ok: true, userId: u.id };
}

/** Changement du code PIN : le code actuel est exigé, et ses échecs comptent comme ceux de la connexion. */
export async function changePin(db: DB, input: { userId: string; currentPin: string; newPin: string; length: number; now?: Date }) {
  assertNavetteWritable();
  const now = input.now ?? new Date();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, input.userId));
  if (!u || !u.pinHash) throw new UserError("Ce compte ne se connecte pas par code PIN.");
  if (u.pinLockedUntil && u.pinLockedUntil > now) throw new UserError("Trop d'essais : réessayez plus tard.", { cause: "currentPin" });
  if (!(await verifyPassword(input.currentPin, u.pinHash))) {
    const failures = u.pinFailedCount + 1;
    const delay = lockDelayMinutes(failures);
    await db
      .update(schema.users)
      .set({ pinFailedCount: failures, pinLockedUntil: delay ? new Date(now.getTime() + delay * 60_000) : null })
      .where(eq(schema.users.id, u.id));
    throw new UserError(delay ? `Trop d'essais : compte bloqué ${delay} minutes.` : "Code actuel incorrect.", { cause: "currentPin" });
  }
  checkPin(input.newPin, input.length, "newPin");
  if (input.newPin === input.currentPin) throw new UserError("Choisissez un code différent de l'actuel.", { cause: "newPin" });
  await db
    .update(schema.users)
    .set({ pinHash: await hashPassword(input.newPin), pinFailedCount: 0, pinLockedUntil: null, updatedAt: now })
    .where(eq(schema.users.id, u.id));
}
