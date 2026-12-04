"use server";

import { revalidatePath } from "next/cache";
import { eq, or } from "drizzle-orm";
import { assertPermission } from "@/server/auth";
import { autoSpaceAccess } from "../access";
import { getDb, schema } from "@/server/db";
import { audit } from "@/server/core";
import { UserError, int, oneOf, str } from "@/server/admin/util";
import { ACCOUNT_TYPES, SUPPLIER_CATEGORIES, VEHICLE_OWNERSHIP } from "@/lib/domain";
import { QUICK_KINDS, type QuickKind } from "@/lib/quick-create";
import { slugify } from "@/lib/format";

type Result = { ok: true; option: { value: string; label: string }; existed?: boolean } | { ok: false; message: string };

/** Crée la référence manquante depuis une liste de choix (client, véhicule, chauffeur…) et la renvoie sélectionnable. */
export async function quickCreate(kind: QuickKind, fd: FormData): Promise<Result> {
  const meta = QUICK_KINDS[kind];
  if (!meta) return { ok: false, message: "Type inconnu." };
  const user = await assertPermission(meta.permission);
  try {
    const db = await getDb();
    if (kind === "client") {
      const fullName = str(fd, "fullName");
      const phone = str(fd, "phone");
      const email = str(fd, "email")?.toLowerCase() ?? null;
      const companyName = str(fd, "companyName");
      if (!fullName) throw new UserError("Indiquez le nom du client.");
      if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new UserError("E-mail invalide.");
      const conds = [email ? eq(schema.customers.email, email) : undefined, phone ? eq(schema.customers.phone, phone) : undefined].filter((c) => c !== undefined);
      const [found] = conds.length ? await db.select().from(schema.customers).where(or(...conds)).limit(1) : [];
      if (found) return { ok: true, existed: true, option: { value: found.id, label: [found.companyName, found.fullName, found.email].filter(Boolean).join(" · ") } };
      const [c] = await db
        .insert(schema.customers)
        .values({ fullName, phone, email, companyName, type: oneOf(fd, "type", ACCOUNT_TYPES, "particulier"), source: "saisie_rapide", status: "prospect" })
        .returning();
      await audit(user.id, "customer.quick_create", "customer", c.id);
      await autoSpaceAccess("client", c.id, user.id);
      revalidatePath("/admin/clients");
      return { ok: true, option: { value: c.id, label: [c.companyName, c.fullName, c.email].filter(Boolean).join(" · ") } };
    }
    if (kind === "vehicule") {
      const brand = str(fd, "brand");
      const model = str(fd, "model");
      if (!brand || !model) throw new UserError("Indiquez la marque et le modèle.");
      const seats = int(fd, "seats");
      if (seats !== null && (seats < 1 || seats > 100)) throw new UserError("Nombre de places invalide.");
      const plate = str(fd, "plate")?.toUpperCase() ?? null;
      const slug = `${slugify(`${brand} ${model}`) || "vehicule"}-${crypto.randomUUID().slice(0, 6)}`;
      const [v] = await db
        .insert(schema.vehicles)
        .values({ brand, model, plate, seats, slug, ownership: oneOf(fd, "ownership", VEHICLE_OWNERSHIP, "propre") })
        .returning({ id: schema.vehicles.id });
      await audit(user.id, "vehicle.quick_create", "vehicle", v.id);
      revalidatePath("/admin/vehicules");
      return { ok: true, option: { value: v.id, label: `${brand} ${model}${plate ? ` · ${plate}` : ""}` } };
    }
    if (kind === "chauffeur") {
      const fullName = str(fd, "fullName");
      if (!fullName) throw new UserError("Indiquez le nom du chauffeur.");
      const [d] = await db.insert(schema.drivers).values({ fullName, phone: str(fd, "phone") }).returning({ id: schema.drivers.id });
      await audit(user.id, "driver.quick_create", "driver", d.id);
      await autoSpaceAccess("chauffeur", d.id, user.id);
      revalidatePath("/admin/chauffeurs");
      return { ok: true, option: { value: d.id, label: fullName } };
    }
    if (kind === "fournisseur") {
      const name = str(fd, "name");
      if (!name) throw new UserError("Indiquez le nom du fournisseur.");
      const [s] = await db
        .insert(schema.suppliers)
        .values({ name, phone: str(fd, "phone"), category: oneOf(fd, "category", SUPPLIER_CATEGORIES, "autre") })
        .returning({ id: schema.suppliers.id });
      await audit(user.id, "supplier.quick_create", "supplier", s.id);
      revalidatePath("/admin/fournisseurs");
      return { ok: true, option: { value: s.id, label: name } };
    }
    const fullName = str(fd, "fullName");
    if (!fullName) throw new UserError("Indiquez le nom du propriétaire.");
    const [o] = await db.insert(schema.owners).values({ fullName, phone: str(fd, "phone"), email: str(fd, "email")?.toLowerCase() ?? null }).returning({ id: schema.owners.id });
    await audit(user.id, "owner.quick_create", "owner", o.id);
    await autoSpaceAccess("proprietaire", o.id, user.id);
    revalidatePath("/admin/proprietaires");
    return { ok: true, option: { value: o.id, label: fullName } };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message };
    console.error(e);
    return { ok: false, message: "Enregistrement impossible. Réessayez." };
  }
}
