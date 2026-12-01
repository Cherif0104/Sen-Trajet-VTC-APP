import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

import { eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/server/db";
import { nextReference } from "@/server/core";
import { seedAdmin, DEMO_PASSWORD } from "@/server/db/seed";
import { hashPassword, verifyPassword } from "@/server/password";
import { renderCommercialPdf } from "@/server/pdf";
import { DEFAULT_SETTINGS } from "@/lib/site-content";
import { canDecide, decide, openApproval, resolveApprover } from "@/server/approvals";
import type { CurrentUser } from "@/server/auth";

let db: DB;

beforeAll(async () => {
  if (process.env.DATABASE_URL) throw new Error("Tests interrompus : DATABASE_URL pointe vers une base distante.");
  db = await getDb();
});

describe("mots de passe", () => {
  it("hache avec scrypt et vérifie", async () => {
    const h = await hashPassword("Secret#2026");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("Secret#2026", h)).toBe(true);
    expect(await verifyPassword("mauvais", h)).toBe(false);
  });
});

describe("base locale", () => {
  it("applique les migrations et charge les comptes de démonstration", async () => {
    const [u] = await db.select().from(schema.users).where(eq(schema.users.email, "client@demo.sentrajet.sn"));
    expect(u?.role).toBe("client");
    expect(await verifyPassword(DEMO_PASSWORD, u.passwordHash)).toBe(true);
  });

  it("numérote les références sans doublon", async () => {
    const a = await nextReference(db, "invoice");
    const b = await nextReference(db, "invoice");
    expect(a).toMatch(/^FAC-\d{4}-\d{5}$/);
    expect(Number(b.slice(-5))).toBe(Number(a.slice(-5)) + 1);
  });

  it("crée le super administrateur une seule fois depuis l'environnement", async () => {
    const env = { SEED_ADMIN_EMAIL: "Direction@Example.sn", SEED_ADMIN_PASSWORD: "Motdepasse#2026" } as unknown as NodeJS.ProcessEnv;
    expect(await seedAdmin(db, env)).toBe("direction@example.sn");
    expect(await seedAdmin(db, env)).toBeNull();
    const [u] = await db.select().from(schema.users).where(eq(schema.users.email, "direction@example.sn"));
    expect(u.role).toBe("super_admin");
    expect(await seedAdmin(db, {} as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});

describe("PDF", () => {
  it("génère un devis PDF valide", async () => {
    const bytes = await renderCommercialPdf({
      kind: "DEVIS",
      number: "DEV-2026-00001",
      date: "2026-10-25",
      client: { name: "Awa Ndiaye", email: "awa@example.sn" },
      items: [{ label: "Transfert AIBD – Plateau", quantity: 1, unitPrice: 45000 }],
      subtotal: 45000,
      taxRate: 18,
      taxAmount: 8100,
      total: 53100,
      settings: DEFAULT_SETTINGS,
    });
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
  });

  it("appose logo et cachet, brouillon compris", async () => {
    const { readFile } = await import("node:fs/promises");
    const logo = new Uint8Array(await readFile("public/brand/logo-document.png"));
    const base = {
      kind: "FACTURE" as const,
      number: "FAC-2026-00002",
      date: "18/11/2026",
      client: { name: "Client test", company: "Société test" },
      items: Array.from({ length: 30 }, (_, i) => ({ label: `Mise à disposition Toyota Hiace avec chauffeur, journée ${i + 1}`, quantity: 1, unitPrice: 85000 })),
      subtotal: 2550000,
      taxRate: 18,
      taxAmount: 459000,
      total: 3009000,
      amountPaid: 1000000,
      notes: "Paiement à réception.",
      settings: { ...DEFAULT_SETTINGS, documents: { ...DEFAULT_SETTINGS.documents, directorMessage: "Texte de test." } },
      logo,
      stamp: logo,
    };
    const final = await renderCommercialPdf({ ...base, isFinal: true });
    const draft = await renderCommercialPdf({ ...base, isFinal: false });
    const noStamp = await renderCommercialPdf({ ...base, isFinal: false, stamp: null });
    expect(Buffer.from(final.slice(0, 5)).toString()).toBe("%PDF-");
    expect(draft.length).toBeGreaterThan(noStamp.length + 1000);
  });
});

describe("validation N+1", () => {
  const userByEmail = async (email: string) => {
    const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    return u as unknown as CurrentUser;
  };

  it("remonte la hiérarchie jusqu'au manager disposant d'un compte", async () => {
    const chauffeur = await userByEmail("chauffeur@demo.sentrajet.sn");
    const flotte = await userByEmail("flotte@demo.sentrajet.sn");
    const mecano = await userByEmail("mecanicien@demo.sentrajet.sn");
    expect((await resolveApprover(db, chauffeur.id)).userId).toBe(flotte.id);
    expect((await resolveApprover(db, mecano.id)).userId).toBe(flotte.id);
    const admin = await userByEmail("admin@demo.sentrajet.sn");
    expect(await resolveApprover(db, admin.id)).toEqual({ userId: null, label: "Direction" });
  });

  it("une note de frais n'est validée que par le N+1, jamais par son auteur", async () => {
    const chauffeur = await userByEmail("chauffeur@demo.sentrajet.sn");
    const flotte = await userByEmail("flotte@demo.sentrajet.sn");
    const [exp] = await db
      .insert(schema.expenses)
      .values({ category: "note_de_frais", label: "Repas mission (test)", amountHt: 5000, taxAmount: 0, amountTtc: 5000, spentAt: "2026-11-10", paymentMethod: "wave", paymentReference: "T-1" })
      .returning();
    const r = await openApproval(db, { kind: "expense", entityId: exp.id, title: "Note de frais test", amount: 5000, requester: chauffeur });
    expect(r.autoApproved).toBe(false);
    const [a] = await db.select().from(schema.approvals).where(eq(schema.approvals.entityId, exp.id));
    expect(canDecide(chauffeur, a)).toBe(false);
    expect(canDecide(flotte, a)).toBe(true);
    expect((await decide(flotte, a.id, false, null)).ok).toBe(false);
    expect((await decide(flotte, a.id, true, null)).ok).toBe(true);
    const [after] = await db.select().from(schema.expenses).where(eq(schema.expenses.id, exp.id));
    expect(after.status).toBe("validee");
  });
});
