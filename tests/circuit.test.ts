import { describe, expect, it } from "vitest";
import { allInclusive, circuitCost, dryRental, fuelPerKm, matrix, perPerson, zoneOf, type CircuitInput, type VehicleOption } from "@/lib/circuit";

const partner: VehicleOption = {
  key: "p",
  label: "Coaster 24 places (partenaire)",
  seats: 24,
  source: "partenaire",
  costPerDay: 100_000,
  driverIncluded: true,
  driverPerDay: 0,
  consumptionL100: 15,
  fuelCostPerKm: null,
  maintenancePerKm: 0,
  dayPriceDakar: null,
  dayPriceOutside: null,
};

const own: VehicleOption = { ...partner, key: "o", label: "Hiace 15", seats: 15, source: "flotte", costPerDay: 40_000, driverIncluded: false, driverPerDay: 10_000, consumptionL100: null, fuelCostPerKm: 100, maintenancePerKm: 10, dayPriceDakar: 60_000, dayPriceOutside: 75_000 };

const input: CircuitInput = { km: 1000, days: 4, nights: 3, fuelPricePerLiter: 800, tolls: 10_000, driverNight: 15_000, extras: [{ label: "Entrée cascades", amount: 2_000, perPerson: true }], marginPct: 20, roundTo: 500 };

describe("chiffrage de circuit", () => {
  it("calcule le carburant d'après la consommation et le prix du litre", () => {
    expect(fuelPerKm(partner, 800)).toBe(120);
    expect(fuelPerKm(own, 800)).toBe(100);
  });

  it("additionne véhicule, chauffeur, carburant, nuits, péages et frais par personne", () => {
    const c = circuitCost(partner, input, 17);
    expect(c).toMatchObject({ vehicle: 400_000, driver: 0, fuel: 120_000, lodging: 45_000, tolls: 10_000, extras: 34_000 });
    expect(c.total).toBe(609_000);
    expect(circuitCost(own, input, 10)).toMatchObject({ vehicle: 160_000, driver: 40_000, fuel: 100_000, maintenance: 10_000, extras: 20_000 });
  });

  it("applique la marge sur le prix de vente et arrondit", () => {
    const r = allInclusive(partner, input, 17);
    expect(r.price).toBe(761_500);
    expect(r.margin).toBe(152_500);
  });

  it("partage le forfait par personne sans perdre d'argent sur l'arrondi", () => {
    const p = perPerson(partner, input, 17);
    expect(p.unit).toBe(45_000);
    expect(p.total).toBeGreaterThanOrEqual(761_500);
    expect(p.fits).toBe(true);
  });

  it("construit la matrice et signale le véhicule trop petit", () => {
    const rows = matrix([own, partner], input, 14, 20);
    expect(rows).toHaveLength(7);
    expect(rows[0].cells[0]).not.toBeNull();
    expect(rows.find((r) => r.people === 16)!.cells[0]).toBeNull();
    expect(rows.find((r) => r.people === 20)!.cells[1]!.unit).toBeLessThan(rows[0].cells[1]!.unit);
  });

  it("propose la location sèche seulement si le tarif est fixé", () => {
    expect(dryRental(own, 4, "hors_dakar")).toEqual({ unit: 75_000, days: 4, total: 300_000 });
    expect(dryRental(own, 2, "dakar")!.total).toBe(120_000);
    expect(dryRental(partner, 4, "dakar")).toBeNull();
  });

  it("détermine la zone d'après les étapes", () => {
    expect(zoneOf(["Dakar", "Rufisque", "Dakar"])).toBe("dakar");
    expect(zoneOf(["Dakar", "Kédougou", "Dakar"])).toBe("hors_dakar");
  });
});
