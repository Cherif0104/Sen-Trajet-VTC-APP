export type ScheduleItem = { kind: "loyer" | "caution"; label: string; dueDate: string; amount: number };

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/**
 * Échéancier d'un contrat de location : un loyer par mois civil couvert par le contrat,
 * payable le `paymentDay` (le premier loyer tombe au plus tôt à la date de début),
 * et une caution répartie sur les premières échéances.
 */
export function buildSchedule(input: {
  startDate: string;
  endDate: string;
  paymentDay: number;
  monthlyAmount: number;
  deposit?: number | null;
  depositInstallments?: number | null;
}): ScheduleItem[] {
  const { startDate, endDate, paymentDay, monthlyAmount } = input;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) return [];
  const day = Math.min(28, Math.max(1, Math.trunc(paymentDay)));
  let y = Number(startDate.slice(0, 4));
  let m = Number(startDate.slice(5, 7)) - 1;
  const dues: { date: string; label: string }[] = [];
  for (let guard = 0; guard < 240; guard++) {
    const first = iso(y, m, 1);
    if (first > endDate) break;
    let due = iso(y, m, day);
    if (due < startDate) due = startDate;
    if (due <= endDate) dues.push({ date: due, label: `${MONTHS[m]} ${y}` });
    m += 1;
    if (m === 12) {
      m = 0;
      y += 1;
    }
  }
  const items: ScheduleItem[] = dues.map((d) => ({ kind: "loyer", label: `Loyer ${d.label}`, dueDate: d.date, amount: monthlyAmount }));
  const deposit = input.deposit ?? 0;
  const n = Math.max(1, Math.min(dues.length || 1, Math.trunc(input.depositInstallments ?? 1)));
  if (deposit > 0 && dues.length > 0) {
    const part = Math.floor(deposit / n);
    for (let i = 0; i < n; i++) {
      const amount = i === n - 1 ? deposit - part * (n - 1) : part;
      items.push({ kind: "caution", label: n > 1 ? `Caution — versement ${i + 1}/${n}` : "Caution", dueDate: dues[i].date, amount });
    }
  }
  return items.sort((a, b) => (a.dueDate === b.dueDate ? (a.kind === "loyer" ? -1 : 1) : a.dueDate < b.dueDate ? -1 : 1));
}

/** Jours de retard au sens du contrat : la pénalité court à partir du lendemain de l'échéance. */
export function daysLate(dueDate: string, today: string): number {
  if (today <= dueDate) return 0;
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000);
}

type PayableRow = { kind: string; label: string; amount: number; dueDate: string; status: string; notes?: string | null };

/**
 * Situation réelle d'un échéancier, calculée uniquement à partir des échéances enregistrées
 * et de leur statut. Partagée par la fiche contrat, la fiche fournisseur, le tableau de bord
 * et la comptabilité pour que les montants concordent partout.
 */
export function payablesSituation(rows: PayableRow[], today: string, horizonDays = 30) {
  const horizon = new Date(Date.parse(`${today}T00:00:00Z`) + horizonDays * 86_400_000).toISOString().slice(0, 10);
  const sumOf = (list: PayableRow[]) => list.reduce((s, r) => s + r.amount, 0);
  const live = rows.filter((r) => r.status !== "annule");
  const paid = rows.filter((r) => r.status === "paye");
  const open = rows.filter((r) => r.status === "a_payer");
  const overdue = open.filter((r) => r.dueDate < today);
  const soon = open.filter((r) => r.dueDate >= today && r.dueDate <= horizon);
  const cancelled = rows.filter((r) => r.status === "annule");
  const unproven = paid.filter((r) => r.notes?.startsWith("Sans pièce"));
  const next = open.filter((r) => r.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] ?? null;
  return {
    planned: sumOf(live),
    paid: sumOf(paid),
    paidCount: paid.length,
    unproven: sumOf(unproven),
    unprovenCount: unproven.length,
    remaining: sumOf(open),
    overdue: sumOf(overdue),
    overdueCount: overdue.length,
    soon: sumOf(soon),
    soonCount: soon.length,
    cancelled: sumOf(cancelled),
    cancelledCount: cancelled.length,
    depositPaid: sumOf(paid.filter((r) => r.kind === "caution")),
    next,
  };
}
