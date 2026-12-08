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

export type AccessInfo = { email: string; password: string | null; loginUrl: string };

/** Rappel des identifiants de l'espace client, joint à chaque devis et facture. */
export function accessLines(a: AccessInfo | null | undefined, what = "Retrouvez vos devis et factures dans votre espace client") {
  if (!a) return [];
  return [
    "",
    `${what} : ${a.loginUrl}`,
    `Identifiant : ${a.email}`,
    a.password ? `Mot de passe provisoire : ${a.password} (à remplacer à la première connexion)` : "Mot de passe : celui que vous avez choisi. Oublié ? Répondez à ce message.",
    "",
  ];
}

type QuoteCtx = { name?: string | null; number: string; total: number; url: string; validUntil?: string | null; depositAmount: number; depositReceived: number; waveLink?: string | null; access?: AccessInfo | null };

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
        ...accessLines(q.access, "Vous pouvez aussi le consulter et l'accepter depuis votre espace client"),
        sign,
      ]
        .filter((l) => l !== null)
        .join("\n"),
    },
  ];
  const due = Math.max((q.depositAmount || 0) - q.depositReceived, 0);
  if (due > 0)
    out.push({
      id: "acompte",
      label: "Demander l'acompte",
      text: [hello(q.name), `Pour confirmer votre réservation (devis ${q.number}), merci de régler l'acompte de ${fcfa(due)}.`, ...wave(q.waveLink, due), `Devis : ${q.url}`, ...accessLines(q.access), sign].join("\n"),
    });
  out.push({
    id: "relance",
    label: "Relancer",
    text: [hello(q.name), `Avez-vous pu consulter notre devis ${q.number} (${fcfa(q.total)} TTC) ? ${q.url}`, "Nous pouvons l'ajuster si besoin.", ...accessLines(q.access), sign].join("\n"),
  });
  return out;
}

type InvoiceCtx = { name?: string | null; number: string; total: number; paid: number; url: string; dueAt?: string | null; overdue: boolean; waveLink?: string | null; access?: AccessInfo | null };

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
        ...accessLines(i.access),
        sign,
      ].join("\n"),
    },
  ];
  if (rest > 0) {
    out.push({
      id: "paiement",
      label: "Demander le paiement",
      text: [hello(i.name), `Merci de régler ${i.paid ? "le solde de " : ""}la facture ${i.number}.`, ...wave(i.waveLink, rest), `Facture : ${i.url}`, ...accessLines(i.access), sign].join("\n"),
    });
    if (i.overdue)
      out.push({
        id: "relance",
        label: "Relancer (échéance dépassée)",
        text: [hello(i.name), `Sauf erreur de notre part, la facture ${i.number}${i.dueAt ? ` arrivée à échéance le ${fdate(i.dueAt)}` : ""} reste à régler.`, ...wave(i.waveLink, rest), `Facture : ${i.url}`, ...accessLines(i.access), sign].join("\n"),
      });
  }
  return out;
}

type PayoutCtx = { name?: string | null; label: string; amount: number; base?: number | null; vat: number; withholding: number; paidAt: string; method: string; reference?: string | null; notes?: string | null; spaceUrl?: string | null };

/** Confirmation au partenaire d'un paiement qu'il a reçu (avance, reversement, traite, caution…). */
export function payoutTemplates(p: PayoutCtx): WaTemplate[] {
  const detail =
    p.vat || p.withholding
      ? [`Détail : montant convenu ${fcfa(p.base ?? p.amount)}${p.vat ? ` + TVA ${fcfa(p.vat)}` : ""}${p.withholding ? ` - retenue ${fcfa(p.withholding)}` : ""}.`]
      : [];
  return [
    {
      id: "confirmation",
      label: "Confirmer le paiement",
      text: [
        hello(p.name),
        `Nous vous confirmons le paiement de ${fcfa(p.amount)} (${p.label.toLowerCase()}) effectué le ${fdate(p.paidAt)} par ${p.method}${p.reference ? `, référence ${p.reference}` : ""}.`,
        ...detail,
        p.notes ? `Objet : ${p.notes}` : null,
        p.spaceUrl ? `Le détail de vos paiements est disponible dans votre espace : ${p.spaceUrl}` : null,
        "Merci de nous confirmer la bonne réception.",
        sign,
      ]
        .filter((l) => l !== null)
        .join("\n"),
    },
  ];
}

/** Messages libres au partenaire, à compléter avant l'envoi. */
export function partnerTemplates(name?: string | null): WaTemplate[] {
  return [
    { id: "message", label: "Message libre", text: [hello(name), "", sign].join("\n") },
    { id: "rendez-vous", label: "Proposer un échange", text: [hello(name), "Pouvons-nous échanger cette semaine au sujet de notre partenariat ? Indiquez-nous le jour et l'heure qui vous conviennent.", sign].join("\n") },
    { id: "documents", label: "Demander des documents", text: [hello(name), "Pour compléter votre dossier, merci de nous transmettre : carte grise, assurance en cours de validité, visite technique et pièce d'identité du propriétaire.", sign].join("\n") },
  ];
}

export function officialDocumentTemplates(d: { name?: string | null; title: string; number: string; url: string }): WaTemplate[] {
  return [
    {
      id: "document",
      label: "Envoyer le document",
      text: [hello(d.name), `Veuillez trouver ci-dessous notre ${d.title.toLowerCase()} n° ${d.number}, à consulter ou télécharger en PDF :`, d.url, "Nous restons disponibles pour en échanger.", sign].join("\n"),
    },
    {
      id: "relance",
      label: "Relancer",
      text: [hello(d.name), `Avez-vous pu prendre connaissance de notre ${d.title.toLowerCase()} n° ${d.number} ? Nous serions ravis d'en discuter avec vous.`, d.url, sign].join("\n"),
    },
  ];
}
