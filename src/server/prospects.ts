import "server-only";
import { eq, or } from "drizzle-orm";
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
  const conds = [email ? eq(schema.customers.email, email) : undefined, phone ? eq(schema.customers.phone, phone) : undefined].filter((c) => c !== undefined);
  const [found] = await db.select({ id: schema.customers.id }).from(schema.customers).where(or(...conds)).limit(1);
  if (found) return found.id;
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
