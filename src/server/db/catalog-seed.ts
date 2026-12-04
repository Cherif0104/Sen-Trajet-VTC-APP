import { eq, sql } from "drizzle-orm";
import * as schema from "./schema";
import type { DB } from "./index";

type Node = { slug: string; name: string; description: string; children: [string, string][] };

/** Classification du catalogue (familles A à G et sous-catégories), modifiable ensuite dans le back-office. */
const TAXONOMY: Node[] = [
  {
    slug: "tourisme",
    name: "Véhicules de tourisme",
    description: "Citadines, compactes et berlines, de l'économique au premium, pour vos déplacements en ville et vos rendez-vous.",
    children: [
      ["citadines", "Citadines"],
      ["compactes", "Compactes"],
      ["berlines-economiques", "Berlines économiques"],
      ["berlines-confort", "Berlines confort"],
      ["berlines-business", "Berlines business"],
      ["berlines-premium-luxe", "Berlines premium et luxe"],
    ],
  },
  {
    slug: "suv-tout-terrain",
    name: "SUV et tout-terrain",
    description: "Espace, hauteur de conduite et motricité pour la ville comme pour les pistes et les zones difficiles.",
    children: [
      ["suv-compacts", "SUV compacts"],
      ["suv-familiaux", "SUV familiaux"],
      ["suv-premium", "SUV premium"],
      ["suv-luxe", "SUV de luxe"],
      ["4x4-tout-terrain", "4x4 tout-terrain"],
      ["zones-difficiles", "Véhicules pour zones difficiles"],
    ],
  },
  {
    slug: "pick-up-mission",
    name: "Pick-up et véhicules de mission",
    description: "Pick-up robustes pour les chantiers, les ONG, les projets miniers et les missions en régions.",
    children: [
      ["pick-up-simple-cabine", "Pick-up simple cabine"],
      ["pick-up-double-cabine", "Pick-up double cabine"],
      ["pick-up-4x2", "Pick-up 4x2"],
      ["pick-up-4x4", "Pick-up 4x4"],
      ["chantier-missions-pro", "Chantier et missions professionnelles"],
    ],
  },
  {
    slug: "vans-minibus",
    name: "Vans et minibus",
    description: "De 7 à 20 places pour les familles, délégations, navettes aéroport et séminaires.",
    children: [
      ["vans-7-places", "Vans 7 places"],
      ["vans-9-places", "Vans 9 places"],
      ["minibus-11-places", "Minibus 11 places"],
      ["minibus-14-places", "Minibus 14 places"],
      ["minibus-15-places", "Minibus 15 places"],
      ["minibus-18-places", "Minibus 18 places"],
      ["minibus-20-places", "Minibus 20 places"],
      ["minibus-grand-confort", "Minibus grand confort"],
    ],
  },
  {
    slug: "autocars-autobus",
    name: "Autocars et autobus",
    description: "Midibus, autocars et autobus pour le tourisme, les événements et le transport de personnel.",
    children: [
      ["minibus-tourisme", "Minibus de tourisme"],
      ["midibus", "Midibus"],
      ["autocars-30-places", "Autocars 30 places"],
      ["autocars-35-places", "Autocars 35 places"],
      ["autocars-45-places", "Autocars 45 places"],
      ["autocars-50-places", "Autocars 50 places"],
      ["autobus-55-60-places", "Autobus 55 à 60 places"],
      ["autobus-grande-capacite", "Autobus de grande capacité"],
    ],
  },
  {
    slug: "utilitaires-logistique",
    name: "Utilitaires et logistique",
    description: "Fourgons, frigorifiques et camions, avec chauffeur, pour vos livraisons, déménagements et transports de matériel.",
    children: [
      ["fourgonnettes", "Fourgonnettes"],
      ["fourgons", "Fourgons"],
      ["fourgons-grand-volume", "Fourgons grand volume"],
      ["utilitaires-frigorifiques", "Utilitaires frigorifiques"],
      ["camions-livraison", "Camions de livraison"],
      ["camions-bennes", "Camions-bennes"],
      ["camions-plateaux", "Camions plateaux"],
      ["demenagement", "Véhicules de déménagement"],
      ["transport-materiel", "Transport de matériel"],
    ],
  },
  {
    slug: "vehicules-specialises",
    name: "Véhicules spécialisés",
    description: "VIP, événementiel, accessibilité et missions spécifiques.",
    children: [
      ["vip", "Véhicules VIP"],
      ["evenementiel", "Véhicules événementiels"],
      ["pmr", "Véhicules adaptés PMR"],
      ["intervention", "Intervention et missions spécifiques"],
      ["transport-specialise", "Transport spécialisé"],
    ],
  },
];

/** Anciennes catégories plates rattachées à leur famille, sans être renommées ni supprimées. */
const LEGACY_PARENT: Record<string, string> = {
  berlines: "tourisme",
  premium: "tourisme",
  "suv-4x4": "suv-tout-terrain",
  "pick-up": "pick-up-mission",
  minibus: "vans-minibus",
  utilitaires: "utilitaires-logistique",
};

/** [slug, libellé, icône, famille] — l'équipement n'apparaît sur une fiche que s'il est coché pour ce véhicule. */
export const CATALOG_FEATURES: [string, string, string, string][] = [
  ["climatisation", "Climatisation", "snowflake", "confort"],
  ["climatisation-auto", "Climatisation automatique", "thermometer-snowflake", "confort"],
  ["climatisation-arriere", "Climatisation arrière", "air-vent", "confort"],
  ["chauffage", "Chauffage", "flame", "confort"],
  ["sieges-cuir", "Sièges en cuir", "armchair", "confort"],
  ["sieges-tissu", "Sièges en tissu", "sofa", "confort"],
  ["sieges-inclinables", "Sièges inclinables", "move-diagonal", "confort"],
  ["accoudoirs", "Accoudoirs", "armchair", "confort"],
  ["appuie-tetes", "Appuie-têtes", "user-round", "confort"],
  ["vitres-electriques", "Vitres électriques", "panel-top", "confort"],
  ["toit-ouvrant", "Toit ouvrant", "sun", "confort"],
  ["espace-jambes", "Espace jambes généreux", "move-horizontal", "confort"],
  ["eclairage-interieur", "Éclairage intérieur", "lamp", "confort"],
  ["mini-bar", "Réfrigérateur ou mini-bar", "refrigerator", "confort"],
  ["non-fumeur", "Véhicule non-fumeur", "cigarette-off", "confort"],
  ["bluetooth", "Bluetooth", "bluetooth", "technologie"],
  ["ports-usb", "Ports USB", "usb", "technologie"],
  ["usb-c", "USB-C", "usb", "technologie"],
  ["prises-electriques", "Prises électriques", "plug", "technologie"],
  ["wifi", "Wi-Fi embarqué", "wifi", "technologie"],
  ["ecran-multimedia", "Écran multimédia", "monitor", "technologie"],
  ["gps", "GPS", "map-pin", "technologie"],
  ["systeme-audio", "Système audio", "speaker", "technologie"],
  ["camera-recul", "Caméra de recul", "camera", "technologie"],
  ["ecran-passagers", "Écrans passagers", "tv", "technologie"],
  ["abs", "ABS", "disc", "securite"],
  ["airbags", "Airbags", "shield", "securite"],
  ["esp", "ESP", "activity", "securite"],
  ["ceintures", "Ceintures de sécurité à toutes les places", "shield-check", "securite"],
  ["capteurs-stationnement", "Capteurs de stationnement", "radar", "securite"],
  ["controle-stabilite", "Contrôle de stabilité", "gauge", "securite"],
  ["assistance-freinage", "Assistance au freinage", "octagon-alert", "securite"],
  ["securite-specifique", "Équipements de sécurité spécifiques", "siren", "securite"],
  ["porte-bagages", "Porte-bagages", "luggage", "praticite"],
  ["acces-facilite", "Accès facilité", "door-open", "praticite"],
  ["marchepieds", "Marchepieds", "footprints", "praticite"],
  ["acces-pmr", "Accessibilité PMR", "accessibility", "praticite"],
  ["chauffeur-disponible", "Chauffeur professionnel", "user-round", "praticite"],
];

const DONE_KEY = "catalog_taxonomy_v1";

/**
 * Exécuté une seule fois par base : ajoute ce qui manque sans modifier l'existant, puis le note dans les paramètres
 * pour qu'une catégorie ou un équipement supprimé ensuite par l'administration ne soit jamais recréé.
 */
export async function seedCatalogTaxonomy(db: DB) {
  const [done] = await db.select({ key: schema.settings.key }).from(schema.settings).where(eq(schema.settings.key, DONE_KEY)).limit(1);
  if (done) return;
  const existing = await db.select({ id: schema.categories.id, slug: schema.categories.slug, parentId: schema.categories.parentId }).from(schema.categories);
  const bySlug = new Map(existing.map((c) => [c.slug, c]));
  const [{ maxOrder }] = await db.select({ maxOrder: sql<number>`coalesce(max(${schema.categories.sortOrder}), 0)::int` }).from(schema.categories);
  let order = maxOrder;
  for (const [gi, g] of TAXONOMY.entries()) {
    let parent = bySlug.get(g.slug);
    if (!parent) {
      const [row] = await db
        .insert(schema.categories)
        .values({ slug: g.slug, name: g.name, description: g.description, sortOrder: gi })
        .returning({ id: schema.categories.id, slug: schema.categories.slug, parentId: schema.categories.parentId });
      parent = row;
      bySlug.set(g.slug, row);
    }
    const missing = g.children.filter(([slug]) => !bySlug.has(slug));
    if (missing.length) {
      const rows = await db
        .insert(schema.categories)
        .values(missing.map(([slug, name]) => ({ slug, name, parentId: parent.id, sortOrder: ++order })))
        .returning({ id: schema.categories.id, slug: schema.categories.slug, parentId: schema.categories.parentId });
      for (const r of rows) bySlug.set(r.slug, r);
    }
  }
  for (const [slug, parentSlug] of Object.entries(LEGACY_PARENT)) {
    const c = bySlug.get(slug);
    const p = bySlug.get(parentSlug);
    if (c && p && !c.parentId) await db.update(schema.categories).set({ parentId: p.id }).where(eq(schema.categories.id, c.id));
  }

  const feats = await db.select({ slug: schema.features.slug }).from(schema.features);
  const known = new Set(feats.map((f) => f.slug));
  const toAdd = CATALOG_FEATURES.map((f, i) => ({ f, i })).filter(({ f }) => !known.has(f[0]));
  if (toAdd.length) await db.insert(schema.features).values(toAdd.map(({ f: [slug, name, icon, group], i }) => ({ slug, name, icon, group, sortOrder: i })));
  await db.insert(schema.settings).values({ key: DONE_KEY, value: { at: new Date().toISOString() } }).onConflictDoNothing();
}
