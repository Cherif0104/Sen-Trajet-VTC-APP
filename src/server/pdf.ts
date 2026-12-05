import "server-only";
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { LineItem } from "./db/schema";
import type { SiteSettings } from "@/lib/site-content";
import { numberToFrenchWords } from "@/lib/number-words";

const GOLD = rgb(0.788, 0.604, 0.196);
const INK = rgb(0.031, 0.031, 0.031);
const GREY = rgb(0.38, 0.38, 0.38);
const LIGHT = rgb(0.96, 0.96, 0.96);

/** Les polices standard PDF ne couvrent que WinAnsi : on normalise les caractères hors jeu. */
function t(s: string | null | undefined): string {
  return (s ?? "")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[’‘]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/→/g, "->")
    .replace(/[^\x20-\x7E\u00A0-\u00FF€]/g, "");
}

const money = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n).replace(/[\u202f\u00a0]/g, " ")} FCFA`;

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of (text ?? "").split(/\r?\n/).map((x) => t(x))) {
    let line = "";
    for (const word of para.split(" ")) {
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) > width && line) {
        out.push(line);
        line = word;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

export type PdfDocInput = {
  kind: "DEVIS" | "FACTURE";
  number: string;
  date: string;
  secondaryDate?: { label: string; value: string };
  reference?: string | null;
  client: { name: string; company?: string | null; email?: string | null; phone?: string | null; address?: string | null };
  items: LineItem[];
  subtotal: number;
  /** Remise déduite du total brut HT ; `subtotal` est déjà net de remise. */
  discount?: { amount: number; pct: number | null; label: string | null } | null;
  taxRate: number;
  taxAmount: number;
  total: number;
  amountPaid?: number;
  /** Acompte demandé (devis), TTC. */
  deposit?: { amount: number; pct: number | null } | null;
  notes?: string | null;
  /** Échéancier de paiement accordé, déjà mis en forme (une tranche par ligne). */
  scheduleText?: string | null;
  settings: SiteSettings;
  /** Document émis (devis envoyé, facture émise) ; un brouillon porte la mention BROUILLON. */
  isFinal?: boolean;
  logo?: Uint8Array | null;
  stamp?: Uint8Array | null;
};

const A4: [number, number] = [595.28, 841.89];
const WHITE = rgb(1, 1, 1);
const LINE = rgb(0.86, 0.86, 0.86);
const ZEBRA = rgb(0.975, 0.972, 0.965);

export function legalLine(c: SiteSettings["company"]): string {
  return [
    `SENTRAJET PREMIUM est une marque de ${c.legalName}`,
    c.legalForm,
    c.rccm && `RCCM ${c.rccm}`,
    c.ninea && `NINEA ${c.ninea}`,
    [c.address, c.city].filter(Boolean).length ? `Siège : ${[c.address, c.city].filter(Boolean).join(", ")}, Sénégal` : "",
    [c.phone, c.otherPhones].filter(Boolean).join(" · "),
    c.email,
    c.website,
  ]
    .filter(Boolean)
    .join(" — ");
}

export async function renderCommercialPdf(input: PdfDocInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${input.kind} ${input.number}`);
  pdf.setAuthor(`SENTRAJET PREMIUM — ${input.settings.company.legalName}`);
  pdf.setCreator("SENTRAJET PREMIUM");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const logo = input.logo ? await pdf.embedPng(input.logo).catch(() => null) : null;
  const applyStamp = input.settings.documents.applyStamp;
  const stamp = applyStamp && input.stamp ? await pdf.embedPng(input.stamp).catch(() => null) : null;
  const c = input.settings.company;
  const docs = input.settings.documents;
  const isQuote = input.kind === "DEVIS";

  const [width, height] = A4;
  const M = 42;
  const BOTTOM = 92;
  let page: PDFPage = pdf.addPage(A4);
  let y = 0;

  const right = (p: PDFPage, text: string, x: number, yy: number, size: number, f: PDFFont, color = INK) => {
    const s = t(text);
    p.drawText(s, { x: x - f.widthOfTextAtSize(s, size), y: yy, size, font: f, color });
  };

  /* En-tête */
  const headTop = height - 36;
  if (logo) {
    const h = 86;
    const w = (logo.width / logo.height) * h;
    page.drawImage(logo, { x: M, y: headTop - h, width: w, height: h });
  } else {
    page.drawText("SENTRAJET", { x: M, y: headTop - 30, size: 24, font: bold, color: INK });
    page.drawText("PREMIUM", { x: M, y: headTop - 46, size: 9, font: bold, color: GOLD });
  }
  right(page, input.kind, width - M, headTop - 26, 28, bold, INK);
  right(page, `N° ${input.number}`, width - M, headTop - 46, 12, bold, GOLD);
  const meta = [`Date : ${input.date}`, input.secondaryDate ? `${input.secondaryDate.label} : ${input.secondaryDate.value}` : "", input.reference ? `Réf. demande : ${input.reference}` : ""].filter(Boolean);
  meta.forEach((m, i) => right(page, m, width - M, headTop - 64 - i * 12, 9, font, GREY));
  y = headTop - 104;
  page.drawRectangle({ x: M, y, width: width - 2 * M, height: 1.6, color: GOLD });

  /* Émetteur / client */
  y -= 18;
  const colW = (width - 2 * M - 16) / 2;
  const issuer = [
    { s: "SENTRAJET PREMIUM", f: bold, size: 10.5 },
    { s: [c.legalName, c.legalForm].filter(Boolean).join(" — "), f: font, size: 8.5 },
    { s: [c.address, c.city, "Sénégal"].filter(Boolean).join(", "), f: font, size: 8.5 },
    { s: [c.phone, c.otherPhones].filter(Boolean).join(" · "), f: font, size: 8.5 },
    { s: [c.email, c.website].filter(Boolean).join(" · "), f: font, size: 8.5 },
    { s: [c.rccm && `RCCM ${c.rccm}`, c.ninea && `NINEA ${c.ninea}`].filter(Boolean).join(" · "), f: font, size: 8.5 },
  ].filter((l) => l.s);
  const client = [
    { s: input.client.company ?? "", f: bold, size: 10.5 },
    { s: input.client.name, f: input.client.company ? font : bold, size: input.client.company ? 8.5 : 10.5 },
    { s: input.client.address ?? "", f: font, size: 8.5 },
    { s: input.client.phone ?? "", f: font, size: 8.5 },
    { s: input.client.email ?? "", f: font, size: 8.5 },
  ].filter((l) => l.s);
  const boxH = Math.max(issuer.length, client.length) * 12.5 + 30;
  const box = (x: number, title: string, lines: { s: string; f: PDFFont; size: number }[], dark: boolean) => {
    page.drawRectangle({ x, y: y - boxH, width: colW, height: boxH, color: dark ? INK : LIGHT });
    page.drawText(t(title), { x: x + 12, y: y - 16, size: 7.5, font: bold, color: GOLD });
    lines.forEach((l, i) => {
      const s = wrap(l.s, l.f, l.size, colW - 24)[0] ?? "";
      page.drawText(s, { x: x + 12, y: y - 31 - i * 12.5, size: l.size, font: l.f, color: dark ? (i === 0 ? WHITE : rgb(0.82, 0.82, 0.82)) : INK });
    });
  };
  box(M, "ÉMETTEUR", issuer, true);
  box(M + colW + 16, isQuote ? "DEVIS ÉTABLI POUR" : "FACTURÉ À", client, false);
  y -= boxH + 26;

  /* Tableau des prestations */
  const cols = { label: M + 10, qty: width - M - 205, unit: width - M - 95, total: width - M - 10 };
  const newPage = () => {
    page = pdf.addPage(A4);
    y = height - 56;
  };
  const header = () => {
    page.drawRectangle({ x: M, y: y - 7, width: width - 2 * M, height: 22, color: INK });
    page.drawText(t("Désignation"), { x: cols.label, y, size: 8.5, font: bold, color: GOLD });
    right(page, "Qté", cols.qty + 18, y, 8.5, bold, GOLD);
    right(page, "Prix unitaire HT", cols.unit, y, 8.5, bold, GOLD);
    right(page, "Montant HT", cols.total, y, 8.5, bold, GOLD);
    y -= 25;
  };
  header();
  input.items.forEach((item, idx) => {
    const lines = wrap(item.label, font, 9, cols.qty - cols.label - 30);
    const rowH = Math.max(20, lines.length * 12 + 8);
    if (y - rowH < BOTTOM + 20) {
      newPage();
      header();
    }
    if (idx % 2 === 1) page.drawRectangle({ x: M, y: y - rowH + 13, width: width - 2 * M, height: rowH, color: ZEBRA });
    lines.forEach((l, i) => page.drawText(l, { x: cols.label, y: y - i * 12, size: 9, font, color: INK }));
    right(page, String(item.quantity), cols.qty + 18, y, 9, font);
    right(page, money(item.unitPrice), cols.unit, y, 9, font);
    right(page, money(Math.round(item.quantity * item.unitPrice)), cols.total, y, 9, bold);
    y -= rowH;
  });
  page.drawLine({ start: { x: M, y: y + 12 }, end: { x: width - M, y: y + 12 }, thickness: 0.6, color: LINE });

  /* Totaux */
  const d = input.discount;
  const totals: [string, string][] = [
    ...(d?.amount
      ? ([
          ["Total brut HT", money(input.subtotal + d.amount)],
          [`${d.label || "Remise"}${d.pct ? ` (${String(d.pct).replace(".", ",")} %)` : ""}`, `- ${money(d.amount)}`],
        ] as [string, string][])
      : []),
    [d?.amount ? "Total HT après remise" : "Total HT", money(input.subtotal)],
    [`TVA (${input.taxRate} %)`, money(input.taxAmount)],
  ];
  const paid = input.amountPaid ?? 0;
  const dep = input.deposit?.amount ? input.deposit : null;
  const extra: [string, string][] = [];
  if (dep) extra.push([`Acompte à la commande${dep.pct ? ` (${String(dep.pct).replace(".", ",")} %)` : ""}`, money(dep.amount)]);
  if (paid > 0) extra.push([isQuote ? "Acompte reçu" : "Déjà réglé", money(paid)], ["Reste à payer", money(Math.max(input.total - paid, 0))]);
  else if (dep) extra.push(["Reste à payer", money(Math.max(input.total - dep.amount, 0))]);
  const totalsH = totals.length * 16 + 30 + extra.length * 16;
  if (y - totalsH - 40 < BOTTOM) newPage();
  y -= 8;
  const tx = width - M - 230;
  for (const [label, value] of totals) {
    page.drawText(t(label), { x: tx + 10, y, size: 9, font, color: GREY });
    right(page, value, width - M - 10, y, 9, font);
    y -= 16;
  }
  y -= 8;
  page.drawRectangle({ x: tx, y: y - 9, width: 230, height: 26, color: INK });
  page.drawText("TOTAL TTC", { x: tx + 10, y, size: 10.5, font: bold, color: GOLD });
  right(page, money(input.total), width - M - 10, y, 11, bold, WHITE);
  y -= 30;
  for (const [label, value] of extra) {
    page.drawText(t(label), { x: tx + 10, y, size: 9, font: label === "Reste à payer" ? bold : font, color: INK });
    right(page, value, width - M - 10, y, 9, label === "Reste à payer" ? bold : font);
    y -= 16;
  }

  /* Montant en lettres */
  const words = `${isQuote ? "Arrêté le présent devis" : "Arrêtée la présente facture"} à la somme de ${numberToFrenchWords(input.total)} (${money(input.total)}) toutes taxes comprises.`;
  y -= 6;
  for (const l of wrap(words, italic, 9, width - 2 * M)) {
    if (y < BOTTOM) newPage();
    page.drawText(l, { x: M, y, size: 9, font: italic, color: INK });
    y -= 12;
  }

  /* Remarques (colonne gauche) et signature (colonne droite) */
  const stampW = 128;
  const stampH = stamp ? (stamp.height / stamp.width) * stampW : 0;
  const sigH = stamp ? stampH + 30 : 92;
  const sigW = 196;
  const leftW = width - 2 * M - sigW - 18;
  y -= 14;
  if (y - sigH < BOTTOM) newPage();
  const sx = width - M - sigW;
  page.drawText("Pour SENTRAJET PREMIUM", { x: sx, y: y - 4, size: 8.5, font: bold, color: GREY });
  page.drawText(t([c.representativeTitle, c.representative].filter(Boolean).join(" — ")), { x: sx, y: y - 16, size: 7.8, font, color: INK });
  if (stamp) page.drawImage(stamp, { x: sx + (sigW - stampW) / 2, y: y - 24 - stampH, width: stampW, height: stampH });
  else page.drawRectangle({ x: sx, y: y - sigH, width: sigW, height: sigH - 24, borderColor: LINE, borderWidth: 0.8 });
  const sigBottom = y - sigH;
  const sigPage = page;

  const block = (title: string, text: string, opts: { accent?: boolean; signature?: string } = {}) => {
    const f = opts.accent ? italic : font;
    const lines = wrap(text, f, 8.6, leftW - 26);
    const h = lines.length * 11 + 28 + (opts.signature ? 14 : 0);
    if (y - h < BOTTOM) newPage();
    page.drawRectangle({ x: M, y: y - h, width: leftW, height: h, color: opts.accent ? rgb(0.985, 0.97, 0.93) : LIGHT });
    page.drawRectangle({ x: M, y: y - h, width: 3, height: h, color: GOLD });
    page.drawText(t(title), { x: M + 13, y: y - 14, size: 7.8, font: bold, color: GOLD });
    lines.forEach((l, i) => page.drawText(l, { x: M + 13, y: y - 27 - i * 11, size: 8.6, font: f, color: INK }));
    if (opts.signature) right(page, opts.signature, M + leftW - 12, y - h + 8, 8, bold, INK);
    y -= h + 10;
  };
  const conditions = [input.notes, input.settings.finance.paymentTerms ? `Conditions de paiement : ${input.settings.finance.paymentTerms}` : ""].filter(Boolean).join("\n");
  if (conditions) block(isQuote ? "CONDITIONS ET REMARQUES" : "REMARQUES ET CONDITIONS", conditions);
  if (input.scheduleText) block("ÉCHÉANCIER DE PAIEMENT", input.scheduleText);
  if (docs.bankDetails) block("COORDONNÉES DE PAIEMENT", docs.bankDetails);
  if (docs.directorMessage)
    block("LE MOT DU DIRECTEUR", docs.directorMessage, {
      accent: true,
      signature: [c.representative, c.representativeTitle].filter(Boolean).join(", ") || undefined,
    });
  if (isQuote) {
    const h = 74;
    if (y - h < BOTTOM) newPage();
    page.drawText(t("Bon pour accord du client"), { x: M, y: y - 4, size: 8.5, font: bold, color: GREY });
    page.drawText(t("Date, signature et cachet précédés de « Lu et approuvé »"), { x: M, y: y - 15, size: 7.2, font, color: GREY });
    page.drawRectangle({ x: M, y: y - h, width: leftW, height: h - 22, borderColor: LINE, borderWidth: 0.8 });
    y -= h + 10;
  }
  if (page === sigPage) y = Math.min(y, sigBottom);

  /* Filigrane brouillon, pied de page et pagination */
  const pages = pdf.getPages();
  const legal = wrap(legalLine(c) + (docs.footerNote ? ` — ${docs.footerNote}` : ""), font, 6.8, width - 2 * M);
  pages.forEach((p, i) => {
    if (!input.isFinal) {
      const wm = "BROUILLON";
      p.drawText(wm, { x: 120, y: 300, size: 84, font: bold, color: rgb(0.9, 0.9, 0.9), rotate: degrees(35), opacity: 0.6 });
    }
    p.drawRectangle({ x: M, y: 58, width: width - 2 * M, height: 1, color: GOLD });
    legal.slice(0, 3).forEach((l, j) => p.drawText(l, { x: (width - font.widthOfTextAtSize(l, 6.8)) / 2, y: 46 - j * 9, size: 6.8, font, color: GREY }));
    right(p, `Page ${i + 1} / ${pages.length}`, width - M, 18, 7, font, GREY);
    p.drawText(t(`${input.kind} ${input.number}`), { x: M, y: 18, size: 7, font, color: GREY });
  });
  return pdf.save();
}

export async function renderSummaryPdf(input: {
  settings: SiteSettings;
  from: string;
  to: string;
  sections: { title: string; rows: [string, string][] }[];
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  page.drawRectangle({ x: 0, y: height - 90, width, height: 90, color: INK });
  page.drawText("SENTRAJET PREMIUM", { x: 40, y: height - 45, size: 18, font: bold, color: GOLD });
  page.drawText(t(input.settings.company.legalName), { x: 40, y: height - 64, size: 9, font, color: rgb(1, 1, 1) });
  page.drawText("SYNTHESE FINANCIERE", { x: width - 40 - bold.widthOfTextAtSize("SYNTHESE FINANCIERE", 13), y: height - 45, size: 13, font: bold, color: rgb(1, 1, 1) });
  const per = t(`Periode du ${input.from.split("-").reverse().join("/")} au ${input.to.split("-").reverse().join("/")}`);
  page.drawText(per, { x: width - 40 - font.widthOfTextAtSize(per, 9), y: height - 64, size: 9, font, color: rgb(1, 1, 1) });
  let y = height - 130;
  for (const s of input.sections) {
    page.drawText(t(s.title), { x: 40, y, size: 12, font: bold, color: INK });
    y -= 8;
    page.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 1, color: GOLD });
    y -= 18;
    for (const [k, v] of s.rows) {
      page.drawText(t(k), { x: 48, y, size: 10, font, color: GREY });
      page.drawText(t(v), { x: width - 48 - font.widthOfTextAtSize(t(v), 10), y, size: 10, font: bold, color: INK });
      y -= 18;
    }
    y -= 14;
  }
  page.drawRectangle({ x: 40, y: y - 30, width: width - 80, height: 34, color: LIGHT });
  page.drawText(t("Document de gestion interne genere par la plateforme. Les montants de TVA sont indicatifs et doivent etre valides par un comptable."), {
    x: 48,
    y: y - 18,
    size: 7.5,
    font,
    color: GREY,
  });
  return pdf.save();
}

export const formatMoney = money;

export type ReceiptInput = {
  number: string;
  issuedOn: string;
  client: { name: string; company?: string | null; phone?: string | null; email?: string | null };
  amount: number;
  paidOn: string;
  method: string;
  reference?: string | null;
  purpose: string;
  docLabel: string;
  docTotal: number;
  paidToDate: number;
  settled: boolean;
  settings: SiteSettings;
  logo?: Uint8Array | null;
  stamp?: Uint8Array | null;
};

/** Reçu d'un encaissement : montant en chiffres et en lettres, objet, cumul réglé et reste à payer. */
export async function renderReceiptPdf(input: ReceiptInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Reçu ${input.number}`);
  pdf.setAuthor(`SENTRAJET PREMIUM — ${input.settings.company.legalName}`);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const logo = input.logo ? await pdf.embedPng(input.logo).catch(() => null) : null;
  const stamp = input.settings.documents.applyStamp && input.stamp ? await pdf.embedPng(input.stamp).catch(() => null) : null;
  const c = input.settings.company;
  const [width, height] = A4;
  const M = 42;
  const page = pdf.addPage(A4);
  const right = (text: string, x: number, yy: number, size: number, f: PDFFont, color = INK) => {
    const s = t(text);
    page.drawText(s, { x: x - f.widthOfTextAtSize(s, size), y: yy, size, font: f, color });
  };
  const top = height - 36;
  if (logo) {
    const h = 70;
    page.drawImage(logo, { x: M, y: top - h, width: (logo.width / logo.height) * h, height: h });
  } else {
    page.drawText("SENTRAJET", { x: M, y: top - 30, size: 24, font: bold, color: INK });
    page.drawText("PREMIUM", { x: M, y: top - 46, size: 9, font: bold, color: GOLD });
  }
  right("REÇU", width - M, top - 26, 28, bold);
  right(`N° ${input.number}`, width - M, top - 46, 12, bold, GOLD);
  right(`Édité le ${input.issuedOn}`, width - M, top - 62, 9, font, GREY);
  let y = top - 88;
  page.drawRectangle({ x: M, y, width: width - 2 * M, height: 1.6, color: GOLD });
  y -= 30;

  const who = [input.client.company, input.client.name].filter(Boolean).join(" — ");
  const sentence = `SENTRAJET PREMIUM (${c.legalName}) reconnaît avoir reçu de ${who} la somme de ${numberToFrenchWords(input.amount)} francs CFA (${money(input.amount)}), le ${input.paidOn}, par ${input.method}${input.reference ? ` (réf. ${input.reference})` : ""}.`;
  for (const l of wrap(sentence, font, 11, width - 2 * M)) {
    page.drawText(l, { x: M, y, size: 11, font, color: INK });
    y -= 16;
  }
  y -= 10;
  page.drawText(t("Objet du versement"), { x: M, y, size: 8, font: bold, color: GOLD });
  y -= 15;
  for (const l of wrap(input.purpose, bold, 11, width - 2 * M)) {
    page.drawText(l, { x: M, y, size: 11, font: bold, color: INK });
    y -= 15;
  }
  y -= 18;

  const rows: [string, string][] = [
    [`Montant TTC ${input.docLabel}`, money(input.docTotal)],
    ["Montant de ce versement", money(input.amount)],
    ["Total réglé à ce jour", money(input.paidToDate)],
    ["Reste à payer", money(Math.max(input.docTotal - input.paidToDate, 0))],
  ];
  const boxW = 300;
  const bx = width - M - boxW;
  page.drawRectangle({ x: bx, y: y - rows.length * 20 - 10, width: boxW, height: rows.length * 20 + 22, color: LIGHT });
  y -= 6;
  rows.forEach(([k, v], i) => {
    const strong = i === rows.length - 1;
    page.drawText(t(k), { x: bx + 12, y, size: 9.5, font: strong ? bold : font, color: strong ? INK : GREY });
    right(v, width - M - 12, y, 9.5, strong ? bold : font);
    y -= 20;
  });
  y -= 24;
  if (input.settled) {
    const label = "SOLDÉ — MERCI DE VOTRE CONFIANCE";
    page.drawRectangle({ x: M, y: y - 8, width: width - 2 * M, height: 26, color: INK });
    page.drawText(t(label), { x: (width - bold.widthOfTextAtSize(t(label), 11)) / 2, y, size: 11, font: bold, color: GOLD });
    y -= 40;
  }
  page.drawText(t("Ce reçu atteste l'encaissement effectif du montant indiqué. Il ne remplace pas la facture, qui reste la pièce comptable de la prestation."), { x: M, y, size: 7.8, font: italic, color: GREY });
  y -= 36;
  const sigW = 196;
  const sx = width - M - sigW;
  page.drawText("Pour SENTRAJET PREMIUM", { x: sx, y, size: 8.5, font: bold, color: GREY });
  page.drawText(t([c.representativeTitle, c.representative].filter(Boolean).join(" — ")), { x: sx, y: y - 12, size: 7.8, font, color: INK });
  if (stamp) {
    const w = 120;
    page.drawImage(stamp, { x: sx + (sigW - w) / 2, y: y - 24 - (stamp.height / stamp.width) * w, width: w, height: (stamp.height / stamp.width) * w });
  }
  const legal = wrap(legalLine(c), font, 6.8, width - 2 * M);
  page.drawRectangle({ x: M, y: 58, width: width - 2 * M, height: 1, color: GOLD });
  legal.slice(0, 3).forEach((l, j) => page.drawText(l, { x: (width - font.widthOfTextAtSize(l, 6.8)) / 2, y: 46 - j * 9, size: 6.8, font, color: GREY }));
  page.drawText(t(`Reçu ${input.number}`), { x: M, y: 18, size: 7, font, color: GREY });
  return pdf.save();
}
