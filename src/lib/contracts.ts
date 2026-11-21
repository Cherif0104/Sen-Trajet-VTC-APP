import { fcfa } from "./format";
const DAY = 86400000;
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const fr = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" });

export type ContractAlert = { tone: "warning" | "danger"; text: string };

/** Échéances à surveiller : fin du contrat et date limite pour donner (ou recevoir) le préavis. */
export function contractAlerts(c: { status: string; endDate: string | null; noticeDays: number | null; fileId: string | null }, today: string): ContractAlert[] {
  const out: ContractAlert[] = [];
  const live = c.status === "signe" || c.status === "actif";
  if (live && !c.fileId) out.push({ tone: "warning", text: "Le document signé n'est pas joint : ajoutez le scan ou le PDF du contrat." });
  if (!live || !c.endDate) return out;
  if (c.endDate < today) out.push({ tone: "danger", text: `Le contrat est arrivé à échéance le ${fr(c.endDate)} : renouvelez-le ou passez-le en « Terminé ».` });
  else {
    if (c.noticeDays) {
      const deadline = shift(c.endDate, -c.noticeDays);
      if (deadline < today) out.push({ tone: "danger", text: `La date limite de préavis (${fr(deadline)}) est dépassée : le contrat se termine le ${fr(c.endDate)}.` });
      else if (deadline <= shift(today, 30)) out.push({ tone: "warning", text: `Décision à prendre avant le ${fr(deadline)} (préavis de ${c.noticeDays} jours) : renouveler ou résilier.` });
    }
    if (c.endDate <= shift(today, 60)) out.push({ tone: "warning", text: `Fin du contrat le ${fr(c.endDate)}.` });
  }
  return out;
}

/** Alertes tirées de la situation réelle de l'échéancier (voir payablesSituation). */
export function scheduleAlerts(st: { overdue: number; overdueCount: number; cancelledCount: number; unprovenCount: number }): ContractAlert[] {
  const out: ContractAlert[] = [];
  if (st.overdueCount) out.push({ tone: "danger", text: `${st.overdueCount} échéance${st.overdueCount > 1 ? "s" : ""} passée${st.overdueCount > 1 ? "s" : ""} sans paiement enregistré (${fcfa(st.overdue)}). Si elle a été payée, cliquez « Régler » et indiquez la date réelle.` });
  if (st.cancelledCount) out.push({ tone: "warning", text: `${st.cancelledCount} échéance${st.cancelledCount > 1 ? "s" : ""} annulée${st.cancelledCount > 1 ? "s" : ""} : elle${st.cancelledCount > 1 ? "s" : ""} n'apparai${st.cancelledCount > 1 ? "ssent" : "t"} ni en charge ni en caution. Si le montant a réellement été versé, rétablissez la ligne puis marquez-la réglée.` });
  if (st.unprovenCount) out.push({ tone: "warning", text: `${st.unprovenCount} paiement${st.unprovenCount > 1 ? "s" : ""} enregistré${st.unprovenCount > 1 ? "s" : ""} sans pièce : ajoutez le reçu depuis Finances pour régulariser.` });
  return out;
}

export { shift as shiftDate };
