import "server-only";
import { eq } from "drizzle-orm";
import { findCustomer } from "@/server/customers";
import { getDb, schema } from "@/server/db";
import { UserError, oneOf, str } from "@/server/admin/util";
import { ACCOUNT_TYPES } from "@/lib/domain";

/** Retrouve un contact existant (e-mail ou téléphone) ou l'enregistre comme prospect. */
export async function prospectFrom(fd: FormData, source: string): Promise<string> {
  const existing = str(fd, "customerId");
  if (existing) return existing;
  const fullName = str(fd, "fullName");
  const phone = str(fd, "phone");
  const email = str(fd, "email")?.toLowerCase() ?? null;
  if (!fullName) throw new UserError("Indiquez le nom du client ou choisissez un client existant.", { cause: "fullName" });
  if (!phone && !email) throw new UserError("Indiquez au moins un téléphone ou un e-mail pour recontacter le prospect.", { cause: "phone" });
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new UserError("E-mail invalide.", { cause: "email" });
  const db = await getDb();
  const found = await findCustomer(db, { email, phone });
  if (found) {
    await db
      .update(schema.customers)
      .set({ email: found.email ?? email, phone: found.phone ?? phone, companyName: found.companyName ?? str(fd, "companyName"), updatedAt: new Date() })
      .where(eq(schema.customers.id, found.id));
    return found.id;
  }
  const [c] = await db
    .insert(schema.customers)
    .values({
      fullName,
      phone,
      email,
      type: oneOf(fd, "type", ACCOUNT_TYPES, "particulier"),
      companyName: str(fd, "companyName"),
      city: str(fd, "city"),
      address: str(fd, "address"),
      source,
      status: "prospect",
    })
    .returning({ id: schema.customers.id });
  return c.id;
}
