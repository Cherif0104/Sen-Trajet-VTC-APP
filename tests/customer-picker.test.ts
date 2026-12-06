import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
const role = { current: "commercial" };
vi.mock("@/server/auth", () => ({ getCurrentUser: async () => ({ id: "u", role: role.current, fullName: "Test" }) }));

import { eq, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/server/db";
import { matchCustomer, searchCustomers } from "@/server/actions/customer-picker";

let db: DB;
let prospectId: string;

beforeAll(async () => {
  if (process.env.DATABASE_URL) throw new Error("Tests interrompus : DATABASE_URL pointe vers une base distante.");
  db = await getDb();
  const [c] = await db
    .insert(schema.customers)
    .values({ fullName: "Awa Picker Fall", companyName: "Baobab Voyages Picker", phone: "+221 78 421 33 90", email: "awa.picker@example.com", source: "import_contacts", status: "prospect" })
    .returning();
  prospectId = c.id;
});

describe("sélecteur de client", () => {
  it("trouve un contact importé par téléphone quel que soit le format", async () => {
    for (const q of ["78 421 33 90", "+221784213390", "00221 78-421-33-90", "4213390"]) {
      const r = await searchCustomers(q);
      expect(r.map((o) => o.value), q).toContain(prospectId);
    }
  });

  it("ne renvoie pas une liste vide pour une saisie courte", async () => {
    await db.insert(schema.customers).values({ fullName: "Garage 78 Picker", phone: "+221 33 800 11 22", status: "prospect" });
    expect((await searchCustomers("78")).map((o) => o.label)).toContain("Garage 78 Picker");
  });

  it("trouve par nom, société et e-mail, mots dans le désordre", async () => {
    for (const q of ["fall awa", "Baobab", "awa.picker@", "Picker Baobab"]) {
      const r = await searchCustomers(q);
      expect(r.map((o) => o.value), q).toContain(prospectId);
    }
    const [o] = await searchCustomers("Baobab Voyages Picker");
    expect(o).toMatchObject({ label: "Baobab Voyages Picker · Awa Picker Fall", status: "prospect" });
    expect(o.detail).toContain("78 421 33 90");
  });

  it("retrouve la fiche existante d'un téléphone ou d'un e-mail saisis", async () => {
    expect((await matchCustomer({ phone: "784213390" }))?.value).toBe(prospectId);
    expect((await matchCustomer({ email: "AWA.PICKER@example.com" }))?.value).toBe(prospectId);
    expect(await matchCustomer({ phone: "700000001" })).toBeNull();
  });

  it("est réservé à l'équipe", async () => {
    role.current = "client";
    await expect(searchCustomers("Baobab")).rejects.toThrow("non autorisée");
    role.current = "commercial";
  });

  it("rattrapage : un prospect avec un devis accepté devient client", async () => {
    await db.insert(schema.quotes).values({ number: "DEV-TEST-PICKER", customerId: prospectId, items: [{ label: "Test", quantity: 1, unitPrice: 1000 }], subtotal: 1000, taxRate: 0, taxAmount: 0, total: 1000, status: "accepte" });
    const [other] = await db.insert(schema.customers).values({ fullName: "Prospect Sans Devis Picker", phone: "+221 76 111 22 33", status: "prospect" }).returning();
    const migration = readFileSync("drizzle/0016_clients_devis_acceptes.sql", "utf8");
    await db.execute(sql.raw(migration));
    const [a] = await db.select({ status: schema.customers.status }).from(schema.customers).where(eq(schema.customers.id, prospectId));
    const [b] = await db.select({ status: schema.customers.status }).from(schema.customers).where(eq(schema.customers.id, other.id));
    expect(a.status).toBe("client");
    expect(b.status).toBe("prospect");
  });
});
