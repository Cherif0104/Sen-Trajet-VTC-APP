import type { OfficialContent, OfficialKind, OfficialSection, PriceTier } from "./official-documents";

/**
 * Modèles de départ des documents officiels. Tout le texte reste modifiable dans l'éditeur ;
 * les crochets [à préciser] signalent une information à compléter avant émission.
 */
export type TemplateContext = {
  /** Société ou nom du destinataire, tel qu'il apparaît dans les clauses. */
  partner: string;
  /** Interlocuteur, pour la formule d'appel (« Monsieur Momodou Fall »). */
  contact: string;
  issuer: string;
  vehicles: string;
  zone: string;
  /** Collaboration antérieure, en une phrase (facultatif). */
  history: string;
};

const PROGRESSIVE_TIERS: PriceTier[] = [
  { label: "Période expérimentale (7 à 14 jours)", amount: 0, unit: "sans forfait mensuel", note: "Conditions de la période convenues par écrit avant la remise du véhicule" },
  { label: "Mois 1 d'exploitation", amount: 0, unit: "par véhicule et par mois", note: "Forfait de lancement" },
  { label: "Mois 2 et 3", amount: 0, unit: "par véhicule et par mois" },
  { label: "Mois 4 à 6", amount: 0, unit: "par véhicule et par mois" },
  { label: "Mois 7 à 12", amount: 0, unit: "par véhicule et par mois" },
];

const CHARGES = [
  "• le carburant et les frais courants d'exploitation ;",
  "• le recrutement, la rémunération et l'encadrement du chauffeur ;",
  "• l'assurance adaptée à l'usage professionnel et à la location avec chauffeur ;",
  "• l'entretien périodique, les vidanges et les réparations mécaniques ;",
  "• le remplacement des pneumatiques et les pièces d'usure ;",
  "• le suivi opérationnel et administratif des véhicules.",
].join("\n");

function operating(ctx: TemplateContext): OfficialSection {
  return {
    type: "text",
    title: "Modalités d'exploitation",
    body: [
      "Mise à disposition auprès des entreprises : prospection de sociétés privées, minières, de BTP, de logistique, d'organisations et d'institutions ayant des besoins de mobilité professionnelle.",
      "Location journalière avec chauffeur : prestations ponctuelles pour déplacements professionnels, missions de terrain et besoins spécifiques de transport, notamment lorsque les véhicules ne sont pas engagés dans un contrat permanent.",
      "Contrats de missions : mise à disposition pour des périodes déterminées, selon les besoins du client et les conditions d'exploitation validées.",
      `Les véhicules seront exploités avec chauffeur et uniquement dans le cadre autorisé par ${ctx.partner} et le contrat. Toute mise à disposition à un client sera encadrée par des conditions écrites.`,
    ].join("\n"),
  };
}

function trial(ctx: TemplateContext): OfficialSection {
  return {
    type: "text",
    title: "Phase expérimentale et prospection",
    body: [
      `Afin de limiter les risques et de valider les débouchés commerciaux avant tout engagement financier durable, ${ctx.issuer} propose de commencer avec un seul véhicule pour une période expérimentale de 7 à 14 jours maximum.`,
      `Cette période sera consacrée à la prospection auprès des entreprises, à l'identification des besoins dans la zone de ${ctx.zone}, à la présentation du véhicule aux partenaires potentiels et à la négociation d'opportunités de mise à disposition.`,
      "La période expérimentale ne déclenche pas automatiquement le forfait mensuel. Les conditions d'utilisation du véhicule et la prise en charge des frais engagés pendant cette phase seront convenues par écrit avant sa remise. À l'issue de la période, le démarrage de l'exploitation régulière et du forfait fera l'objet d'une validation expresse des deux parties et de la signature du contrat définitif.",
      "Si aucune opportunité satisfaisante n'est concrétisée dans le délai convenu, les parties pourront décider de ne pas poursuivre, sans activation du forfait mensuel, sous réserve des obligations expressément acceptées pour la période d'essai.",
    ].join("\n"),
  };
}

function responsibilities(ctx: TemplateContext): OfficialSection {
  return {
    type: "text",
    title: "Responsabilités, sécurité et suivi",
    body: [
      "• Un état des lieux contradictoire, avec photographies, kilométrage et inventaire des accessoires, sera établi à la remise de chaque véhicule.",
      `• ${ctx.issuer} affectera des chauffeurs titulaires des permis requis et veillera au suivi de l'entretien et de l'état général des véhicules.`,
      "• L'assurance devra couvrir explicitement l'usage professionnel et la location avec chauffeur, ainsi que les zones géographiques d'exploitation envisagées.",
      "• Tout accident, dommage, vol ou incident sera signalé sans délai au propriétaire et traité selon les garanties d'assurance et les responsabilités établies.",
      "• Les défauts préexistants, exclusions d'assurance, dommages imputables à une faute, immobilisations et modalités de remplacement seront détaillés dans le contrat définitif.",
      `Les véhicules demeurent la propriété de ${ctx.partner}. Leur exploitation commerciale par ${ctx.issuer} sera autorisée dans les limites définies par écrit. Aucune cession ni mise à disposition non autorisée ne pourra intervenir.`,
    ].join("\n"),
  };
}

const DISCLAIMER = "Document de proposition commerciale – Les engagements définitifs seront ceux du contrat signé par les représentants habilités.";

function partnership(ctx: TemplateContext): OfficialContent {
  return {
    title: "Proposition de partenariat commercial",
    subtitle: `Mise en exploitation de ${ctx.vehicles}`,
    object: `Proposition de partenariat pour l'exploitation commerciale de ${ctx.vehicles}.`,
    salutation: `${ctx.contact},`,
    intro: [
      `${ctx.history ? `${ctx.history} ` : ""}${ctx.issuer} souhaite vous proposer un partenariat portant sur l'exploitation commerciale de ${ctx.vehicles}.`,
      `Notre objectif est de valoriser ces véhicules en les intégrant à notre dispositif de location avec chauffeur et de mise à disposition auprès d'entreprises, d'organisations et de partenaires professionnels. ${ctx.issuer} prendra en charge la recherche des opportunités commerciales ainsi que la gestion opérationnelle des véhicules, selon les conditions définies ci-dessous.`,
    ].join("\n"),
    pricing: {
      heading: "Forfait progressif proposé par véhicule",
      vatMode: "sans_tva",
      vatRate: 18,
      tiers: PROGRESSIVE_TIERS,
      note: "Le forfait est progressif pour accompagner la montée en charge des contrats clients : il augmente par paliers à mesure que l'activité du véhicule se développe.",
    },
    sections: [
      {
        type: "pricing",
        title: "Proposition financière",
        body: [
          `Le forfait correspond à une formule d'exploitation intégrale. Sous réserve des limites et exclusions qui seront précisées dans le contrat définitif, ${ctx.issuer} prendra à sa charge :`,
          CHARGES,
          `La prise en charge intégrale de l'entretien, des réparations, des pneumatiques et des pièces d'usure par ${ctx.issuer}, à ses frais, explique le niveau du forfait : le propriétaire n'aura aucune dépense d'exploitation à engager pendant la durée du contrat.`,
          "Le propriétaire percevra le forfait mensuel convenu sans avoir à rechercher les clients ni à gérer l'exploitation quotidienne. Le paiement du forfait commencera à la date d'activation convenue et inscrite au contrat définitif.",
        ].join("\n"),
      },
      operating(ctx),
      trial(ctx),
      {
        type: "text",
        title: "Intégration d'un véhicule supplémentaire",
        body: "Après validation de la première phase et concrétisation d'une première opportunité commerciale, les parties pourront intégrer rapidement un véhicule supplémentaire. Son activation fera l'objet d'un accord écrit précisant sa date de démarrage et son forfait mensuel propre, selon la même grille progressive.",
      },
      responsibilities(ctx),
      {
        type: "table",
        title: "Durée et conditions envisagées",
        body: "",
        rows: [
          { label: "Durée initiale", value: "12 mois à compter de la date d'activation" },
          { label: "Forfait", value: "Progressif par véhicule, selon la grille de la proposition financière" },
          { label: "TVA", value: "Montants nets, sans TVA" },
          { label: "Paiement", value: "Mensuel, selon l'échéance fixée au contrat" },
          { label: "Chauffeur et exploitation", value: `Assurés par ${ctx.issuer}` },
          { label: "Entretien et réparations", value: `À la charge d'${ctx.issuer}, à ses frais` },
          { label: "Charges d'exploitation", value: `À la charge d'${ctx.issuer}, selon les limites contractuelles` },
          { label: "Renouvellement", value: "D'un commun accord entre les parties" },
        ],
      },
      {
        type: "text",
        title: "Conclusion",
        body: [
          `Cette proposition vise à établir un partenariat durable et équilibré : ${ctx.partner} bénéficie d'un revenu mensuel pour chaque véhicule activé, sans aucune charge d'entretien ni de réparation, tandis qu'${ctx.issuer} mobilise ses ressources commerciales, humaines et financières pour rechercher les opportunités et assurer l'exploitation.`,
          "Nous restons disponibles pour échanger sur cette proposition, effectuer la phase expérimentale et convenir des modalités définitives de collaboration.",
        ].join("\n"),
      },
    ],
    closing: "Veuillez agréer l'expression de nos salutations distinguées.",
    signature: { issuerMention: "Représentant de l'entreprise", recipientLabel: `Pour ${ctx.partner}`, recipientMention: "Pour accord de principe" },
    disclaimer: DISCLAIMER,
  };
}

function contract(ctx: TemplateContext): OfficialContent {
  const base = partnership(ctx);
  return {
    ...base,
    title: "Proposition de contrat d'exploitation de véhicule",
    subtitle: `Exploitation commerciale de ${ctx.vehicles}`,
    object: `Proposition de contrat pour l'exploitation commerciale de ${ctx.vehicles}.`,
    intro: `Suite à nos échanges, ${ctx.issuer} vous soumet le projet de contrat ci-dessous pour l'exploitation commerciale de ${ctx.vehicles}. Les clauses restent ouvertes à discussion jusqu'à la signature.`,
    sections: [
      {
        type: "table",
        title: "Objet et véhicules concernés",
        body: `Le présent contrat a pour objet de fixer les conditions dans lesquelles ${ctx.partner} confie à ${ctx.issuer} l'exploitation commerciale, avec chauffeur, des véhicules désignés ci-dessous.`,
        rows: [
          { label: "Véhicule(s)", value: ctx.vehicles },
          { label: "Immatriculation(s)", value: "[à préciser]" },
          { label: "Kilométrage à la remise", value: "Relevé à l'état des lieux" },
          { label: "Zone d'exploitation", value: ctx.zone },
        ],
      },
      { ...base.sections[0], title: "Rémunération du propriétaire et charges" },
      trial(ctx),
      operating(ctx),
      responsibilities(ctx),
      {
        type: "text",
        title: "Limites et exclusions",
        body: [
          "• Les défauts et pannes préexistants constatés à l'état des lieux restent à la charge du propriétaire.",
          "• Les dommages exclus des garanties d'assurance, ou imputables à une faute établie, sont réglés selon les responsabilités constatées.",
          "• En cas d'immobilisation prolongée du véhicule pour une cause non imputable à l'exploitant, le forfait de la période concernée sera ajusté selon des modalités [à préciser].",
          "• Le véhicule ne peut être utilisé hors de la zone d'exploitation convenue sans accord écrit du propriétaire.",
        ].join("\n"),
      },
      {
        type: "table",
        title: "Durée, paiement et fin du contrat",
        body: "",
        rows: [
          { label: "Durée initiale", value: "12 mois à compter de la date d'activation" },
          { label: "Paiement du forfait", value: "Mensuel, au plus tard le [à préciser] de chaque mois" },
          { label: "TVA", value: "Montants nets, sans TVA" },
          { label: "Préavis de résiliation", value: "[à préciser]" },
          { label: "Restitution", value: "État des lieux contradictoire de sortie" },
          { label: "Renouvellement", value: "D'un commun accord entre les parties" },
          { label: "Litiges", value: "Règlement amiable préalable, puis juridictions compétentes du Sénégal" },
        ],
      },
    ],
    signature: { issuerMention: "Représentant de l'entreprise", recipientLabel: `Pour ${ctx.partner}`, recipientMention: "Lu et approuvé" },
    disclaimer: "Projet de contrat soumis à discussion – Seule la version signée par les représentants habilités engage les parties.",
  };
}

export const MOBILITY_SERVICES = [
  "Transport du personnel : navettes domicile-travail et ramassage des équipes",
  "Transferts aéroport (AIBD) et accueil des visiteurs, délégations et expatriés",
  "Mise à disposition de véhicules avec chauffeur, à la journée, à la semaine ou au mois",
  "Véhicules 4x4 et pick-up pour missions de terrain, sites miniers, chantiers et zones difficiles",
  "Déplacements professionnels interurbains et missions dans les régions",
  "Transport de groupes en minibus ou bus : séminaires, formations, événements",
  "Protocole et véhicules haut de gamme pour dirigeants et invités de marque",
  "Gestion de flotte pour le compte de l'entreprise : chauffeurs, entretien, suivi",
  "Courses et transport de colis et de documents",
  "Excursions et sorties d'équipe",
].map((s) => `• ${s}`).join("\n");

function agreement(ctx: TemplateContext): OfficialContent {
  return {
    title: "Demande d'agrément",
    subtitle: "Référencement comme prestataire de services de mobilité",
    object: "Demande d'agrément et de référencement en qualité de prestataire de services de transport et de mobilité.",
    salutation: `${ctx.contact},`,
    intro: `${ctx.issuer}, à travers sa marque SENTRAJET PREMIUM, a l'honneur de solliciter son agrément et son référencement auprès de ${ctx.partner} en qualité de prestataire de services de transport et de mobilité professionnelle.`,
    pricing: { heading: "", tiers: [], vatMode: "ht", vatRate: 18, note: "" },
    sections: [
      {
        type: "text",
        title: "Présentation",
        body: `SENTRAJET PREMIUM est spécialisée dans la gestion, la location et l'exploitation automobile, avec chauffeur. ${ctx.issuer} met à la disposition des entreprises et des institutions des véhicules entretenus et des chauffeurs encadrés, pour des besoins ponctuels ou permanents.`,
      },
      { type: "text", title: "Services proposés", body: MOBILITY_SERVICES },
      {
        type: "text",
        title: "Nos engagements",
        body: [
          "• Chauffeurs titulaires des permis requis, encadrés et identifiés.",
          "• Véhicules assurés pour l'usage professionnel et la location avec chauffeur, entretenus régulièrement.",
          "• Un interlocuteur dédié, un suivi des missions et une facturation claire, HT et TTC.",
          "• Le respect des procédures de sécurité et d'accès propres à vos sites.",
        ].join("\n"),
      },
      {
        type: "text",
        title: "Pièces disponibles",
        body: "Nous tenons à votre disposition nos pièces administratives (registre du commerce, NINEA) et tout document requis par votre procédure d'agrément.",
      },
    ],
    closing: "Dans l'attente d'une suite favorable, nous vous prions d'agréer l'expression de nos salutations distinguées.",
    signature: { issuerMention: "Représentant de l'entreprise", recipientLabel: "", recipientMention: "" },
    disclaimer: "",
  };
}

function quotation(ctx: TemplateContext): OfficialContent {
  return {
    title: "Demande de cotation",
    subtitle: "",
    object: "Demande de cotation pour [prestation ou fourniture à préciser].",
    salutation: `${ctx.contact},`,
    intro: `Dans le cadre de ses activités, ${ctx.issuer} souhaite recevoir votre meilleure offre pour la prestation décrite ci-dessous.`,
    pricing: { heading: "", tiers: [], vatMode: "ht", vatRate: 18, note: "" },
    sections: [
      {
        type: "table",
        title: "Détail du besoin",
        body: "",
        rows: [
          { label: "Prestation ou fourniture", value: "[à préciser]" },
          { label: "Quantité", value: "[à préciser]" },
          { label: "Période ou délai", value: "[à préciser]" },
          { label: "Lieu", value: ctx.zone || "[à préciser]" },
        ],
      },
      {
        type: "text",
        title: "Éléments attendus dans votre offre",
        body: [
          "• Prix unitaires et total, en distinguant le montant hors taxes, la TVA et le montant toutes taxes comprises.",
          "• Délais de livraison ou d'exécution.",
          "• Durée de validité de l'offre.",
          "• Conditions de paiement.",
        ].join("\n"),
      },
      { type: "text", title: "Date limite de réponse", body: "Merci de nous faire parvenir votre offre au plus tard le [date à préciser]." },
    ],
    closing: "Nous vous prions d'agréer l'expression de nos salutations distinguées.",
    signature: { issuerMention: "Représentant de l'entreprise", recipientLabel: "", recipientMention: "" },
    disclaimer: "",
  };
}

function letter(ctx: TemplateContext): OfficialContent {
  return {
    title: "",
    subtitle: "",
    object: "",
    salutation: `${ctx.contact},`,
    intro: "",
    pricing: { heading: "", tiers: [], vatMode: "sans_tva", vatRate: 18, note: "" },
    sections: [{ type: "text", title: "", body: "" }],
    closing: "Veuillez agréer l'expression de nos salutations distinguées.",
    signature: { issuerMention: "Représentant de l'entreprise", recipientLabel: "", recipientMention: "" },
    disclaimer: "",
  };
}

export function buildTemplate(kind: OfficialKind, ctx: TemplateContext): OfficialContent {
  switch (kind) {
    case "proposition_partenariat":
      return partnership(ctx);
    case "proposition_contrat":
      return contract(ctx);
    case "demande_agrement":
      return agreement(ctx);
    case "demande_cotation":
      return quotation(ctx);
    default:
      return letter(ctx);
  }
}
