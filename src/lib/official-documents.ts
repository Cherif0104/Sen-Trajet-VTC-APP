/** Documents officiels : propositions, demandes d'agrément ou de cotation, propositions de contrat, courriers. */

export const OFFICIAL_KINDS = {
  proposition_partenariat: { label: "Proposition de partenariat", short: "Proposition", pdf: "PROPOSITION", prefix: "official_prop" },
  proposition_contrat: { label: "Proposition de contrat d'exploitation", short: "Contrat proposé", pdf: "CONTRAT", prefix: "official_ctr" },
  demande_agrement: { label: "Demande d'agrément ou de référencement", short: "Agrément", pdf: "DEMANDE", prefix: "official_agr" },
  demande_cotation: { label: "Demande de cotation", short: "Cotation", pdf: "COTATION", prefix: "official_cot" },
  courrier: { label: "Courrier officiel", short: "Courrier", pdf: "COURRIER", prefix: "official_let" },
} as const;
export type OfficialKind = keyof typeof OFFICIAL_KINDS;
export const OFFICIAL_KIND_KEYS = Object.keys(OFFICIAL_KINDS) as OfficialKind[];

export type OfficialRecipient = {
  name: string;
  company?: string;
  address?: string;
  rccm?: string;
  ninea?: string;
  phone?: string;
  email?: string;
};

/** Palier de prix : une période (essai, mois 1, mois 2 à 3…) et son montant. */
export type PriceTier = { label: string; amount: number; unit: string; note?: string };

export const VAT_MODES = {
  sans_tva: "Montants nets, sans TVA",
  ht: "Montants hors taxes, TVA en sus",
  ttc: "Montants toutes taxes comprises",
} as const;
export type VatMode = keyof typeof VAT_MODES;

export type OfficialPricing = { heading: string; tiers: PriceTier[]; vatMode: VatMode; vatRate: number; note: string };

/**
 * Bloc du document. « text » : titre et paragraphes (une ligne commençant par « • » ou « - » devient une puce).
 * « pricing » : la grille de prix, suivie du texte. « table » : tableau libellé / valeur, précédé du texte.
 */
export type OfficialSection = { title: string; body: string; type: "text" | "pricing" | "table"; rows?: { label: string; value: string }[] };

export type OfficialSignature = { issuerMention: string; recipientLabel: string; recipientMention: string };

export type OfficialContent = {
  title: string;
  subtitle: string;
  object: string;
  salutation: string;
  intro: string;
  pricing: OfficialPricing;
  sections: OfficialSection[];
  closing: string;
  signature: OfficialSignature;
  disclaimer: string;
};

/** Ventilation d'un montant selon le mode de TVA : la base HT, la TVA et le TTC. */
export function tierBreakdown(amount: number, mode: VatMode, rate: number) {
  if (mode === "sans_tva" || !rate) return { ht: amount, vat: 0, ttc: amount };
  if (mode === "ht") {
    const vat = Math.round((amount * rate) / 100);
    return { ht: amount, vat, ttc: amount + vat };
  }
  const ht = Math.round((amount * 100) / (100 + rate));
  return { ht, vat: amount - ht, ttc: amount };
}

/** Phrase de rappel fiscal ajoutée sous la grille de prix. */
export function vatSentence(p: Pick<OfficialPricing, "vatMode" | "vatRate">) {
  if (p.vatMode === "sans_tva") return "Les montants indiqués sont nets et ne supportent aucune TVA.";
  if (p.vatMode === "ht") return `Les montants indiqués sont hors taxes ; la TVA au taux de ${p.vatRate} % s'y ajoute.`;
  return `Les montants indiqués s'entendent toutes taxes comprises, TVA de ${p.vatRate} % incluse.`;
}

export function parseContent(raw: unknown): OfficialContent {
  const c = (raw ?? {}) as Partial<OfficialContent>;
  return {
    title: c.title ?? "",
    subtitle: c.subtitle ?? "",
    object: c.object ?? "",
    salutation: c.salutation ?? "",
    intro: c.intro ?? "",
    pricing: { heading: "", tiers: [], vatMode: "sans_tva", vatRate: 18, note: "", ...(c.pricing ?? {}) },
    sections: Array.isArray(c.sections) ? c.sections : [],
    closing: c.closing ?? "",
    signature: { issuerMention: "", recipientLabel: "", recipientMention: "", ...(c.signature ?? {}) },
    disclaimer: c.disclaimer ?? "",
  };
}

/** Contrôle d'un contenu reçu du formulaire : structure attendue, textes bornés, montants entiers positifs. */
export function sanitizeContent(raw: unknown): OfficialContent {
  const c = parseContent(raw);
  const s = (v: unknown, max = 8000) => (typeof v === "string" ? v.slice(0, max) : "");
  const mode = (Object.keys(VAT_MODES) as VatMode[]).includes(c.pricing.vatMode) ? c.pricing.vatMode : "sans_tva";
  const rate = Math.min(100, Math.max(0, Math.round(Number(c.pricing.vatRate) || 0)));
  return {
    title: s(c.title, 200),
    subtitle: s(c.subtitle, 300),
    object: s(c.object, 600),
    salutation: s(c.salutation, 200),
    intro: s(c.intro),
    pricing: {
      heading: s(c.pricing.heading, 200),
      vatMode: mode,
      vatRate: rate,
      note: s(c.pricing.note, 2000),
      tiers: c.pricing.tiers.slice(0, 20).map((t) => ({
        label: s(t?.label, 200),
        amount: Math.max(0, Math.round(Number(t?.amount) || 0)),
        unit: s(t?.unit, 120),
        note: s(t?.note, 300),
      })),
    },
    sections: c.sections.slice(0, 40).map((x) => ({
      title: s(x?.title, 200),
      body: s(x?.body),
      type: x?.type === "pricing" || x?.type === "table" ? x.type : "text",
      rows: Array.isArray(x?.rows) ? x.rows.slice(0, 40).map((r) => ({ label: s(r?.label, 200), value: s(r?.value, 600) })) : undefined,
    })),
    closing: s(c.closing, 2000),
    signature: { issuerMention: s(c.signature.issuerMention, 200), recipientLabel: s(c.signature.recipientLabel, 200), recipientMention: s(c.signature.recipientMention, 200) },
    disclaimer: s(c.disclaimer, 600),
  };
}
