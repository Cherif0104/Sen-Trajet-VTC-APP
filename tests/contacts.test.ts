import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

import { eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/server/db";
import { findCustomer } from "@/server/customers";
import { dedupeContacts, parseContactsCsv, parseContactsFile, parseVcf, phoneKey } from "@/lib/contacts";

describe("clé de téléphone", () => {
  it("reconnaît le même numéro quel que soit le format", () => {
    for (const p of ["+221 77 123 45 67", "00221771234567", "77 123 45 67", "771234567", "(+221) 77.123.45.67"]) expect(phoneKey(p)).toBe("771234567");
    expect(phoneKey("1234")).toBeNull();
    expect(phoneKey(null)).toBeNull();
  });
});

describe("lecture des fichiers de contacts", () => {
  it("lit un vCard Android : lignes repliées, accents encodés, plusieurs numéros", () => {
    const vcf = [
      "BEGIN:VCARD",
      "VERSION:2.1",
      "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Ndiaye;=C3=89lodie;;;",
      "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=C3=89lodie Ndiaye",
      "TEL;HOME:33 820 00 00",
      "TEL;CELL:+221 77 123 45 67",
      "EMAIL;HOME:Elodie@Example.com",
      "ORG:Société Teranga Events",
      "NOTE:Cliente fidèle\\, séminaires",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Moussa ",
      " Diop",
      "TEL;TYPE=CELL:70 555 66 77",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Sans coordonnées",
      "END:VCARD",
    ].join("\r\n");
    const list = parseVcf(vcf);
    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({ fullName: "Élodie Ndiaye", companyName: "Société Teranga Events", email: "elodie@example.com", phone: "+221 77 123 45 67", notes: "Cliente fidèle, séminaires" });
    expect(list[0].otherPhones).toHaveLength(1);
    expect(list[1]).toMatchObject({ fullName: "Moussa Diop", phone: "+221 70 555 66 77" });
    expect(list[2]).toMatchObject({ phone: null, email: null });
  });

  it("lit l'export CSV Google, valeurs multiples comprises", () => {
    const csv = [
      "First Name,Middle Name,Last Name,Organization Name,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Label,Phone 1 - Value,Address 1 - City",
      'Awa,,Fall,,* Work,awa@exemple.sn,Mobile,"+221 76 111 22 33 ::: 33 869 00 00",Dakar',
      "Ibrahima,,Sarr,Transports IS,,,Work,78 444 55 66,Thiès",
    ].join("\n");
    const list = parseContactsCsv(csv);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ fullName: "Awa Fall", email: "awa@exemple.sn", phone: "+221 76 111 22 33", city: "Dakar" });
    expect(list[0].otherPhones).toHaveLength(1);
    expect(list[1]).toMatchObject({ fullName: "Ibrahima Sarr", companyName: "Transports IS", city: "Thiès" });
  });

  it("lit un tableur français séparé par des points-virgules", () => {
    const list = parseContactsFile("contacts.csv", "Nom;Prénom;Téléphone;E-mail\nBa;Cheikh;77 000 11 22;\n");
    expect(list[0]).toMatchObject({ fullName: "Cheikh Ba", phone: "+221 77 000 11 22" });
  });

  it("refuse un fichier sans colonne téléphone ni e-mail", () => {
    expect(() => parseContactsCsv("Nom,Ville\nBa,Dakar")).toThrow(/téléphone ou e-mail/);
  });

  it("fusionne les doublons d'un même fichier", () => {
    const a = { fullName: "Awa Fall", companyName: null, phone: "+221 76 111 22 33", otherPhones: [], email: null, city: null, notes: null };
    const b = { ...a, fullName: "Awa F.", phone: "00221761112233", email: "awa@exemple.sn" };
    const { contacts, merged } = dedupeContacts([a, b]);
    expect(merged).toBe(1);
    expect(contacts).toHaveLength(1);
    expect(contacts[0]).toMatchObject({ fullName: "Awa Fall", email: "awa@exemple.sn" });
  });
});

describe("une personne = une fiche", () => {
  let db: DB;
  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw new Error("Tests interrompus : DATABASE_URL pointe vers une base distante.");
    db = await getDb();
  });

  it("la base calcule la même clé que l'application et retrouve le client par téléphone", async () => {
    const [c] = await db.insert(schema.customers).values({ fullName: "Prospect téléphone", phone: "+221 77 987 65 43" }).returning();
    const [row] = await db.select({ k: schema.customers.phoneKey }).from(schema.customers).where(eq(schema.customers.id, c.id));
    expect(row.k).toBe(phoneKey("+221 77 987 65 43"));
    expect((await findCustomer(db, { phone: "00221779876543" }))?.id).toBe(c.id);
    expect((await findCustomer(db, { phone: "779876543" }, c.id))).toBeNull();
  });
});
