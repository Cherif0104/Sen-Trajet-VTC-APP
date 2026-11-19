export type RevenueLine = { kind: string; amount: number };
export type ExpenseLine = { category: string; amountTtc: number; status: string };

/**
 * Bilan d'une mission à partir des opérations saisies. Les dépenses déclarées sans justificatif
 * sont comptées (l'argent est sorti) mais isolées pour pouvoir être régularisées ; les dépenses
 * rejetées sont exclues.
 */
export function missionResult(revenues: RevenueLine[], expenses: ExpenseLine[], km: number | null) {
  const byRevenue: Record<string, number> = {};
  for (const r of revenues) byRevenue[r.kind] = (byRevenue[r.kind] ?? 0) + r.amount;
  const counted = expenses.filter((e) => e.status !== "rejetee");
  const byExpense: Record<string, number> = {};
  for (const e of counted) byExpense[e.category] = (byExpense[e.category] ?? 0) + e.amountTtc;
  const revenue = revenues.reduce((s, r) => s + r.amount, 0);
  const cost = counted.reduce((s, e) => s + e.amountTtc, 0);
  const unproven = counted.filter((e) => e.status === "sans_justificatif").reduce((s, e) => s + e.amountTtc, 0);
  const fuel = byExpense.carburant ?? 0;
  const net = revenue - cost;
  return {
    byRevenue,
    byExpense,
    revenue,
    cost,
    unproven,
    fuel,
    net,
    margin: revenue > 0 ? Math.round((net / revenue) * 1000) / 10 : null,
    costPerKm: km && km > 0 ? Math.round(cost / km) : null,
    fuelPerKm: km && km > 0 ? Math.round(fuel / km) : null,
  };
}

export const routeKey = (pickup: string | null, destination: string | null) =>
  [pickup, destination].map((x) => (x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()).join(">");
