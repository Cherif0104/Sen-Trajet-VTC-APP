/** Nombre de jours calendaires, bornes incluses. */
export function countDays(start: string, end: string) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
}

/**
 * Net à payer = salaire de base + indemnités + primes − retenues − avances déjà versées.
 * Les retenues (cotisations sociales, impôt) sont saisies d'après les barèmes en vigueur :
 * aucun taux n'est appliqué automatiquement.
 */
export function netPay(l: { baseSalary: number; allowances: number; bonuses: number; deductions: number; advances: number }) {
  return l.baseSalary + l.allowances + l.bonuses - l.deductions - l.advances;
}

export function currentPeriod(d = new Date()) {
  return d.toISOString().slice(0, 7);
}

export function periodLabel(p: string) {
  const [y, m] = p.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
}
