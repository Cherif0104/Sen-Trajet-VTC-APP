"use server";

import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { getCurrentUser } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { findCustomer } from "@/server/customers";
import { can } from "@/lib/permissions";

export type CustomerOption = { value: string; label: string; detail: string; status: string };

const c = schema.customers;
const columns = { id: c.id, fullName: c.fullName, companyName: c.companyName, phone: c.phone, email: c.email, status: c.status, type: c.type };
type Row = { id: string; fullName: string; companyName: string | null; phone: string | null; email: string | null; status: string };

const toOption = (r: Row): CustomerOption => ({
  value: r.id,
  label: r.companyName ? `${r.companyName} · ${r.fullName}` : r.fullName,
  detail: [r.phone, r.email].filter(Boolean).join(" · "),
  status: r.status,
});

const PICKER_PERMS = ["customers.manage", "quotes.manage", "invoices.manage", "missions.manage", "contracts.manage"] as const;

async function staff() {
  const user = await getCurrentUser();
  // Coordonnées clients : réservées aux rôles qui rattachent un client (devis, factures, missions, contrats, CRM).
  if (!user || !PICKER_PERMS.some((p) => can(user.role, p))) throw new Error("Action non autorisée.");
  return user;
}

/**
 * Source unique des sélecteurs de client : prospects (dont contacts importés) et clients, cherchés par
 * nom, société, e-mail ou téléphone quel que soit son format. Sans recherche : les fiches les plus récentes.
 */
export async function searchCustomers(query: string): Promise<CustomerOption[]> {
  await staff();
  const db = await getDb();
  const q = String(query ?? "").trim().slice(0, 80);
  const digits = q.replace(/\D/g, "");
  if (!q) return (await db.select(columns).from(c).orderBy(desc(c.updatedAt)).limit(12)).map(toOption);
  const words = q.split(/\s+/).filter((w) => w.length > 0 && !/^\+?\d[\d\s.-]*$/.test(w));
  const byText = words.length
    ? and(...words.map((w) => or(ilike(c.fullName, `%${w}%`), ilike(c.companyName, `%${w}%`), ilike(c.email, `%${w}%`))!))
    : undefined;
  const byPhone: SQL | undefined = digits.length >= 3 ? sql`regexp_replace(coalesce(${c.phone}, ''), '[^0-9]', '', 'g') like ${`%${digits.length > 9 ? digits.slice(-9) : digits}%`}` : undefined;
  const where = byText && byPhone ? or(byText, byPhone) : (byText ?? byPhone ?? or(ilike(c.fullName, `%${q}%`), ilike(c.companyName, `%${q}%`), ilike(c.email, `%${q}%`)));
  const starts = `${q.toLowerCase()}%`;
  const rows = await db
    .select(columns)
    .from(c)
    .where(where)
    .orderBy(sql`case when lower(${c.fullName}) like ${starts} or lower(coalesce(${c.companyName}, '')) like ${starts} then 0 else 1 end`, sql`case when ${c.status} = 'client' then 0 else 1 end`, c.fullName)
    .limit(20);
  return rows.map(toOption);
}

/** Libellé d'une fiche déjà choisie (formulaire rouvert, valeur par défaut). */
export async function customerOption(id: string): Promise<CustomerOption | null> {
  await staff();
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  const db = await getDb();
  const [r] = await db.select(columns).from(c).where(eq(c.id, id)).limit(1);
  return r ? toOption(r) : null;
}

/** Fiche existante pour un téléphone ou un e-mail saisis (devis express, saisie d'une demande). */
export async function matchCustomer(contact: { phone?: string | null; email?: string | null }): Promise<(CustomerOption & { type: string }) | null> {
  await staff();
  const db = await getDb();
  const r = await findCustomer(db, { phone: contact?.phone ?? null, email: contact?.email ?? null });
  return r ? { ...toOption(r), type: r.type } : null;
}
