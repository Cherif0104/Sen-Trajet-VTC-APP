/**
 * Contenu initial des pages « Destinations ». Uniquement des faits géographiques publics
 * et la description du service : aucun tarif, aucune durée garantie, aucun client cité.
 * Tout est modifiable ensuite dans Back-office › Destinations.
 */
export type DestinationSeed = {
  slug: string;
  name: string;
  region: string;
  kind: "ville" | "localite" | "international";
  headline: string;
  intro: string;
  body: string;
  useCases: string[];
  nearby: string[];
  seoTitle: string;
  seoDescription: string;
};

const p = (...paras: string[]) => paras.join("\n\n");

export const DESTINATION_SEED: DestinationSeed[] = [
  {
    slug: "kedougou",
    name: "Kédougou",
    region: "Région de Kédougou",
    kind: "ville",
    headline: "Location de véhicule avec chauffeur à Kédougou",
    intro:
      "SENTRAJET PREMIUM dispose de véhicules et de chauffeurs basés à Kédougou pour vos déplacements dans la ville, vers les sites miniers, les villages du pays Bassari et les postes frontaliers avec la Guinée et le Mali.",
    body: p(
      "Kédougou, surnommée « pied-de-boue » à cause de la latérite des pistes en saison des pluies, est la capitale de la région la plus au sud-est du Sénégal. La ville est le point de départ vers Dindéfelo, Bandafassi, Iwol, Saraya, Sabodala et Moussala.",
      "Nos chauffeurs connaissent les routes et les pistes de la région. Selon la saison et l'itinéraire, nous proposons un pick-up 4x4, un SUV ou un minibus avec chauffeur. Chaque trajet fait l'objet d'un devis écrit, établi après vérification de la disponibilité du véhicule et du chauffeur.",
      "Pour les entreprises et les projets installés dans la région, nous organisons la mise à disposition de véhicules à la journée, à la semaine ou au mois, ainsi que les rotations de personnel entre Kédougou, Tambacounda et Dakar.",
    ),
    useCases: [
      "Transport de personnel vers les sites miniers de la région",
      "Missions terrain d'ONG, de bureaux d'études et de projets",
      "Excursions vers Dindéfelo, Iwol et le pays Bassari",
      "Liaisons Kédougou – Tambacounda – Dakar",
      "Trajets vers la Guinée et le Mali avec chauffeur",
    ],
    nearby: ["dindefelo", "iwol-bandafassi", "saraya", "sabodala", "moussala", "tambacounda"],
    seoTitle: "Location voiture avec chauffeur à Kédougou | 4x4, minibus, missions",
    seoDescription:
      "Véhicules et chauffeurs basés à Kédougou : 4x4, SUV et minibus pour missions minières, ONG, tourisme à Dindéfelo et trajets vers la Guinée et le Mali. Devis sous réserve de disponibilité.",
  },
  {
    slug: "tambacounda",
    name: "Tambacounda",
    region: "Région de Tambacounda",
    kind: "ville",
    headline: "Location de véhicule avec chauffeur à Tambacounda",
    intro:
      "À Tambacounda, carrefour entre Dakar, Kédougou et le Mali, SENTRAJET PREMIUM met à votre disposition des véhicules avec chauffeur pour vos missions, vos rotations de personnel et vos voyages dans l'Est.",
    body: p(
      "Tambacounda est la plus vaste région du Sénégal. La ville se trouve au croisement de la route nationale vers Kédougou et de l'axe qui mène à la frontière malienne. Elle est aussi une porte d'entrée du parc national du Niokolo-Koba.",
      "Nous assurons les liaisons Tambacounda – Kédougou, Tambacounda – Dakar et les déplacements vers les localités de la région, avec un chauffeur professionnel et un véhicule adapté au nombre de passagers et à l'état des routes.",
    ),
    useCases: [
      "Escale ou relais sur la route Dakar – Kédougou",
      "Missions terrain et projets de développement",
      "Découverte du parc national du Niokolo-Koba",
      "Trajets vers le Mali avec chauffeur",
    ],
    nearby: ["kedougou", "moussala", "dakar"],
    seoTitle: "Location voiture avec chauffeur à Tambacounda | SENTRAJET PREMIUM",
    seoDescription:
      "Location de véhicule avec chauffeur à Tambacounda : liaisons vers Kédougou et Dakar, missions terrain, Niokolo-Koba, trajets vers le Mali. Demande de devis en ligne.",
  },
  {
    slug: "dakar",
    name: "Dakar",
    region: "Région de Dakar",
    kind: "ville",
    headline: "Location de véhicule avec chauffeur à Dakar",
    intro:
      "Transferts aéroport, rendez-vous d'affaires, délégations et événements : SENTRAJET PREMIUM vous accompagne à Dakar avec des véhicules entretenus et des chauffeurs professionnels.",
    body: p(
      "Nous prenons en charge vos transferts depuis et vers l'aéroport international Blaise Diagne (AIBD), vos déplacements professionnels dans l'agglomération et vos départs vers les régions.",
      "Pour les entreprises, nous proposons la mise à disposition d'un véhicule avec chauffeur à l'heure, à la journée ou sur une période définie, avec facturation au nom de la société.",
    ),
    useCases: [
      "Transferts aéroport AIBD",
      "Déplacements d'affaires et délégations",
      "Événements, séminaires et mariages",
      "Départs vers Thiès, Touba, Tambacounda et Kédougou",
    ],
    nearby: ["thies", "diourbel-touba", "tambacounda"],
    seoTitle: "Location voiture avec chauffeur à Dakar | Aéroport AIBD, entreprises",
    seoDescription:
      "Véhicule avec chauffeur à Dakar : transferts AIBD, mise à disposition pour entreprises, événements et voyages vers les régions. Devis gratuit sous réserve de disponibilité.",
  },
  {
    slug: "thies",
    name: "Thiès",
    region: "Région de Thiès",
    kind: "ville",
    headline: "Location de véhicule avec chauffeur à Thiès",
    intro:
      "Thiès accueille le siège d'IMPULCIA AFRIQUE, l'entreprise qui exploite la marque SENTRAJET PREMIUM. Nous y organisons vos déplacements locaux, vos transferts vers Dakar et l'AIBD et vos voyages vers l'intérieur du pays.",
    body: p(
      "Située à environ 70 km de Dakar, Thiès est un carrefour routier entre la capitale, la Petite-Côte, Touba et l'Est du Sénégal.",
      "Nos véhicules avec chauffeur couvrent les trajets vers l'aéroport Blaise Diagne, Mbour et Saly, Touba, Diourbel et les régions de l'Est.",
    ),
    useCases: ["Transferts vers l'AIBD et Dakar", "Voyages vers Touba et Diourbel", "Déplacements professionnels et événements"],
    nearby: ["dakar", "diourbel-touba"],
    seoTitle: "Location voiture avec chauffeur à Thiès | SENTRAJET PREMIUM",
    seoDescription:
      "Location de véhicule avec chauffeur à Thiès : transferts AIBD, trajets vers Dakar, Touba, Diourbel et l'Est du Sénégal. Siège d'IMPULCIA AFRIQUE.",
  },
  {
    slug: "diourbel-touba",
    name: "Diourbel et Touba",
    region: "Région de Diourbel",
    kind: "ville",
    headline: "Location de véhicule avec chauffeur à Diourbel et Touba",
    intro:
      "Pour vos voyages vers Diourbel, Mbacké et Touba, en famille, en groupe ou pour vos affaires, SENTRAJET PREMIUM propose des véhicules avec chauffeur, du SUV au minibus.",
    body: p(
      "La région de Diourbel accueille Touba, la ville sainte du mouridisme, où se tient chaque année le Grand Magal. Les périodes d'affluence demandent une réservation anticipée.",
      "Nous organisons les allers-retours depuis Dakar et Thiès ainsi que la mise à disposition d'un véhicule sur place.",
    ),
    useCases: ["Voyages en famille ou en groupe vers Touba", "Déplacements professionnels à Diourbel et Mbacké", "Réservations pour les grands événements religieux"],
    nearby: ["thies", "dakar"],
    seoTitle: "Location voiture avec chauffeur Touba et Diourbel | Minibus, SUV",
    seoDescription:
      "Véhicule avec chauffeur pour Touba, Mbacké et Diourbel : voyages en groupe, Magal, déplacements d'affaires depuis Dakar et Thiès. Réservation anticipée conseillée.",
  },
  {
    slug: "dindefelo",
    name: "Dindéfelo",
    region: "Région de Kédougou",
    kind: "localite",
    headline: "Excursion à Dindéfelo avec chauffeur depuis Kédougou",
    intro:
      "Rejoignez la cascade de Dindéfelo et sa réserve naturelle communautaire avec un véhicule et un chauffeur basés à Kédougou.",
    body: p(
      "Dindéfelo est un village proche de la frontière guinéenne, connu pour sa cascade et sa réserve naturelle communautaire, l'une des zones du Sénégal où vivent des chimpanzés.",
      "Selon la saison, la route et les pistes demandent un véhicule adapté. Nous vous proposons l'excursion à la journée depuis Kédougou ou un circuit combinant Dindéfelo, Bandafassi et Iwol.",
    ),
    useCases: ["Excursion à la journée depuis Kédougou", "Circuit pays Bassari", "Groupes de visiteurs et voyages d'étude"],
    nearby: ["kedougou", "iwol-bandafassi"],
    seoTitle: "Dindéfelo : excursion avec chauffeur depuis Kédougou | 4x4",
    seoDescription:
      "Excursion à la cascade de Dindéfelo avec chauffeur depuis Kédougou : 4x4 ou minibus selon la saison, circuit pays Bassari. Demandez votre devis.",
  },
  {
    slug: "iwol-bandafassi",
    name: "Iwol et Bandafassi",
    region: "Région de Kédougou",
    kind: "localite",
    headline: "Iwol, Bandafassi et le pays Bassari avec chauffeur",
    intro:
      "Découvrez Iwol, Bandafassi et les villages du pays Bassari, inscrit au patrimoine mondial de l'UNESCO, avec un chauffeur qui connaît la région.",
    body: p(
      "Le pays Bassari regroupe des paysages et des villages bassari, bedik et peuls de la région de Kédougou. Le village d'Iwol, perché sur une colline, se rejoint depuis Bandafassi.",
      "Nous assurons le transport jusqu'au point de départ des sentiers et le retour, à la journée ou sur plusieurs jours, en combinaison avec Dindéfelo.",
    ),
    useCases: ["Circuit culturel pays Bassari", "Voyages d'étude et reportages", "Accompagnement de groupes"],
    nearby: ["kedougou", "dindefelo"],
    seoTitle: "Iwol et Bandafassi avec chauffeur | Pays Bassari, Kédougou",
    seoDescription:
      "Transport avec chauffeur vers Iwol, Bandafassi et le pays Bassari (UNESCO) depuis Kédougou. Circuits à la journée ou sur plusieurs jours.",
  },
  {
    slug: "saraya",
    name: "Saraya",
    region: "Région de Kédougou",
    kind: "localite",
    headline: "Transport avec chauffeur vers Saraya",
    intro:
      "Saraya, chef-lieu de département de la région de Kédougou, est desservie par nos véhicules et chauffeurs basés à Kédougou, pour vos missions comme pour vos rotations de personnel.",
    body: p(
      "Le département de Saraya s'étend vers la Falémé et la frontière malienne. Il regroupe une grande partie de l'activité aurifère de la région.",
      "Nous adaptons le véhicule à la mission : pick-up 4x4 pour les pistes, SUV pour les déplacements de cadres, minibus pour les équipes.",
    ),
    useCases: ["Rotations de personnel", "Missions administratives et projets", "Liaisons Saraya – Kédougou – Tambacounda"],
    nearby: ["kedougou", "sabodala", "moussala"],
    seoTitle: "Transport avec chauffeur Saraya | Kédougou, missions minières",
    seoDescription:
      "Véhicules avec chauffeur vers Saraya depuis Kédougou : 4x4, SUV, minibus pour missions et rotations de personnel. Devis sur demande.",
  },
  {
    slug: "sabodala",
    name: "Sabodala",
    region: "Région de Kédougou",
    kind: "localite",
    headline: "Transport de personnel vers Sabodala",
    intro:
      "Pour les entreprises et sous-traitants actifs autour de Sabodala, SENTRAJET PREMIUM organise le transport de personnel et la mise à disposition de véhicules avec chauffeur.",
    body: p(
      "Sabodala, dans le département de Saraya, est connue pour ses exploitations aurifères. Les déplacements y demandent des véhicules robustes et des chauffeurs habitués aux pistes.",
      "Nous établissons un devis selon la fréquence des rotations, le nombre de passagers et la durée de mise à disposition. Les conditions sont fixées par contrat.",
    ),
    useCases: ["Rotations d'équipes", "Navettes Sabodala – Kédougou", "Mise à disposition longue durée avec chauffeur"],
    nearby: ["kedougou", "saraya"],
    seoTitle: "Transport de personnel Sabodala | Véhicule avec chauffeur Kédougou",
    seoDescription:
      "Transport de personnel et véhicules avec chauffeur vers Sabodala : rotations d'équipes, navettes depuis Kédougou, mise à disposition longue durée.",
  },
  {
    slug: "moussala",
    name: "Moussala",
    region: "Région de Kédougou",
    kind: "localite",
    headline: "Trajet avec chauffeur vers Moussala et la frontière malienne",
    intro:
      "Moussala est un point de passage vers le Mali. Nous vous y conduisons depuis Kédougou et organisons, sur demande, la poursuite du trajet au-delà de la frontière.",
    body: p(
      "Le passage de frontière demande des documents en règle pour les passagers et pour le véhicule. Nous vérifions ces points avec vous au moment du devis.",
    ),
    useCases: ["Trajets Kédougou – Moussala", "Poursuite vers le Mali sur demande", "Missions dans la zone frontalière"],
    nearby: ["kedougou", "saraya", "mali"],
    seoTitle: "Moussala avec chauffeur | Trajet Kédougou – frontière Mali",
    seoDescription:
      "Trajet avec chauffeur de Kédougou à Moussala et vers le Mali. Vérification des documents de voyage au moment du devis.",
  },
  {
    slug: "mali",
    name: "Mali",
    region: "International",
    kind: "international",
    headline: "Voyage au Mali avec chauffeur depuis le Sénégal",
    intro:
      "Bamako, Kayes ou toute autre destination : nous organisons votre trajet du Sénégal vers le Mali avec un véhicule et un chauffeur, au départ de Dakar, de Tambacounda ou de Kédougou.",
    body: p(
      "Chaque trajet transfrontalier fait l'objet d'un devis spécifique. Nous vérifions avec vous les documents des passagers, les autorisations du véhicule et l'assurance valable dans les pays traversés.",
      "Le départ est confirmé uniquement après validation écrite du devis et vérification de la disponibilité du véhicule et du chauffeur.",
    ),
    useCases: ["Voyages d'affaires", "Délégations et missions régionales", "Déplacements familiaux"],
    nearby: ["moussala", "tambacounda", "kedougou"],
    seoTitle: "Voyage Sénégal – Mali avec chauffeur | Dakar, Kédougou, Bamako",
    seoDescription:
      "Trajet avec chauffeur du Sénégal vers le Mali (Bamako, Kayes…) au départ de Dakar, Tambacounda ou Kédougou. Devis spécifique, documents vérifiés avant le départ.",
  },
  {
    slug: "guinee",
    name: "Guinée",
    region: "International",
    kind: "international",
    headline: "Voyage en Guinée avec chauffeur depuis le Sénégal",
    intro:
      "Labé, Conakry ou toute autre destination : nous organisons votre trajet vers la Guinée avec chauffeur, notamment au départ de Kédougou, proche de la frontière.",
    body: p(
      "Les routes vers la Guinée varient fortement selon la saison. Nous choisissons le véhicule en fonction de l'itinéraire et vérifions avec vous les documents nécessaires au passage de frontière.",
      "Le départ est confirmé uniquement après validation écrite du devis.",
    ),
    useCases: ["Voyages d'affaires", "Missions de projets et d'ONG", "Déplacements familiaux"],
    nearby: ["kedougou", "dindefelo"],
    seoTitle: "Voyage Sénégal – Guinée avec chauffeur | Kédougou, Labé, Conakry",
    seoDescription:
      "Trajet avec chauffeur du Sénégal vers la Guinée (Labé, Conakry…) au départ de Kédougou ou Dakar. Véhicule adapté à la saison, devis spécifique.",
  },
  {
    slug: "mauritanie",
    name: "Mauritanie",
    region: "International",
    kind: "international",
    headline: "Voyage en Mauritanie avec chauffeur depuis le Sénégal",
    intro: "Nouakchott ou toute autre destination : nous organisons votre trajet vers la Mauritanie avec un véhicule et un chauffeur.",
    body: p(
      "Chaque trajet fait l'objet d'un devis spécifique. Les documents des passagers et du véhicule sont vérifiés avec vous avant le départ.",
    ),
    useCases: ["Voyages d'affaires", "Délégations", "Déplacements familiaux"],
    nearby: ["dakar"],
    seoTitle: "Voyage Sénégal – Mauritanie avec chauffeur | Dakar, Nouakchott",
    seoDescription: "Trajet avec chauffeur du Sénégal vers la Mauritanie (Nouakchott…) au départ de Dakar. Devis spécifique, documents vérifiés.",
  },
  {
    slug: "cote-d-ivoire",
    name: "Côte d'Ivoire",
    region: "International",
    kind: "international",
    headline: "Voyage en Côte d'Ivoire avec chauffeur depuis le Sénégal",
    intro: "Abidjan ou toute autre destination : nous étudions votre trajet longue distance vers la Côte d'Ivoire avec chauffeur.",
    body: p(
      "Un trajet de cette distance traverse plusieurs pays. Nous établissons un devis détaillé après étude de l'itinéraire, des étapes et des documents nécessaires.",
    ),
    useCases: ["Voyages d'affaires longue distance", "Délégations", "Convoyage de passagers"],
    nearby: ["mali", "guinee"],
    seoTitle: "Voyage Sénégal – Côte d'Ivoire avec chauffeur | Dakar, Abidjan",
    seoDescription: "Trajet longue distance avec chauffeur du Sénégal vers la Côte d'Ivoire (Abidjan…). Étude d'itinéraire et devis détaillé.",
  },
];
