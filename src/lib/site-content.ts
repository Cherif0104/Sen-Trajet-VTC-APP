export type SiteSettings = {
  company: {
    legalName: string;
    phone: string;
    whatsapp: string;
    email: string;
    address: string;
    city: string;
    hours: string;
    ninea: string;
    rccm: string;
    legalForm: string;
    representative: string;
    representativeTitle: string;
    otherPhones: string;
    website: string;
    serviceArea: string;
  };
  branding: { logoUrl: string | null; documentLogoUrl: string | null; stampFileId: string | null };
  documents: { directorMessage: string; footerNote: string; bankDetails: string; applyStamp: boolean };
  hero: { title: string; subtitle: string };
  stats: { label: string; value: string }[];
  about: { intro: string; mission: string; vision: string; values: string[] };
  social: { facebook: string; instagram: string; linkedin: string };
  faq: { q: string; a: string }[];
  legal: { mentions: string; confidentialite: string; cgv: string };
  finance: { taxRate: number; quoteValidityDays: number; paymentTerms: string; waveLink: string };
  pricing: { fuelPricePerLiter: number | null; driverNight: number | null; partnerClause: string };
  /** TVA et retenue à appliquer aux paiements versés aux partenaires, par nature d'opération. */
  payouts: Record<PayoutOperation, PayoutRates>;
  /** Dossier entreprise partagé aux partenaires : textes propres et coordonnées bancaires (vides tant que non fournis). */
  companyFile: { presentation: string; activities: string; foundedOn: string; bank: CompanyBank };
};

export type CompanyBank = { bankName: string; accountHolder: string; branch: string; rib: string; iban: string; swift: string };
export const EMPTY_BANK: CompanyBank = { bankName: "", accountHolder: "", branch: "", rib: "", iban: "", swift: "" };

export type PayoutRates = { vatRate: number; withholdingPct: number };
export const PAYOUT_OPERATIONS = [
  { value: "reversement", label: "Reversement ou forfait mensuel au propriétaire partenaire" },
  { value: "traite", label: "Traite ou échéance (achat échelonné, loyer convenu)" },
  { value: "avance", label: "Avance sur reversement" },
  { value: "commission", label: "Commission d'apporteur ou d'intermédiaire" },
  { value: "loyer_fournisseur", label: "Loyer d'un loueur (fournisseur)" },
] as const;
export type PayoutOperation = (typeof PAYOUT_OPERATIONS)[number]["value"];

export const DEFAULT_SETTINGS: SiteSettings = {
  company: {
    legalName: "IMPULCIA AFRIQUE",
    phone: "+221 78 832 40 69",
    whatsapp: "221788324069",
    email: "sentrajetpremium@gmail.com",
    address: "Diamaguène, Commune de Thiès Est",
    city: "Thiès",
    hours: "",
    ninea: "012240909",
    rccm: "SN.THS.2025.A.3240",
    legalForm: "Entreprise individuelle",
    representative: "Cherif Oumar Aidara NIANG",
    representativeTitle: "Directeur Général",
    otherPhones: "+221 77 236 83 83 · +221 77 470 11 11",
    website: "",
    serviceArea: "Dakar et toutes les régions du Sénégal",
  },
  branding: { logoUrl: null, documentLogoUrl: "/brand/logo-document.png", stampFileId: null },
  documents: { directorMessage: "", footerNote: "", bankDetails: "", applyStamp: true },
  hero: {
    title: "Votre mobilité, notre engagement.",
    subtitle:
      "Location de véhicules avec chauffeur, solutions corporate, transport de groupes et voyages interurbains, de Dakar à Kédougou et dans les régions du Sénégal. Un service exécutif, ponctuel et discret.",
  },
  stats: [],
  about: {
    intro:
      "SENTRAJET PREMIUM est la marque de mobilité exécutive d'IMPULCIA AFRIQUE. Nous accompagnons particuliers, entreprises, institutions et organisations dans leurs déplacements au Sénégal, avec des véhicules entretenus et des chauffeurs professionnels.",
    mission:
      "Offrir une mobilité fiable, sûre et confortable, du transfert aéroport aux missions de plusieurs jours en régions, avec un interlocuteur unique et un suivi rigoureux.",
    vision:
      "Devenir la référence de la mobilité premium au Sénégal en associant un service humain exigeant à des outils numériques transparents pour nos clients et nos partenaires propriétaires.",
    values: ["Ponctualité", "Discrétion", "Sécurité", "Transparence", "Exigence de service"],
  },
  social: { facebook: "", instagram: "", linkedin: "" },
  faq: [
    {
      q: "Comment réserver un véhicule ?",
      a: "Remplissez le formulaire de demande de réservation en précisant le service, les dates, le lieu de prise en charge et vos coordonnées. Vous recevez immédiatement une référence, puis notre équipe vous recontacte pour confirmer la disponibilité et le tarif.",
    },
    {
      q: "La réservation est-elle confirmée dès l'envoi du formulaire ?",
      a: "Non. L'envoi du formulaire crée une demande. La réservation est confirmée par notre équipe après vérification de la disponibilité et, si nécessaire, validation d'un devis.",
    },
    {
      q: "Puis-je demander un devis sans choisir de véhicule ?",
      a: "Oui. Décrivez votre besoin (nombre de passagers, trajet, durée) et nous vous proposons le véhicule le plus adapté.",
    },
    {
      q: "Proposez-vous des voyages vers les régions ?",
      a: "Oui, entre Dakar, Thiès, Touba, Saint-Louis, Tambacounda, Kédougou, Ziguinchor et d'autres villes, ainsi que vers la Guinée, le Mali, la Mauritanie et la Côte d'Ivoire sur devis.",
    },
    {
      q: "Les entreprises peuvent-elles ouvrir un compte ?",
      a: "Oui. Lors de l'inscription, choisissez le type de compte Entreprise, Organisation ou Institution pour retrouver vos demandes, devis et factures dans votre espace client.",
    },
    {
      q: "Comment confier mon véhicule à SENTRAJET PREMIUM ?",
      a: "Créez un compte propriétaire et soumettez votre véhicule avec ses documents. Notre équipe étudie le dossier, organise une inspection puis vous adresse une proposition. Aucun engagement n'est pris avant la signature d'un contrat.",
    },
  ],
  legal: { mentions: "", confidentialite: "", cgv: "" },
  finance: {
    taxRate: 18,
    quoteValidityDays: 15,
    paymentTerms: "",
    waveLink: "https://pay.wave.com/m/M_sn_Sc0CT6Qo7LkY/c/sn/",
  },
  payouts: {
    reversement: { vatRate: 0, withholdingPct: 0 },
    traite: { vatRate: 0, withholdingPct: 0 },
    avance: { vatRate: 0, withholdingPct: 0 },
    commission: { vatRate: 0, withholdingPct: 0 },
    loyer_fournisseur: { vatRate: 0, withholdingPct: 0 },
  },
  companyFile: { presentation: "", activities: "", foundedOn: "", bank: EMPTY_BANK },
  pricing: {
    fuelPricePerLiter: null,
    driverNight: null,
    partnerClause:
      "Le véhicule proposé est mis à disposition par un partenaire de SENTRAJET PREMIUM, qui reste votre interlocuteur unique pour l'organisation du transport, le chauffeur et le suivi de la prestation. La réservation du véhicule est confirmée à l'acceptation du devis et au versement de l'acompte, sous réserve de sa disponibilité à cette date. En cas d'indisponibilité, un véhicule de capacité équivalente vous est proposé avant le départ.",
  },
};

export function mergeSettings(rows: { key: string; value: unknown }[]): SiteSettings {
  const out = structuredClone(DEFAULT_SETTINGS) as Record<string, unknown>;
  for (const row of rows) {
    const base = out[row.key];
    if (base && typeof base === "object" && !Array.isArray(base) && row.value && typeof row.value === "object" && !Array.isArray(row.value)) {
      out[row.key] = { ...(base as object), ...(row.value as object) };
    } else if (row.key in out) {
      out[row.key] = row.value;
    }
  }
  return out as SiteSettings;
}
