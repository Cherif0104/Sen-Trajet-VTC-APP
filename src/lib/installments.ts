export type Installment = { dueDate: string; amount: number };

const addMonths = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
};

/** Découpe un montant en tranches égales (l'arrondi va sur la dernière), espacées d'un mois ou d'un nombre de jours. */
export function splitSchedule(total: number, count: number, firstDate: string, every: { months?: number; days?: number } = { months: 1 }): Installment[] {
  const n = Math.max(1, Math.min(36, Math.trunc(count)));
  const part = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => ({
    dueDate: every.days ? new Date(Date.parse(`${firstDate}T00:00:00Z`) + i * every.days * 86_400_000).toISOString().slice(0, 10) : addMonths(firstDate, i * (every.months ?? 1)),
    amount: i === n - 1 ? total - part * (n - 1) : part,
  }));
}

/** État de chaque tranche : les paiements reçus soldent les tranches dans l'ordre. */
export function scheduleStatus(schedule: Installment[], amountPaid: number, today: string) {
  let left = amountPaid;
  return [...schedule]
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .map((s) => {
      const covered = Math.min(left, s.amount);
      left -= covered;
      const status = covered >= s.amount ? "payee" : s.dueDate < today ? "en_retard" : covered > 0 ? "partielle" : "a_venir";
      return { ...s, covered, status: status as "payee" | "en_retard" | "partielle" | "a_venir" };
    });
}
