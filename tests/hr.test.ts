import { describe, expect, it } from "vitest";
import { countDays, netPay, periodLabel } from "@/lib/hr";
import { contractAlerts } from "@/lib/contracts";
import { can } from "@/lib/permissions";
import { CONTRACT_FOR_OWNERSHIP } from "@/lib/domain";
import { missionResult, routeKey } from "@/lib/mission-result";

describe("RH", () => {
  it("compte les jours calendaires bornes incluses", () => {
    expect(countDays("2026-11-02", "2026-11-02")).toBe(1);
    expect(countDays("2026-11-28", "2026-12-02")).toBe(5);
  });

  it("calcule le net sans appliquer de taux automatique", () => {
    expect(netPay({ baseSalary: 200000, allowances: 30000, bonuses: 10000, deductions: 15000, advances: 50000 })).toBe(175000);
  });

  it("affiche la période en français", () => {
    expect(periodLabel("2026-11")).toBe("novembre 2026");
  });

  it("donne à chaque rôle les seuls accès prévus", () => {
    expect(can("rh", "hr.manage")).toBe(true);
    expect(can("rh", "accounting.manage")).toBe(false);
    expect(can("financier", "accounting.manage")).toBe(true);
    expect(can("mecanicien", "maintenance.manage")).toBe(true);
    expect(can("mecanicien", "finance.manage")).toBe(false);
    expect(can("employe", "dashboard.view")).toBe(true);
    expect(can("commercial", "hr.manage")).toBe(false);
  });
});

describe("Contrats", () => {
  const today = "2026-11-18";
  it("rattache chaque origine de véhicule à un type de contrat", () => {
    expect(CONTRACT_FOR_OWNERSHIP.proprietaire_partenaire).toBe("proprietaire");
    expect(CONTRACT_FOR_OWNERSHIP.location_fournisseur).toBe("fournisseur");
    expect(CONTRACT_FOR_OWNERSHIP.propre).toBe("acquisition");
  });

  it("signale le document signé manquant", () => {
    const a = contractAlerts({ status: "actif", endDate: null, noticeDays: null, fileId: null }, today);
    expect(a).toHaveLength(1);
    expect(a[0].text).toContain("document signé");
  });

  it("alerte avant la date limite de préavis", () => {
    const a = contractAlerts({ status: "actif", endDate: "2027-01-10", noticeDays: 30, fileId: "f" }, today);
    expect(a.map((x) => x.text).join(" ")).toContain("préavis de 30 jours");
  });

  it("signale un préavis dépassé et un contrat échu", () => {
    expect(contractAlerts({ status: "signe", endDate: "2026-12-01", noticeDays: 30, fileId: "f" }, today)[0].tone).toBe("danger");
    expect(contractAlerts({ status: "actif", endDate: "2026-11-01", noticeDays: null, fileId: "f" }, today)[0].text).toContain("échéance");
  });

  it("ne dit rien pour un contrat terminé ou lointain", () => {
    expect(contractAlerts({ status: "termine", endDate: "2026-01-01", noticeDays: 30, fileId: null }, today)).toEqual([]);
    expect(contractAlerts({ status: "actif", endDate: "2028-01-01", noticeDays: 30, fileId: "f" }, today)).toEqual([]);
  });
});

describe("Bilan de mission", () => {
  it("calcule recettes, dépenses, résultat et coût au km", () => {
    const r = missionResult(
      [
        { kind: "places", amount: 84000 },
        { kind: "bagages", amount: 4000 },
        { kind: "colis", amount: 7500 },
      ],
      [
        { category: "carburant", amountTtc: 30000, status: "validee" },
        { category: "commission_coxeur", amountTtc: 7000, status: "sans_justificatif" },
        { category: "peage", amountTtc: 2000, status: "a_valider" },
        { category: "autre", amountTtc: 9999, status: "rejetee" },
      ],
      270,
    );
    expect(r.revenue).toBe(95500);
    expect(r.cost).toBe(37000);
    expect(r.unproven).toBe(7000);
    expect(r.pending).toBe(2000);
    expect(r.net).toBe(58500);
    expect(r.margin).toBe(61.3);
    expect(r.costPerKm).toBe(137);
    expect(r.fuelPerKm).toBe(111);
  });

  it("ne divise pas par zéro sans recette ni kilométrage", () => {
    const r = missionResult([], [{ category: "carburant", amountTtc: 1000, status: "validee" }], null);
    expect(r.margin).toBeNull();
    expect(r.costPerKm).toBeNull();
    expect(r.net).toBe(-1000);
  });

  it("reconnaît le même trajet malgré accents et casse", () => {
    expect(routeKey("Dakar", "Saint-Louis")).toBe(routeKey(" dakar ", "saint louis"));
    expect(routeKey("Dakar", "Kédougou")).toBe(routeKey("DAKAR", "Kedougou"));
  });
});
