import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

import { eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/server/db";
import { dueOf, recordIncoming, requireBalanceOnStart } from "@/server/payments";
import { renderReceiptPdf } from "@/server/pdf";
import { discountForTarget } from "@/lib/negotiation";
import { computeDocTotals } from "@/lib/totals";
import { DEFAULT_SETTINGS } from "@/lib/site-content";

const items = [{ label: "Location berline avec chauffeur", quantity: 3, unitPrice: 85_000 }];

describe("contre-proposition", () => {
  it("trouve la remise qui ramène le devis au montant convenu", () => {
    const r = discountForTarget(items, 18, 250_000);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Math.abs(r.totals.total - 250_000)).toBeLessThanOrEqual(1);
    expect(r.totals.discountLabel).toBe("Remise négociée");
    expect(r.totals.subtotal + r.discount).toBe(255_000);
  });
  it("refuse un montant nul ou supérieur au total sans remise", () => {
    expect(discountForTarget(items, 18, 0).ok).toBe(false);
    expect(discountForTarget(items, 18, 400_000).ok).toBe(false);
  });
});

describe("acompte, solde et reçu", () => {
  let db: DB;
  let quoteId: string;
  const user = { id: "" };

  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw new Error("Tests interrompus : DATABASE_URL pointe vers une base distante.");
    db = await getDb();
    const [admin] = await db.select().from(schema.users).limit(1);
    user.id = admin?.id ?? (await db.insert(schema.users).values({ email: `finance-${Date.now()}@test.local`, fullName: "Finance test", role: "finance", passwordHash: "x" }).returning())[0].id;
    const [c] = await db.insert(schema.customers).values({ fullName: "Client test paiements" }).returning();
    const t = computeDocTotals(items, 18, null);
    const [q] = await db
      .insert(schema.quotes)
      .values({ number: `DEV-TEST-${Date.now()}`, customerId: c.id, items, subtotal: t.subtotal, taxRate: 18, taxAmount: t.taxAmount, total: t.total, depositAmount: 100_000, status: "envoye" })
      .returning();
    quoteId = q.id;
  });

  it("demande d'abord l'acompte, puis rien avant acceptation", async () => {
    const due = await dueOf(db, { quoteId });
    expect(due).toMatchObject({ doc: "devis", kind: "acompte", amount: 100_000 });
    await db.transaction((tx) => recordIncoming(tx, { quoteId, amount: 100_000, method: "wave", reference: "WAVE-1", paidAt: new Date().toISOString().slice(0, 10), userId: user.id }));
    expect(await dueOf(db, { quoteId })).toBeNull();
  });

  it("une fois accepté, le solde complet est dû et ne peut pas être dépassé", async () => {
    await db.update(schema.quotes).set({ status: "accepte" }).where(eq(schema.quotes.id, quoteId));
    const due = await dueOf(db, { quoteId });
    expect(due).toMatchObject({ kind: "solde", amount: 300_900 - 100_000 });
    await expect(db.transaction((tx) => recordIncoming(tx, { quoteId, amount: 999_999, method: "wave", reference: null, paidAt: new Date().toISOString().slice(0, 10), userId: user.id }))).rejects.toThrow(/reste/);
  });

  it("catégorise l'acompte et génère un reçu PDF", async () => {
    const [p] = await db.select().from(schema.payments).where(eq(schema.payments.quoteId, quoteId));
    expect(p.category).toBe("acompte");
    const pdf = await renderReceiptPdf({
      number: "REC-TEST-1",
      issuedOn: "2026-12-05",
      client: { name: "Client test paiements" },
      amount: p.amount,
      paidOn: p.paidAt,
      method: p.method,
      reference: p.reference,
      purpose: "Acompte",
      docLabel: "Devis DEV-TEST",
      docTotal: 300_900,
      paidToDate: 100_000,
      settled: false,
      settings: DEFAULT_SETTINGS,
    });
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
  });

  it("au démarrage de la prestation, le solde complet est demandé une seule fois", async () => {
    const stamp = Date.now();
    const [r] = await db.insert(schema.requests).values({ reference: `DEM-TEST-${stamp}`, serviceType: "location", contactName: "Client test", email: "test@example.com", phone: "770000000" }).returning();
    await db.update(schema.quotes).set({ requestId: r.id }).where(eq(schema.quotes.id, quoteId));
    const [m] = await db.insert(schema.missions).values({ reference: `MIS-TEST-${stamp}`, requestId: r.id }).returning();
    const due = await db.transaction((tx) => requireBalanceOnStart(tx, m, user.id));
    expect(due).toMatchObject({ rest: 200_900 });
    await db.transaction((tx) => requireBalanceOnStart(tx, m, user.id));
    const asks = await db.select().from(schema.paymentRequests).where(eq(schema.paymentRequests.quoteId, quoteId));
    expect(asks).toHaveLength(1);
    expect(asks[0]).toMatchObject({ kind: "solde", amount: 200_900, status: "demandee" });
  });
});
