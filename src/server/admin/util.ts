import "server-only";
import { headers } from "next/headers";
import { assertPermission, assertRole, type CurrentUser } from "../auth";
import type { Role } from "@/lib/domain";
import { fail, type ActionState } from "@/lib/action-state";
import type { Permission } from "@/lib/permissions";

export class UserError extends Error {}

export const str = (fd: FormData, key: string): string | null => {
  const v = fd.get(key);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
};

export const req = (fd: FormData, key: string, label: string): string => {
  const v = str(fd, key);
  if (!v) throw new UserError(`${label} est obligatoire.`, { cause: key });
  return v;
};

/** « 70.000 », « 70 000 » et « 70,5 » : un point suivi de groupes de 3 chiffres sépare les milliers. */
const parseNumber = (v: string) => {
  const t = v.replace(/[\s\u00a0\u202f]/g, "");
  if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ""));
  return Number(t.replace(",", "."));
};

export const int = (fd: FormData, key: string): number | null => {
  const v = str(fd, key);
  if (v === null) return null;
  const n = parseNumber(v);
  if (!Number.isFinite(n)) throw new UserError("Valeur numérique invalide.", { cause: key });
  return Math.round(n);
};

export const bool = (fd: FormData, key: string) => fd.get(key) === "on" || fd.get(key) === "true" || fd.get(key) === "1";

export const oneOf = <T extends string>(fd: FormData, key: string, list: readonly { value: T }[], fallback?: T): T => {
  const v = str(fd, key);
  const found = list.find((o) => o.value === v);
  if (found) return found.value;
  if (fallback !== undefined) return fallback;
  throw new UserError("Valeur non autorisée.", { cause: key });
};

export const dateOrNull = (fd: FormData, key: string): string | null => {
  const v = str(fd, key);
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new UserError("Date invalide.", { cause: key });
  return v;
};

export const datetimeOrNull = (fd: FormData, key: string): Date | null => {
  const v = str(fd, key);
  if (!v) return null;
  // Les champs datetime-local sont saisis à l'heure de Dakar (UTC+0).
  const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v}Z`);
  if (Number.isNaN(d.getTime())) throw new UserError("Date et heure invalides.", { cause: key });
  return d;
};

export const CROSS_SITE = "Requête refusée : elle provient d'un autre site.";

/** Refuse une écriture envoyée depuis un autre site ; une requête sans l'en-tête reste acceptée. */
export async function isCrossSite() {
  const site = (await headers()).get("sec-fetch-site");
  return !!site && site !== "same-origin" && site !== "none";
}

/**
 * Enveloppe une Server Action d'administration : vérifie la permission côté serveur,
 * convertit les erreurs métier en message de formulaire.
 */
export function adminAction(permission: Permission, fn: (user: CurrentUser, fd: FormData) => Promise<ActionState | void>) {
  return async (_prev: ActionState, fd: FormData): Promise<ActionState> => {
    if (await isCrossSite()) return fail(fd, CROSS_SITE);
    const user = await assertPermission(permission);
    try {
      return (await fn(user, fd)) ?? { ok: true, message: "Modifications enregistrées." };
    } catch (e) {
      if (e instanceof UserError) {
        const field = typeof e.cause === "string" ? e.cause : undefined;
        return fail(fd, e.message, field ? { [field]: e.message } : undefined);
      }
      if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) throw e;
      if (isDuplicate(e)) return fail(fd, DUPLICATE_MESSAGE);
      console.error(e);
      return fail(fd, "Une erreur est survenue. Réessayez ou contactez l'administrateur.");
    }
  };
}

/** Même enveloppe pour les espaces client et propriétaire : le rôle est vérifié côté serveur. */
export function roleAction(roles: Role[], fn: (user: CurrentUser, fd: FormData) => Promise<ActionState | void>) {
  return async (_prev: ActionState, fd: FormData): Promise<ActionState> => {
    if (await isCrossSite()) return fail(fd, CROSS_SITE);
    const user = await assertRole(...roles);
    try {
      return (await fn(user, fd)) ?? { ok: true, message: "Enregistré." };
    } catch (e) {
      if (e instanceof UserError) {
        const field = typeof e.cause === "string" ? e.cause : undefined;
        return fail(fd, e.message, field ? { [field]: e.message } : undefined);
      }
      if (isDuplicate(e)) return fail(fd, DUPLICATE_MESSAGE);
      console.error(e);
      return fail(fd, "Une erreur est survenue. Réessayez ou contactez-nous.");
    }
  };
}

export type SimpleResult = { ok: boolean; message?: string };

/** Variante pour les actions déclenchées par bouton (FormData) : renvoie un message plutôt que de lever une erreur. */
export function buttonAction(permission: Permission, fn: (user: CurrentUser, fd: FormData) => Promise<SimpleResult | void>) {
  return async (fd: FormData): Promise<SimpleResult> => {
    if (await isCrossSite()) return { ok: false, message: CROSS_SITE };
    const user = await assertPermission(permission);
    try {
      return (await fn(user, fd)) ?? { ok: true };
    } catch (e) {
      if (e instanceof UserError) return { ok: false, message: e.message };
      if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) throw e;
      if (isDuplicate(e)) return { ok: false, message: DUPLICATE_MESSAGE };
      console.error(e);
      return { ok: false, message: "Une erreur est survenue." };
    }
  };
}

const DUPLICATE_MESSAGE = "Cet enregistrement existe déjà (doublon) : rechargez la page pour voir l'état actuel.";

/** Violation d'unicité Postgres (23505), éventuellement enveloppée par l'ORM. */
function isDuplicate(e: unknown): boolean {
  for (let cur = e, i = 0; cur && typeof cur === "object" && i < 4; cur = (cur as { cause?: unknown }).cause, i++) {
    if ((cur as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

/** Taux en % facultatif (vide = taux des paramètres). */
export const optRate = (fd: FormData, key: string): number | null => {
  const v = int(fd, key);
  if (v === null) return null;
  if (v < 0 || v > 100) throw new UserError("Taux compris entre 0 et 100 %.", { cause: key });
  return v;
};
