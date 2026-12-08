/**
 * Plan comptable SYSCOHADA révisé (Acte uniforme OHADA, applicable au Sénégal depuis 2018),
 * restreint aux comptes que génèrent les opérations de l'application.
 */
export const ACCOUNTS = {
  "101": "Capital social",
  "12": "Report à nouveau",
  "13": "Résultat net de l'exercice",
  "16": "Emprunts et dettes assimilées",
  "24": "Matériel, mobilier et matériel de transport",
  "275": "Dépôts et cautionnements versés",
  "401": "Fournisseurs, dettes en compte",
  "411": "Clients",
  "421": "Personnel, avances et acomptes",
  "422": "Personnel, rémunérations dues",
  "4431": "État, TVA facturée sur ventes",
  "4452": "État, TVA récupérable sur achats",
  "447": "État, impôts retenus à la source",
  "471": "Comptes d'attente",
  "521": "Banques locales",
  "5521": "Monnaie électronique — Wave",
  "5522": "Monnaie électronique — Orange Money",
  "571": "Caisse",
  "6053": "Fournitures non stockables — carburant et énergies",
  "618": "Autres frais de transport (péages, gares, bagages, stationnement)",
  "622": "Locations et charges locatives (véhicules, reversements propriétaires)",
  "624": "Entretien, réparations et maintenance",
  "625": "Primes d'assurance",
  "632": "Rémunérations d'intermédiaires (coxeurs, apporteurs de colis)",
  "638": "Autres charges externes (missions, restauration, frais administratifs)",
  "658": "Charges diverses (contraventions, autres)",
  "661": "Rémunérations directes versées au personnel national",
  "706": "Services vendus (transport, location, colis)",
} as const;

export type AccountCode = keyof typeof ACCOUNTS;
export const accountLabel = (code: string) => ACCOUNTS[code as AccountCode] ?? `Compte ${code}`;
export const accountClass = (code: string) => Number(code[0]);

/** Comptes de bilan proposés pour les soldes d'ouverture (à-nouveaux). */
export const OPENING_ACCOUNTS = (Object.keys(ACCOUNTS) as AccountCode[]).filter((c) => accountClass(c) <= 5 && c !== "13");

export const EXPENSE_ACCOUNT: Record<string, AccountCode> = {
  carburant: "6053",
  entretien: "624",
  assurance: "625",
  salaires: "661",
  avance_personnel: "421",
  note_de_frais: "638",
  peage: "618",
  stationnement: "618",
  bon_de_gare: "618",
  frais_bagages: "618",
  commission_coxeur: "632",
  commission_intermediaire: "632",
  contravention: "658",
  restauration: "638",
  reversement: "622",
  location_vehicule: "622",
  administratif: "638",
  autre: "658",
};

export const TREASURY_ACCOUNT: Record<string, AccountCode> = {
  especes: "571",
  virement: "521",
  cheque: "521",
  carte: "521",
  wave: "5521",
  orange_money: "5522",
};
export const treasuryAccount = (method: string | null | undefined): AccountCode => TREASURY_ACCOUNT[method ?? ""] ?? "571";

export const JOURNALS = [
  { value: "AN", label: "À-nouveaux (soldes d'ouverture)" },
  { value: "VE", label: "Ventes (factures émises)" },
  { value: "AC", label: "Achats et échéances fournisseurs" },
  { value: "CA", label: "Caisse (espèces)" },
  { value: "BQ", label: "Banque (virement, chèque, carte)" },
  { value: "MM", label: "Mobile money (Wave, Orange Money)" },
  { value: "OD", label: "Opérations diverses (paie)" },
] as const;
export type JournalCode = (typeof JOURNALS)[number]["value"];
export const journalOf = (treasury: string): JournalCode => (treasury === "571" ? "CA" : treasury.startsWith("55") ? "MM" : "BQ");
export const isTreasury = (code: string) => accountClass(code) === 5;

/** Table d'imputation affichée dans l'application : chaque opération et les comptes mouvementés. */
export const POSTING_RULES = [
  { operation: "Facture émise", debit: "411 Clients", credit: "706 Services vendus + 4431 TVA facturée" },
  { operation: "Encaissement d'une facture", debit: "Trésorerie (571, 521, 5521, 5522)", credit: "411 Clients" },
  { operation: "Recette de trajet (places, bagages, colis payés au départ ou à la remise)", debit: "Trésorerie", credit: "706 Services vendus" },
  { operation: "Dépense validée ou déclarée sans reçu", debit: "Compte de charge selon la catégorie + 4452 TVA récupérable", credit: "Trésorerie" },
  { operation: "Avance sur salaire versée", debit: "421 Personnel, avances", credit: "Trésorerie" },
  { operation: "Net de paie versé", debit: "661 Rémunérations", credit: "Trésorerie" },
  { operation: "Avance retenue sur le bulletin", debit: "661 Rémunérations", credit: "421 Personnel, avances" },
  { operation: "Échéance fournisseur arrivée à terme (loyer, pénalité)", debit: "622 ou 658", credit: "401 Fournisseurs" },
  { operation: "Paiement d'une échéance fournisseur", debit: "401 Fournisseurs", credit: "Trésorerie" },
  { operation: "Caution versée", debit: "275 Dépôts et cautionnements", credit: "Trésorerie" },
  { operation: "Reversement à un propriétaire", debit: "622 Locations", credit: "Trésorerie" },
] as const;
