import "server-only";
import { and, eq, inArray, ne, or, type SQL } from "drizzle-orm";
import { schema, type DB } from "./db";
import { emailKey, phoneKey } from "@/lib/contacts";

export type Conn = DB | Parameters<Parameters<DB["transaction"]>[0]>[0];

/** Une personne = une fiche : retrouve le client par e-mail ou par téléphone, quel que soit le format du numéro. */
export async function findCustomer(conn: Conn, contact: { email?: string | null; phone?: string | null }, excludeId?: string | null) {
  const email = emailKey(contact.email);
  const key = phoneKey(contact.phone);
  const conds = [email ? eq(schema.customers.email, email) : undefined, key ? eq(schema.customers.phoneKey, key) : undefined].filter((c): c is SQL => !!c);
  if (!conds.length) return null;
  const where = excludeId ? and(or(...conds), ne(schema.customers.id, excludeId)) : or(...conds);
  const [found] = await conn.select().from(schema.customers).where(where).limit(1);
  return found ?? null;
}

/** Recherche groupée pour l'import : index des fiches existantes par e-mail et par clé de téléphone. */
export async function customersByContacts(conn: Conn, emails: string[], keys: string[]) {
  const conds = [emails.length ? inArray(schema.customers.email, emails) : undefined, keys.length ? inArray(schema.customers.phoneKey, keys) : undefined].filter((c): c is SQL => !!c);
  if (!conds.length) return { byEmail: new Map(), byKey: new Map() } as const;
  const rows = await conn.select().from(schema.customers).where(or(...conds));
  return {
    byEmail: new Map(rows.filter((r) => r.email).map((r) => [r.email!, r])),
    byKey: new Map(rows.filter((r) => r.phoneKey).map((r) => [r.phoneKey!, r])),
  } as const;
}
