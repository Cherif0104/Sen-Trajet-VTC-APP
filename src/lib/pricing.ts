export type PricingProfile = {
  vehicleCostPerDay: number;
  driverCostPerDay: number;
  fuelCostPerKm: number;
  maintenanceCostPerKm: number;
  includedKmPerDayDakar: number | null;
  includedKmPerDayOutside: number | null;
  extraKmPrice: number | null;
  minMarginPct: number;
  targetMarginPct: number;
};

export type SimulationInput = {
  days: number;
  km: number;
  zone: "dakar" | "hors_dakar";
  withDriver: boolean;
  /** Frais refacturés au coût (péages, hébergement du chauffeur, bac…). */
  extras: { label: string; amount: number }[];
  marginPct: number;
  /** Arrondi du prix journalier HT, en FCFA (0 = aucun). */
  roundTo: number;
};

/** Prix de vente pour une marge exprimée sur le prix de vente : coût / (1 − marge). */
export const priceForMargin = (cost: number, marginPct: number) => (marginPct >= 100 ? Infinity : cost / (1 - marginPct / 100));

const roundUp = (n: number, step: number) => (step > 0 ? Math.ceil(n / step) * step : Math.round(n));

/**
 * Simulation d'une location avec ou sans chauffeur à partir des coûts réels du véhicule.
 * Le forfait couvre les kilomètres inclus (par jour, selon la zone) ; au-delà, chaque km
 * est facturé au tarif du km supplémentaire, ou à défaut à son coût majoré de la marge.
 */
export function simulate(p: PricingProfile, input: SimulationInput) {
  const days = Math.max(1, Math.trunc(input.days));
  const km = Math.max(0, Math.round(input.km));
  const perDay = input.zone === "dakar" ? p.includedKmPerDayDakar : p.includedKmPerDayOutside;
  const includedKm = perDay ? perDay * days : km;
  const baseKm = Math.min(km, includedKm);
  const extraKm = Math.max(0, km - includedKm);
  const kmCost = p.fuelCostPerKm + p.maintenanceCostPerKm;
  const costs = {
    vehicle: p.vehicleCostPerDay * days,
    driver: input.withDriver ? p.driverCostPerDay * days : 0,
    fuel: Math.round(p.fuelCostPerKm * baseKm),
    maintenance: Math.round(p.maintenanceCostPerKm * baseKm),
  };
  const floor = costs.vehicle + costs.driver + costs.fuel + costs.maintenance;
  const dayPrice = roundUp(priceForMargin(floor, input.marginPct) / days, input.roundTo);
  const extraKmUnit = p.extraKmPrice ?? Math.ceil(priceForMargin(kmCost, input.marginPct));
  const extrasTotal = input.extras.reduce((s, e) => s + Math.max(0, Math.round(e.amount)), 0);
  const subtotal = dayPrice * days + extraKm * extraKmUnit + extrasTotal;
  const totalCost = floor + Math.round(kmCost * extraKm) + extrasTotal;
  return {
    days,
    km,
    includedKm,
    baseKm,
    extraKm,
    costs,
    floor,
    dayPrice,
    extraKmUnit,
    extrasTotal,
    subtotal,
    totalCost,
    margin: subtotal - totalCost,
    marginPct: subtotal ? Math.round(((subtotal - totalCost) / subtotal) * 1000) / 10 : 0,
    minPrice: Math.round(priceForMargin(floor, p.minMarginPct)),
    targetPrice: Math.round(priceForMargin(floor, p.targetMarginPct)),
  };
}

export type Simulation = ReturnType<typeof simulate>;
