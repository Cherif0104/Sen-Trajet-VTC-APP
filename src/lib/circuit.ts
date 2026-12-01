/**
 * Chiffrage d'un circuit ou d'une mise à disposition hors Dakar à partir des coûts réels :
 * véhicule (de la flotte ou loué chez un partenaire), chauffeur, carburant, frais de route.
 * Trois façons de facturer : forfait tout compris, prix par personne, location sèche à la journée.
 */

export const CIRCUIT_FORMULAS = [
  { value: "forfait", label: "Forfait tout compris" },
  { value: "par_personne", label: "Prix par personne" },
  { value: "seche", label: "Location sèche à la journée" },
] as const;

export type VehicleOption = {
  key: string;
  label: string;
  seats: number;
  source: "flotte" | "partenaire";
  /** Loyer du partenaire ou coût journalier du véhicule de la flotte. */
  costPerDay: number;
  driverIncluded: boolean;
  driverPerDay: number;
  /** Consommation en litres aux 100 km ; à défaut, coût carburant au km déjà connu. */
  consumptionL100: number | null;
  fuelCostPerKm: number | null;
  maintenancePerKm: number;
  /** Tarifs de location sèche (sans carburant) du véhicule de la flotte, s'ils sont fixés. */
  dayPriceDakar: number | null;
  dayPriceOutside: number | null;
};

export type Extra = { label: string; amount: number; perPerson: boolean };

export type CircuitInput = {
  km: number;
  days: number;
  nights: number;
  fuelPricePerLiter: number;
  tolls: number;
  /** Hébergement et repas du chauffeur, par nuit hors de Dakar. */
  driverNight: number;
  extras: Extra[];
  marginPct: number;
  roundTo: number;
};

const roundUp = (n: number, step: number) => (step > 0 ? Math.ceil(n / step) * step : Math.ceil(n));

export function fuelPerKm(v: Pick<VehicleOption, "consumptionL100" | "fuelCostPerKm">, fuelPricePerLiter: number) {
  if (v.consumptionL100 && fuelPricePerLiter > 0) return (v.consumptionL100 * fuelPricePerLiter) / 100;
  return v.fuelCostPerKm ?? 0;
}

/** Coût complet du circuit pour un effectif donné (les frais par personne en dépendent). */
export function circuitCost(v: VehicleOption, input: CircuitInput, people: number) {
  const days = Math.max(1, Math.trunc(input.days));
  const km = Math.max(0, Math.round(input.km));
  const perKm = fuelPerKm(v, input.fuelPricePerLiter);
  const lines = {
    vehicle: v.costPerDay * days,
    driver: v.driverIncluded ? 0 : v.driverPerDay * days,
    fuel: Math.round(perKm * km),
    maintenance: Math.round(v.maintenancePerKm * km),
    lodging: Math.max(0, input.driverNight) * Math.max(0, Math.trunc(input.nights)),
    tolls: Math.max(0, input.tolls),
    extras: input.extras.reduce((s, e) => s + Math.max(0, e.amount) * (e.perPerson ? Math.max(0, people) : 1), 0),
  };
  return { ...lines, perKm, total: Object.values(lines).reduce((s, x) => s + x, 0) };
}

/** Prix tout compris HT : coût / (1 − marge), arrondi au palier supérieur. */
export function allInclusive(v: VehicleOption, input: CircuitInput, people: number) {
  const cost = circuitCost(v, input, people);
  const price = input.marginPct >= 100 ? Infinity : roundUp(cost.total / (1 - input.marginPct / 100), input.roundTo);
  return { cost, price, margin: price - cost.total, marginPct: price ? Math.round(((price - cost.total) / price) * 1000) / 10 : 0 };
}

/** Prix par personne : le forfait partagé entre les voyageurs, arrondi au palier supérieur. */
export function perPerson(v: VehicleOption, input: CircuitInput, people: number) {
  const n = Math.max(1, Math.trunc(people));
  const base = allInclusive(v, input, n);
  const unit = roundUp(base.price / n, input.roundTo);
  const total = unit * n;
  return { unit, total, cost: base.cost.total, margin: total - base.cost.total, fits: n <= v.seats };
}

/** Location sèche : prix journalier Dakar ou hors Dakar, carburant et frais de route à la charge du client. */
export function dryRental(v: Pick<VehicleOption, "dayPriceDakar" | "dayPriceOutside">, days: number, zone: "dakar" | "hors_dakar") {
  const unit = zone === "dakar" ? v.dayPriceDakar : v.dayPriceOutside;
  if (!unit) return null;
  const d = Math.max(1, Math.trunc(days));
  return { unit, days: d, total: unit * d };
}

/** Matrice effectif × véhicule : prix par personne, ou véhicule trop petit. */
export function matrix(options: VehicleOption[], input: CircuitInput, from: number, to: number) {
  const lo = Math.max(1, Math.min(from, to));
  const hi = Math.min(lo + 40, Math.max(from, to));
  const rows = [];
  for (let n = lo; n <= hi; n++) rows.push({ people: n, cells: options.map((o) => (n <= o.seats ? perPerson(o, input, n) : null)) });
  return rows;
}

export const isDakar = (place: string) => /\b(dakar|pikine|gu[ée]diawaye|rufisque|keur massar|parcelles|almadies|yoff|ouakam|plateau|m[ée]dina)\b/i.test(place);

/** Zone de la mise à disposition : Dakar seulement si toutes les étapes sont dans la région de Dakar. */
export const zoneOf = (stops: string[]) => (stops.filter(Boolean).length && stops.filter(Boolean).every(isDakar) ? "dakar" : "hors_dakar");
