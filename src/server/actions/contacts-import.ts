"use server";

import { isCrossSite, CROSS_SITE } from "../admin/util";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { assertPermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { audit } from "@/server/core";
import { customersByContacts } from "@/server/customers";
import { emailKey, phoneKey, type ImportedContact } from "@/lib/contacts";

const MAX_BATCH = 500;

export type ContactMatch = { index: number; customerId: string; name: string; status: string } | null;

function sanitize(list: unknown): ImportedContact[] {
  if (!Array.isArray(list) || list.length > MAX_BATCH) throw new Error("Lot de contacts invalide.");
  const cut = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  return list.map((c: Record<string, unknown>) => ({
    fullName: cut(c?.fullName, 160) ?? "",
    companyName: cut(c?.companyName, 160),
    phone: cut(c?.phone, 40),
    otherPhones: Array.isArray(c?.otherPhones) ? c.otherPhones.slice(0, 5).map((p) => cut(p, 40)).filter((p): p is string => !!p) : [],
    email: emailKey(cut(c?.email, 200)),
    city: cut(c?.city, 80),
    notes: cut(c?.notes, 1000),
  }));
}

const keysOf = (c: ImportedContact) => [c.phone, ...c.otherPhones].map(phoneKey).filter((k): k is string => !!k);

async function matchAll(conn: Parameters<typeof customersByContacts>[0], list: ImportedContact[]) {
  const idx = await customersByContacts(conn, list.map((c) => c.email).filter((e): e is string => !!e), list.flatMap(keysOf));
  return list.map((c) => (c.email ? idx.byEmail.get(c.email) : undefined) ?? keysOf(c).map((k) => idx.byKey.get(k)).find(Boolean) ?? null);
}

/** Aperçu : pour chaque contact du fichier, la fiche déjà présente dans la base (même e-mail ou même numéro). */
export async function previewContacts(list: unknown): Promise<{ ok: true; matches: ContactMatch[] } | { ok: false; message: string }> {
  await assertPermission("customers.manage");
  try {
    const contacts = sanitize(list);
    const found = await matchAll(await getDb(), contacts);
    return { ok: true, matches: found.map((f, index) => (f ? { index, customerId: f.id, name: f.companyName ?? f.fullName, status: f.status } : null)) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Aperçu impossible." };
  }
}

/**
 * Import d'un lot : nouveaux contacts en prospects (carnet partagé avec l'équipe), fiches existantes
 * seulement complétées sur les champs vides. Aucun accès à l'espace client n'est créé, aucun message envoyé.
 */
export async function importContacts(list: unknown, fileName: string): Promise<{ ok: true; created: number; completed: number; unchanged: number; skipped: number } | { ok: false; message: string }> {
  if (await isCrossSite()) return { ok: false, message: CROSS_SITE };
  const user = await assertPermission("customers.manage");
  try {
    const contacts = sanitize(list);
    const db = await getDb();
    let created = 0;
    let completed = 0;
    let unchanged = 0;
    let skipped = 0;
    await db.transaction(async (tx) => {
      const seen = new Map<string, string>();
      const found = await matchAll(tx, contacts);
      for (const [i, c] of contacts.entries()) {
        if (!c.phone && !c.email) {
          skipped++;
          continue;
        }
        const keys = [...keysOf(c), ...(c.email ? [`@${c.email}`] : [])];
        const already = keys.map((k) => seen.get(k)).find(Boolean);
        const existing = found[i] ?? (already ? (await tx.select().from(schema.customers).where(eq(schema.customers.id, already)))[0] : null);
        const extraPhones = c.otherPhones.length ? `Autres numéros : ${c.otherPhones.join(", ")}` : null;
        if (existing) {
          const patch = {
            email: existing.email ?? c.email,
            phone: existing.phone ?? c.phone,
            companyName: existing.companyName ?? c.companyName,
            city: existing.city ?? c.city,
            notes: existing.notes ?? ([c.notes, extraPhones].filter(Boolean).join("\n") || null),
          };
          const changed = (Object.keys(patch) as (keyof typeof patch)[]).some((k) => patch[k] !== existing[k]);
          if (changed) {
            await tx.update(schema.customers).set({ ...patch, updatedAt: new Date() }).where(eq(schema.customers.id, existing.id));
            completed++;
          } else unchanged++;
          for (const k of keys) seen.set(k, existing.id);
          continue;
        }
        const [row] = await tx
          .insert(schema.customers)
          .values({
            fullName: c.fullName || c.companyName || c.phone || c.email || "Contact",
            companyName: c.companyName,
            type: c.companyName ? "entreprise" : "particulier",
            email: c.email,
            phone: c.phone,
            city: c.city,
            notes: [c.notes, extraPhones].filter(Boolean).join("\n") || null,
            source: "import_contacts",
            status: "prospect",
          })
          .returning({ id: schema.customers.id });
        for (const k of keys) seen.set(k, row.id);
        created++;
      }
    });
    await audit(user.id, "customer.import", "customer", null, { fileName: fileName.slice(0, 120), created, completed, unchanged, skipped });
    revalidatePath("/admin/clients");
    return { ok: true, created, completed, unchanged, skipped };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Import impossible." };
  }
}
