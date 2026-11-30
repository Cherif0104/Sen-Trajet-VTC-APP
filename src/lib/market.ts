import { type ParsedRequest, type ServiceKind } from "./request-parser";

export const MARKET_UNITS = [
  { value: "place", label: "par place" },
  { value: "jour", label: "par jour" },
  { value: "trajet", label: "par trajet" },
] as const;
export type MarketUnit = (typeof MARKET_UNITS)[number]["value"];
export const marketUnitLabel = (v: string) => MARKET_UNITS.find((u) => u.value === v)?.label ?? v;

export type MarketRate = {
  id: string;
  label: string;
  unit: string;
  origin: string | null;
  destination: string | null;
  vehicleType: string | null;
  minPrice: number;
  maxPrice: number;
  proDiscountPct: number;
  source: string | null;
  observedAt: string | null;
};

const UNIT_FOR: Record<ServiceKind, MarketUnit> = { places: "place", location: "jour", transfert: "trajet" };

const fold = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const same = (a: string | null | undefined, b: string | null | undefined) => {
  const x = fold(a);
  const y = fold(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};

/** Références de la grille qui correspondent à la demande, les plus proches d'abord. */
export function matchRates(req: Pick<ParsedRequest, "origin" | "destination" | "vehicleHint" | "service" | "seats">, rates: MarketRate[]) {
  return rates
    .filter((r) => !req.service || r.unit === UNIT_FOR[req.service])
    .map((r) => {
      const route = (same(r.origin, req.origin) && same(r.destination, req.destination)) || (same(r.origin, req.destination) && same(r.destination, req.origin));
      const vehicle = !!r.vehicleType && !!req.vehicleHint && fold(r.vehicleType).split(" ").some((w) => w.length > 2 && fold(req.vehicleHint).includes(w));
      if (!route && !vehicle) return { rate: r, score: 0 };
      const seats = !!r.vehicleType && !!req.seats && new RegExp(`\\b${req.seats}\\b`).test(r.vehicleType);
      return { rate: r, score: (route ? 6 : 0) + (vehicle ? 3 : 0) + (seats ? 1 : 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.rate);
}

const round500 = (n: number) => Math.round(n / 500) * 500;

/** Prix conseillé : haut de fourchette pour un particulier, remise pro sans descendre sous le bas de fourchette. */
export function suggestPrice(rate: Pick<MarketRate, "minPrice" | "maxPrice" | "proDiscountPct">, professional: boolean, discountPct = rate.proDiscountPct) {
  if (!professional || discountPct <= 0) return { unitPrice: rate.maxPrice, discountPct: 0 };
  const unitPrice = Math.max(rate.minPrice, round500(rate.maxPrice * (1 - discountPct / 100)));
  return { unitPrice, discountPct: Math.round((1 - unitPrice / rate.maxPrice) * 1000) / 10 };
}

/** Quantité à facturer selon l'unité : passagers pour une place, jours pour une location. */
export function quantityFor(unit: string, req: Pick<ParsedRequest, "days" | "passengers" | "seats" | "roundTrip">) {
  if (unit === "place") return Math.max(1, req.passengers ?? 1);
  if (unit === "jour") return Math.max(1, req.days ?? 1);
  return req.roundTrip ? 2 : 1;
}
