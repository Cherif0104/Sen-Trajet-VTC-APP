import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";
import { can, homeFor, isStaff, ROLE_PERMISSIONS, PERMISSIONS, PERMISSION_LABELS } from "@/lib/permissions";
import { computeTotals } from "@/lib/totals";
import { fcfa, slugify } from "@/lib/format";

describe("permissions", () => {
  it("donne tous les droits au super administrateur", () => {
    for (const p of PERMISSIONS) expect(can("super_admin", p)).toBe(true);
  });

  it("cloisonne les rôles métiers", () => {
    expect(can("commercial", "finance.manage")).toBe(false);
    expect(can("commercial", "users.manage")).toBe(false);
    expect(can("flotte", "invoices.manage")).toBe(false);
    expect(can("financier", "vehicles.manage")).toBe(false);
    expect(can("financier", "audit.view")).toBe(false);
  });

  it("ne donne aucun droit back-office aux comptes externes", () => {
    for (const role of ["client", "proprietaire"] as const) {
      expect(ROLE_PERMISSIONS[role]).toEqual([]);
      expect(isStaff(role)).toBe(false);
    }
    expect(ROLE_PERMISSIONS.chauffeur).toEqual(["self.service"]);
    expect(isStaff("chauffeur")).toBe(false);
    expect(can(null, "dashboard.view")).toBe(false);
    expect(can("inconnu", "dashboard.view")).toBe(false);
  });

  it("oriente chaque rôle vers son espace", () => {
    expect(homeFor("admin")).toBe("/admin");
    expect(homeFor("client")).toBe("/espace");
    expect(homeFor("proprietaire")).toBe("/proprietaire");
    expect(homeFor("chauffeur")).toBe("/chauffeur");
  });

  it("libelle chaque permission", () => {
    for (const p of PERMISSIONS) expect(PERMISSION_LABELS[p]).toBeTruthy();
  });
});

describe("totaux", () => {
  it("calcule HT, TVA et TTC en FCFA entiers", () => {
    expect(computeTotals([{ quantity: 2, unitPrice: 75000 }, { quantity: 1, unitPrice: 60000 }], 18)).toEqual({
      subtotal: 210000,
      taxAmount: 37800,
      total: 247800,
    });
    expect(computeTotals([], 18)).toEqual({ subtotal: 0, taxAmount: 0, total: 0 });
    expect(computeTotals([{ quantity: 1, unitPrice: 1001 }], 0).total).toBe(1001);
  });
});

describe("export CSV", () => {
  it("neutralise les formules et échappe les séparateurs", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell('Dakar; "Plateau"')).toBe('"Dakar; ""Plateau"""');
    expect(csvCell(null)).toBe("");
  });

  it("produit un fichier lisible par Excel", () => {
    const out = toCsv(["a", "b"], [[1, "x"]]);
    expect(out.startsWith("\uFEFF")).toBe(true);
    expect(out).toBe("\uFEFFa;b\r\n1;x");
  });
});

describe("format", () => {
  it("affiche les montants en FCFA", () => {
    expect(fcfa(150000).replace(/\s/g, " ")).toMatch(/150 000 FCFA/);
  });
  it("génère des slugs sans accents", () => {
    expect(slugify("Mercedes Classe É 2024")).toBe("mercedes-classe-e-2024");
  });
});

describe("montants en lettres", () => {
  it("respecte les règles d'accord", async () => {
    const { numberToFrenchWords: w } = await import("@/lib/number-words");
    expect(w(0)).toBe("zéro");
    expect(w(21)).toBe("vingt et un");
    expect(w(71)).toBe("soixante et onze");
    expect(w(80)).toBe("quatre-vingts");
    expect(w(91)).toBe("quatre-vingt-onze");
    expect(w(200)).toBe("deux cents");
    expect(w(250)).toBe("deux cent cinquante");
    expect(w(1000)).toBe("mille");
    expect(w(80000)).toBe("quatre-vingt mille");
    expect(w(200000)).toBe("deux cent mille");
    expect(w(500000)).toBe("cinq cent mille");
    expect(w(1_250_000)).toBe("un million deux cent cinquante mille");
    expect(w(200_000_000)).toBe("deux cents millions");
    expect(w(53100)).toBe("cinquante-trois mille cent");
  });
});

describe("échéancier fournisseur", () => {
  it("génère douze loyers le 10 et une caution en cinq versements", async () => {
    const { buildSchedule, daysLate } = await import("@/lib/schedule");
    const items = buildSchedule({ startDate: "2026-11-01", endDate: "2027-10-31", paymentDay: 10, monthlyAmount: 500000, deposit: 1000000, depositInstallments: 5 });
    const rents = items.filter((i) => i.kind === "loyer");
    const deposit = items.filter((i) => i.kind === "caution");
    expect(rents).toHaveLength(12);
    expect(rents[0]).toMatchObject({ dueDate: "2026-11-10", label: "Loyer novembre 2026", amount: 500000 });
    expect(rents.at(-1)?.dueDate).toBe("2027-10-10");
    expect(deposit.map((d) => d.dueDate)).toEqual(["2026-11-10", "2026-12-10", "2027-01-10", "2027-02-10", "2027-03-10"]);
    expect(deposit.reduce((s, d) => s + d.amount, 0)).toBe(1000000);
    expect(daysLate("2026-11-10", "2026-11-18")).toBe(8);
    expect(daysLate("2026-11-10", "2026-11-10")).toBe(0);
  });

  it("place le premier loyer à la date de début si le jour d'échéance est déjà passé", async () => {
    const { buildSchedule } = await import("@/lib/schedule");
    const items = buildSchedule({ startDate: "2026-11-15", endDate: "2027-01-14", paymentDay: 10, monthlyAmount: 100 });
    expect(items.map((i) => i.dueDate)).toEqual(["2026-11-15", "2026-12-10", "2027-01-10"]);
  });
});

describe("corrections", () => {
  it("seul le super administrateur peut corriger ou supprimer une saisie", () => {
    expect(can("super_admin", "data.correct")).toBe(true);
    for (const role of Object.keys(ROLE_PERMISSIONS).filter((r) => r !== "super_admin")) expect(can(role, "data.correct"), role).toBe(false);
  });
});

describe("situation réelle d'un échéancier", () => {
  it("sépare réglé, en retard, à venir et annulé", async () => {
    const { payablesSituation } = await import("@/lib/schedule");
    const st = payablesSituation(
      [
        { kind: "caution", label: "Caution 1/5", amount: 200_000, dueDate: "2026-11-01", status: "annule" },
        { kind: "loyer", label: "Loyer novembre", amount: 1_100_000, dueDate: "2026-11-05", status: "paye", notes: "Sans pièce : payé avant la mise en service" },
        { kind: "loyer", label: "Loyer décembre", amount: 1_100_000, dueDate: "2026-12-05", status: "a_payer" },
        { kind: "loyer", label: "Loyer octobre", amount: 1_100_000, dueDate: "2026-10-05", status: "a_payer" },
      ],
      "2026-11-19",
    );
    expect(st.paid).toBe(1_100_000);
    expect(st.unprovenCount).toBe(1);
    expect(st.overdue).toBe(1_100_000);
    expect(st.soon).toBe(1_100_000);
    expect(st.cancelled).toBe(200_000);
    expect(st.planned).toBe(3_300_000);
    expect(st.next?.label).toBe("Loyer décembre");
  });
});

describe("lignes de devis et de facture", () => {
  it("lit les montants saisis avec espaces ou points et signale la désignation manquante", async () => {
    const { parseLines } = await import("@/lib/line-items");
    expect(parseLines(["Location", ""], ["1", "1"], ["150.000", ""]).items).toEqual([{ label: "Location", quantity: 1, unitPrice: 150_000 }]);
    expect(parseLines(["Location"], ["2"], ["150 000"]).items[0].unitPrice).toBe(150_000);
    expect(parseLines([""], ["1"], ["150000"]).error).toMatch(/Ligne 1 : indiquez la désignation/);
    expect(parseLines([""], ["1"], [""]).error).toMatch(/au moins une ligne/);
  });
});

describe("simulateur tarifaire", () => {
  const profile = { vehicleCostPerDay: 20_000, driverCostPerDay: 10_000, fuelCostPerKm: 100, maintenanceCostPerKm: 20, includedKmPerDayDakar: 150, includedKmPerDayOutside: 210, extraKmPrice: null, minMarginPct: 20, targetMarginPct: 30 };
  it("marge sur le prix de vente, km inclus selon le nombre de jours", async () => {
    const { simulate, priceForMargin } = await import("@/lib/pricing");
    expect(priceForMargin(80_000, 20)).toBe(100_000);
    const s = simulate(profile, { days: 2, km: 500, zone: "hors_dakar", withDriver: true, extras: [{ label: "Péage", amount: 5_000 }], marginPct: 20, roundTo: 0 });
    expect(s.includedKm).toBe(420);
    expect(s.extraKm).toBe(80);
    expect(s.floor).toBe(2 * 20_000 + 2 * 10_000 + 420 * 120);
    expect(s.dayPrice).toBe(Math.round(priceForMargin(s.floor, 20) / 2));
    expect(s.extraKmUnit).toBe(150);
    expect(s.subtotal).toBe(s.dayPrice * 2 + 80 * 150 + 5_000);
  });
  it("arrondit le prix journalier au palier supérieur", async () => {
    const { simulate } = await import("@/lib/pricing");
    const s = simulate(profile, { days: 1, km: 100, zone: "dakar", withDriver: false, extras: [], marginPct: 30, roundTo: 1_000 });
    expect(s.dayPrice % 1_000).toBe(0);
    expect(s.dayPrice).toBeGreaterThanOrEqual((20_000 + 100 * 120) / 0.7);
  });
});

describe("échéancier de facture", () => {
  it("découpe en tranches mensuelles et solde dans l'ordre", async () => {
    const { splitSchedule, scheduleStatus } = await import("@/lib/installments");
    const s = splitSchedule(100_000, 3, "2026-01-31");
    expect(s.map((x) => x.dueDate)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    expect(s.reduce((a, x) => a + x.amount, 0)).toBe(100_000);
    const st = scheduleStatus(s, 40_000, "2026-03-01");
    expect(st.map((x) => x.status)).toEqual(["payee", "en_retard", "a_venir"]);
  });
});

describe("données structurées", () => {
  it("empêche de fermer la balise script", async () => {
    const { jsonLdHtml } = await import("@/lib/json-ld");
    const out = jsonLdHtml({ a: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("</script>");
    expect(JSON.parse(out).a).toBe("</script><script>alert(1)</script>");
  });
});
