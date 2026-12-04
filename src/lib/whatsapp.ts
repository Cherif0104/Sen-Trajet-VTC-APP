import { fcfa, fdate } from "@/lib/format";

/** Numéro au format international sans « + » (wa.me). Un numéro sénégalais à 9 chiffres reçoit l'indicatif 221. */
export function waNumber(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (!digits) return "";
  if (digits.length === 9 && /^[37]/.test(digits)) return `221${digits}`;
  return digits;
}

export function waLink(phone: string | null | undefined, text: string) {
  const n = waNumber(phone);
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

export type WaTemplate = { id: string; label: string; text: string };

const hello = (name?: string | null) => `Bonjour${name ? ` ${name.trim()}` : ""},`;
const wave = (link: string | null | undefined, amount: number) =>
  link
    ? [`Payez SENTRAJET avec Wave en cliquant sur ce lien : ${link}`, `Montant à régler : ${fcfa(amount)}.`, "Si le lien n'est pas cliquable, ajoutez ce numéro à vos contacts."]
    : [`Montant à régler : ${fcfa(amount)}.`];
const sign = "SENTRAJET PREMIUM";

type QuoteCtx = { name?: string | null; number: string; total: number; url: string; validUntil?: string | null; depositAmount: number; depositReceived: number; waveLink?: string | null };

export function quoteTemplates(q: QuoteCtx): WaTemplate[] {
  const out: WaTemplate[] = [
    {
      id: "devis",
      label: "Envoyer le devis",
      text: [
        hello(q.name),
        `Voici notre devis ${q.number} d'un montant de ${fcfa(q.total)} TTC${q.validUntil ? `, valable jusqu'au ${fdate(q.validUntil)}` : ""} :`,
        q.url,
        q.depositAmount ? `Un acompte de ${fcfa(q.depositAmount)} confirme la réservation.` : null,
        "Nous restons à votre disposition pour toute question.",
        sign,
      ]
        .filter(Boolean)
        .join("\n"),
    },
  ];
  const due = Math.max((q.depositAmount || 0) - q.depositReceived, 0);
  if (due > 0)
    out.push({
      id: "acompte",
      label: "Demander l'acompte",
      text: [hello(q.name), `Pour confirmer votre réservation (devis ${q.number}), merci de régler l'acompte de ${fcfa(due)}.`, ...wave(q.waveLink, due), `Devis : ${q.url}`, sign].join("\n"),
    });
  out.push({
    id: "relance",
    label: "Relancer",
    text: [hello(q.name), `Avez-vous pu consulter notre devis ${q.number} (${fcfa(q.total)} TTC) ? ${q.url}`, "Nous pouvons l'ajuster si besoin.", sign].join("\n"),
  });
  return out;
}

type InvoiceCtx = { name?: string | null; number: string; total: number; paid: number; url: string; dueAt?: string | null; overdue: boolean; waveLink?: string | null };

export function invoiceTemplates(i: InvoiceCtx): WaTemplate[] {
  const rest = Math.max(i.total - i.paid, 0);
  const out: WaTemplate[] = [
    {
      id: "facture",
      label: "Envoyer la facture",
      text: [
        hello(i.name),
        `Voici votre facture ${i.number} d'un montant de ${fcfa(i.total)} TTC${i.dueAt ? `, à régler avant le ${fdate(i.dueAt)}` : ""} :`,
        i.url,
        ...(rest > 0 ? wave(i.waveLink, rest) : ["Elle est entièrement réglée, merci."]),
        sign,
      ].join("\n"),
    },
  ];
  if (rest > 0) {
    out.push({
      id: "paiement",
      label: "Demander le paiement",
      text: [hello(i.name), `Merci de régler ${i.paid ? "le solde de " : ""}la facture ${i.number}.`, ...wave(i.waveLink, rest), `Facture : ${i.url}`, sign].join("\n"),
    });
    if (i.overdue)
      out.push({
        id: "relance",
        label: "Relancer (échéance dépassée)",
        text: [hello(i.name), `Sauf erreur de notre part, la facture ${i.number}${i.dueAt ? ` arrivée à échéance le ${fdate(i.dueAt)}` : ""} reste à régler.`, ...wave(i.waveLink, rest), `Facture : ${i.url}`, sign].join("\n"),
      });
  }
  return out;
}
