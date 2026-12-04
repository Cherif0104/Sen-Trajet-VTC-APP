import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import * as schema from "./schema";
import type { DB } from "./index";
import { hashPassword } from "../password";
import { DESTINATION_SEED } from "../../lib/destinations-seed";
import { seedCatalogTaxonomy } from "./catalog-seed";

const CATEGORIES = [
  { slug: "berlines", name: "Berlines", description: "Confort et élégance pour vos déplacements urbains et professionnels.", image: "/images/ford-fusion.webp" },
  { slug: "pick-up", name: "Pick-up", description: "Robustes et polyvalents, idéals pour les missions terrain et les pistes.", image: "/images/toyota-hilux.webp" },
  { slug: "minibus", name: "Minibus", description: "Transport de groupes, navettes et délégations.", image: "/images/toyota-hiace.webp" },
  { slug: "suv-4x4", name: "SUV / 4x4", description: "Espace, hauteur de conduite et confort sur tous les terrains.", image: "/images/interurbain.webp" },
  { slug: "premium", name: "Premium", description: "Véhicules haut de gamme pour vos clients et rendez-vous importants.", image: "/images/hero-sentrajet.webp" },
  { slug: "utilitaires", name: "Utilitaires", description: "Transport de matériel et logistique.", image: "/images/mission-terrain.webp" },
];

const FEATURES = [
  ["climatisation", "Climatisation", "snowflake"],
  ["gps", "GPS", "map-pin"],
  ["bluetooth", "Bluetooth", "bluetooth"],
  ["camera-recul", "Caméra de recul", "camera"],
  ["capteurs-stationnement", "Capteurs de stationnement", "radar"],
  ["abs", "ABS", "disc"],
  ["airbags", "Airbags", "shield"],
  ["vitres-electriques", "Vitres électriques", "panel-top"],
  ["sieges-cuir", "Sièges en cuir", "armchair"],
  ["ports-usb", "Ports USB", "usb"],
  ["chauffeur-disponible", "Chauffeur disponible", "user-round"],
  ["non-fumeur", "Véhicule non-fumeur", "cigarette-off"],
] as const;

const VEHICLES = [
  {
    slug: "toyota-hilux",
    brand: "Toyota",
    model: "Hilux",
    category: "pick-up",
    cover: "/images/toyota-hilux.webp",
    short: "Le pick-up de référence pour les missions terrain, chantiers et déplacements en régions.",
    usages: "Missions terrain, ONG et projets, chantiers, voyages en régions",
  },
  {
    slug: "toyota-hiace",
    brand: "Toyota",
    model: "Hiace",
    category: "minibus",
    cover: "/images/toyota-hiace.webp",
    short: "Le minibus idéal pour les groupes, séminaires, navettes et délégations.",
    usages: "Transport de groupes, séminaires, mariages, navettes aéroport",
  },
  {
    slug: "toyota-yaris",
    brand: "Toyota",
    model: "Yaris",
    category: "berlines",
    cover: "/images/toyota-yaris.webp",
    short: "Compacte, économique et agréable pour vos déplacements urbains à Dakar.",
    usages: "Déplacements urbains, rendez-vous, courses du quotidien",
  },
  {
    slug: "ford-fusion",
    brand: "Ford",
    model: "Fusion",
    category: "berlines",
    cover: "/images/ford-fusion.webp",
    short: "Une berline spacieuse et confortable pour vos déplacements professionnels.",
    usages: "Rendez-vous d'affaires, transferts aéroport, accueil de partenaires",
  },
];

/** Données de référence, sûres en production : idempotent, n'écrase jamais l'existant. */
export async function seedBase(db: DB) {
  await seedBaseRows(db);
  await seedCatalogTaxonomy(db);
}

async function seedBaseRows(db: DB) {
  const [{ count: catCount }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.categories);
  if (catCount === 0) {
    await db.insert(schema.categories).values(CATEGORIES.map((c, i) => ({ ...c, sortOrder: i })));
  }
  const [{ count: featCount }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.features);
  if (featCount === 0) {
    await db.insert(schema.features).values(FEATURES.map(([slug, name, icon], i) => ({ slug, name, icon, sortOrder: i })));
  }
  const [{ count: vehCount }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.vehicles);
  if (vehCount === 0) {
    const cats = await db.select().from(schema.categories);
    const feats = await db.select().from(schema.features);
    const driverFeature = feats.find((f) => f.slug === "chauffeur-disponible");
    for (const [i, v] of VEHICLES.entries()) {
      const [row] = await db
        .insert(schema.vehicles)
        .values({
          slug: v.slug,
          brand: v.brand,
          model: v.model,
          categoryId: cats.find((c) => c.slug === v.category)?.id ?? null,
          shortDescription: v.short,
          usages: v.usages,
          coverImage: v.cover,
          withDriver: "sur_demande",
          commercialStatus: "sur_demande",
          technicalStatus: "operationnel",
          publicationStatus: "publie",
          featured: i < 4,
        })
        .returning({ id: schema.vehicles.id });
      await db.insert(schema.vehicleImages).values({ vehicleId: row.id, url: v.cover, alt: `${v.brand} ${v.model}`, sortOrder: 0 });
      if (driverFeature) await db.insert(schema.vehicleFeatures).values({ vehicleId: row.id, featureId: driverFeature.id });
    }
  }
  const [{ count: destCount }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.destinations);
  if (destCount === 0) {
    await db.insert(schema.destinations).values(DESTINATION_SEED.map((d, i) => ({ ...d, sortOrder: i })));
  }
}

/** Crée le super administrateur à partir des variables d'environnement, s'il n'existe pas déjà. */
export async function seedAdmin(db: DB, env: NodeJS.ProcessEnv = process.env) {
  const email = env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.SEED_ADMIN_PASSWORD;
  if (!email || !password) return null;
  const existing = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (existing[0]) return null;
  await db.insert(schema.users).values({
    email,
    passwordHash: await hashPassword(password),
    fullName: env.SEED_ADMIN_NAME?.trim() || "Super administrateur",
    role: "super_admin",
  });
  return email;
}

export const DEMO_PASSWORD = "Demo2026!";

/** Données de démonstration : uniquement pour le poste local (PGlite), jamais en production. */
export async function seedDemo(db: DB) {
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.users);
  if (count > 0) return;
  const pw = await hashPassword(DEMO_PASSWORD);
  const mk = (email: string, fullName: string, role: string, extra: Partial<typeof schema.users.$inferInsert> = {}) => ({
    email,
    fullName,
    role,
    passwordHash: pw,
    phone: "+221 70 000 00 00",
    ...extra,
  });
  const users = await db
    .insert(schema.users)
    .values([
      mk("admin@demo.sentrajet.sn", "Awa Diop (démo)", "super_admin"),
      mk("commercial@demo.sentrajet.sn", "Moussa Fall (démo)", "commercial"),
      mk("flotte@demo.sentrajet.sn", "Ibrahima Ndiaye (démo)", "flotte"),
      mk("finance@demo.sentrajet.sn", "Fatou Sarr (démo)", "financier"),
      mk("client@demo.sentrajet.sn", "Cheikh Ba (démo)", "client"),
      mk("entreprise@demo.sentrajet.sn", "Aminata Sow (démo)", "client", { accountType: "entreprise", companyName: "Société Démo SARL", jobTitle: "Responsable logistique" }),
      mk("proprietaire@demo.sentrajet.sn", "Ousmane Diallo (démo)", "proprietaire"),
      mk("chauffeur@demo.sentrajet.sn", "Mamadou Gueye (démo)", "chauffeur"),
      mk("rh@demo.sentrajet.sn", "Aïssatou Ka (démo)", "rh"),
      mk("mecanicien@demo.sentrajet.sn", "Babacar Sène (démo)", "mecanicien"),
    ])
    .returning();
  const byEmail = (e: string) => users.find((u) => u.email === e)!;
  const client = byEmail("client@demo.sentrajet.sn");
  const corp = byEmail("entreprise@demo.sentrajet.sn");
  const ownerUser = byEmail("proprietaire@demo.sentrajet.sn");
  const driverUser = byEmail("chauffeur@demo.sentrajet.sn");
  const admin = byEmail("admin@demo.sentrajet.sn");

  const [c1, c2] = await db
    .insert(schema.customers)
    .values([
      { userId: client.id, fullName: client.fullName, email: client.email, phone: client.phone, type: "particulier", source: "espace_client" },
      { userId: corp.id, fullName: corp.fullName, email: corp.email, phone: corp.phone, type: "entreprise", companyName: corp.companyName, source: "espace_client" },
    ])
    .returning();

  const vehicles = await db.select().from(schema.vehicles);
  const hilux = vehicles.find((v) => v.slug === "toyota-hilux")!;
  const hiace = vehicles.find((v) => v.slug === "toyota-hiace")!;
  const year = new Date().getFullYear();
  const day = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);

  const reqs = await db
    .insert(schema.requests)
    .values([
      {
        reference: `STP-${year}-00001`,
        kind: "reservation",
        serviceType: "location_chauffeur",
        vehicleId: vehicles.find((v) => v.slug === "ford-fusion")!.id,
        startDate: day(3),
        startTime: "08:00",
        endDate: day(3),
        endTime: "18:00",
        pickup: "Aéroport AIBD",
        destination: "Plateau, Dakar",
        passengers: 2,
        withDriver: true,
        contactName: client.fullName,
        email: client.email,
        phone: client.phone!,
        customerId: c1.id,
        userId: client.id,
        status: "nouvelle",
      },
      {
        reference: `STP-${year}-00002`,
        kind: "devis",
        serviceType: "groupes",
        vehicleId: hiace.id,
        startDate: day(10),
        startTime: "07:30",
        pickup: "Almadies, Dakar",
        destination: "Centre international de conférences, Diamniadio",
        passengers: 14,
        duration: "3 jours",
        withDriver: true,
        details: "Navette quotidienne pour un séminaire.",
        contactName: corp.fullName,
        email: corp.email,
        phone: corp.phone!,
        accountType: "entreprise",
        companyName: corp.companyName,
        customerId: c2.id,
        userId: corp.id,
        status: "devis_envoye",
      },
      {
        reference: `STP-${year}-00003`,
        kind: "reservation",
        serviceType: "mission_terrain",
        vehicleId: hilux.id,
        startDate: day(-5),
        endDate: day(-2),
        pickup: "Dakar",
        destination: "Kédougou",
        passengers: 3,
        withDriver: true,
        contactName: corp.fullName,
        email: corp.email,
        phone: corp.phone!,
        accountType: "entreprise",
        companyName: corp.companyName,
        customerId: c2.id,
        userId: corp.id,
        status: "terminee",
      },
    ])
    .returning();
  await db.insert(schema.requestHistory).values(
    reqs.flatMap((r) => [
      { requestId: r.id, fromStatus: null, toStatus: "nouvelle", note: "Demande créée (données de démonstration)" },
      ...(r.status !== "nouvelle" ? [{ requestId: r.id, fromStatus: "nouvelle", toStatus: r.status, byUserId: admin.id }] : []),
    ]),
  );
  await db.insert(schema.counters).values({ key: "request", year, value: 3 });

  const items = [{ label: "Minibus avec chauffeur — 3 jours (démo)", quantity: 3, unitPrice: 100000 }];
  await db
    .insert(schema.quotes)
    .values({
      number: `DEV-${year}-00001`,
      requestId: reqs[1].id,
      customerId: c2.id,
      status: "envoye",
      items,
      subtotal: 300000,
      taxRate: 18,
      taxAmount: 54000,
      total: 354000,
      validUntil: day(15),
      sentAt: new Date(),
      createdBy: admin.id,
    });
  await db.insert(schema.counters).values({ key: "quote", year, value: 1 });

  const [inv] = await db
    .insert(schema.invoices)
    .values({
      number: `FAC-${year}-00001`,
      customerId: c2.id,
      requestId: reqs[2].id,
      status: "partielle",
      shareToken: randomBytes(24).toString("base64url"),
      items: [{ label: "Mission terrain Dakar – Kédougou, pick-up avec chauffeur (démo)", quantity: 4, unitPrice: 75000 }],
      subtotal: 300000,
      taxRate: 18,
      taxAmount: 54000,
      total: 354000,
      amountPaid: 200000,
      issuedAt: day(-2),
      dueAt: day(28),
      createdBy: admin.id,
    })
    .returning();
  await db.insert(schema.counters).values({ key: "invoice", year, value: 1 });
  await db.insert(schema.payments).values({ invoiceId: inv.id, amount: 200000, method: "wave", paidAt: day(-1), direction: "encaissement", createdBy: admin.id });
  await db.insert(schema.expenses).values([
    { category: "carburant", vehicleId: hilux.id, label: "Carburant mission Kédougou (démo)", amountHt: 85000, taxAmount: 0, amountTtc: 85000, spentAt: day(-4), paymentMethod: "wave", paymentReference: "DEMO-WAVE-0001", status: "validee" },
    { category: "peage", vehicleId: hilux.id, label: "Péage autoroute (démo)", amountHt: 6000, taxAmount: 0, amountTtc: 6000, spentAt: day(-5), status: "sans_justificatif" },
  ]);

  const [dirDept, expDept, comDept, finDept] = await db
    .insert(schema.departments)
    .values([{ name: "Direction", code: "DIR" }, { name: "Exploitation et flotte", code: "EXP" }, { name: "Commercial", code: "COM" }, { name: "Finances et RH", code: "FIN" }])
    .returning();
  const emp = async (matricule: string, u: (typeof users)[number] | null, data: Partial<typeof schema.employees.$inferInsert> & { fullName: string }) =>
    (await db.insert(schema.employees).values({ matricule, userId: u?.id ?? null, phone: u?.phone ?? null, email: u?.email ?? null, hireDate: day(-200), ...data }).returning())[0];
  const eDir = await emp("SJP-0001", admin, { fullName: admin.fullName, position: "direction", jobTitle: "Directrice générale (démo)", departmentId: dirDept.id });
  const eFlotte = await emp("SJP-0002", byEmail("flotte@demo.sentrajet.sn"), { fullName: "Ibrahima Ndiaye (démo)", position: "gestionnaire_flotte", departmentId: expDept.id, managerId: eDir.id, baseSalary: 350000 });
  await emp("SJP-0003", byEmail("commercial@demo.sentrajet.sn"), { fullName: "Moussa Fall (démo)", position: "commercial", departmentId: comDept.id, managerId: eDir.id, baseSalary: 300000, allowances: 50000 });
  const eFin = await emp("SJP-0004", byEmail("finance@demo.sentrajet.sn"), { fullName: "Fatou Sarr (démo)", position: "comptable", departmentId: finDept.id, managerId: eDir.id, baseSalary: 320000 });
  await emp("SJP-0005", byEmail("rh@demo.sentrajet.sn"), { fullName: "Aïssatou Ka (démo)", position: "rh", departmentId: finDept.id, managerId: eFin.id, baseSalary: 280000 });
  await emp("SJP-0006", byEmail("mecanicien@demo.sentrajet.sn"), { fullName: "Babacar Sène (démo)", position: "mecanicien", departmentId: expDept.id, managerId: eFlotte.id, baseSalary: 200000, employmentType: "cdd", endDate: day(25) });
  const eDriver = await emp("SJP-0007", driverUser, { fullName: driverUser.fullName, position: "chauffeur", jobTitle: "Chauffeur grand tourisme", departmentId: expDept.id, managerId: eFlotte.id, baseSalary: 180000, allowances: 30000 });
  await db.update(schema.departments).set({ headEmployeeId: eDir.id }).where(sql`${schema.departments.id} = ${dirDept.id}`);
  await db.update(schema.departments).set({ headEmployeeId: eFlotte.id }).where(sql`${schema.departments.id} = ${expDept.id}`);
  await db.update(schema.departments).set({ headEmployeeId: eFin.id }).where(sql`${schema.departments.id} = ${finDept.id}`);
  await db.insert(schema.counters).values({ key: "employee", year: 0, value: 7 }).onConflictDoNothing();

  const [driver] = await db
    .insert(schema.drivers)
    .values({ employeeId: eDriver.id, userId: driverUser.id, fullName: driverUser.fullName, phone: driverUser.phone, email: driverUser.email, licenseNumber: "DEMO-0001", licenseExpiry: day(400), languages: "Français, Wolof" })
    .returning();
  await db.insert(schema.missions).values({
    reference: `MIS-${year}-00001`,
    requestId: reqs[2].id,
    customerId: c2.id,
    vehicleId: hilux.id,
    driverId: driver.id,
    startAt: new Date(day(-5)),
    endAt: new Date(day(-2)),
    pickup: "Dakar",
    destination: "Kédougou",
    status: "terminee",
  });
  const flotteUser = byEmail("flotte@demo.sentrajet.sn");
  const [sl1, sl2] = await db
    .insert(schema.missions)
    .values([
      { reference: `MIS-${year}-00002`, kind: "voyage_commercial", vehicleId: hiace.id, driverId: driver.id, startAt: new Date(`${day(-8)}T07:00:00Z`), pickup: "Dakar", destination: "Saint-Louis", status: "terminee", mileageStart: 41200, mileageEnd: 41470, passengers: 14, closedAt: new Date(`${day(-8)}T18:00:00Z`), closedBy: flotteUser.id, closingReport: "Trajet sans incident (démo)." },
      { reference: `MIS-${year}-00003`, kind: "voyage_commercial", vehicleId: hiace.id, driverId: driver.id, startAt: new Date(`${day(0)}T07:00:00Z`), pickup: "Dakar", destination: "Saint-Louis", status: "en_cours", mileageStart: 41470, passengers: 12 },
    ])
    .returning();
  await db.insert(schema.missionRevenues).values([
    { missionId: sl1.id, kind: "places", quantity: 14, unitPrice: 6000, amount: 84000, collectedBy: driverUser.fullName, receivedAt: new Date(`${day(-8)}T07:00:00Z`) },
    { missionId: sl1.id, kind: "bagages", quantity: 4, unitPrice: 1000, amount: 4000, collectedBy: driverUser.fullName, receivedAt: new Date(`${day(-8)}T07:05:00Z`) },
    { missionId: sl1.id, kind: "colis", quantity: 3, unitPrice: 2500, amount: 7500, paymentMethod: "wave", paymentReference: "DEMO-WAVE-COL", collectedBy: driverUser.fullName, receivedAt: new Date(`${day(-8)}T07:10:00Z`) },
    { missionId: sl2.id, kind: "places", quantity: 12, unitPrice: 6000, amount: 72000, collectedBy: driverUser.fullName },
  ]);
  await db.insert(schema.expenses).values([
    { missionId: sl1.id, vehicleId: hiace.id, category: "carburant", label: "Gasoil Dakar → Saint-Louis (démo)", amountHt: 30000, amountTtc: 30000, spentAt: day(-8), paidBy: driverUser.fullName, paymentMethod: "wave", paymentReference: "DEMO-WAVE-GO", status: "validee" },
    { missionId: sl1.id, vehicleId: hiace.id, category: "commission_coxeur", label: "Commission coxeur gare des Baux maraîchers (démo)", amountHt: 7000, amountTtc: 7000, spentAt: day(-8), paidBy: driverUser.fullName, paymentMethod: "especes", status: "sans_justificatif", notes: "Déclarée sans justificatif : le coxeur ne délivre pas de reçu." },
    { missionId: sl1.id, vehicleId: hiace.id, category: "bon_de_gare", label: "Bon de gare (démo)", amountHt: 1000, amountTtc: 1000, spentAt: day(-8), paidBy: driverUser.fullName, paymentMethod: "especes", status: "sans_justificatif", notes: "Déclarée sans justificatif : ticket non remis." },
    { missionId: sl1.id, vehicleId: hiace.id, category: "peage", label: "Péage autoroute (démo)", amountHt: 2000, amountTtc: 2000, spentAt: day(-8), paidBy: driverUser.fullName, paymentMethod: "wave", paymentReference: "DEMO-WAVE-PEA", status: "validee" },
  ]);
  await db.update(schema.vehicles).set({ mileage: 41470 }).where(sql`${schema.vehicles.id} = ${hiace.id}`);
  await db.insert(schema.counters).values({ key: "mission", year, value: 3 });
  await db.insert(schema.parcels).values([
    { reference: `COL-${year}-00001`, missionId: sl2.id, senderPhone: "770000101", recipientName: "Fatou (démo)", recipientPhone: "770000102", pickupPoint: "Gare des Baux maraîchers", destinationCity: "Louga", destLat: 15.6144, destLng: -16.2286, description: "Carton de vêtements", pieces: 1, price: 2500, paymentStatus: "a_destination", status: "en_transit", createdBy: driverUser.id },
    { reference: `COL-${year}-00002`, missionId: sl2.id, senderPhone: "770000103", recipientPhone: "770000104", pickupPoint: "Gare des Baux maraîchers", destinationCity: "Saint-Louis", destinationDetail: "Sor, près du marché", destLat: 16.0326, destLng: -16.4818, description: "Sac de riz 25 kg", pieces: 1, price: 3000, paymentStatus: "paye", paymentMethod: "especes", intermediaryName: "Modou (démo)", intermediaryPhone: "770000105", intermediaryCommission: 500, status: "en_transit", createdBy: driverUser.id },
  ]);
  await db.insert(schema.counters).values({ key: "parcel", year, value: 2 });
  await db.insert(schema.maintenance).values([
    { vehicleId: hilux.id, type: "vidange", status: "planifie", scheduledDate: day(6), notes: "Après la mission Kédougou (démo)" },
    { vehicleId: hiace.id, type: "visite_technique", status: "planifie", scheduledDate: day(-1) },
  ]);

  const [owner] = await db
    .insert(schema.owners)
    .values({ userId: ownerUser.id, fullName: ownerUser.fullName, email: ownerUser.email, phone: ownerUser.phone, status: "en_revue" })
    .returning();
  const [sub] = await db
    .insert(schema.ownerSubmissions)
    .values({
      reference: `PRO-${year}-00001`,
      ownerId: owner.id,
      brand: "Toyota",
      model: "Land Cruiser Prado",
      year: 2019,
      mileage: 98000,
      condition: "Bon état général, entretien suivi (démo)",
      availability: "Disponible en semaine",
      status: "en_revue",
    })
    .returning();
  await db.insert(schema.submissionHistory).values([
    { submissionId: sub.id, toStatus: "soumis", note: "Soumission en ligne" },
    { submissionId: sub.id, fromStatus: "soumis", toStatus: "en_revue", byUserId: admin.id },
  ]);
  await db.insert(schema.counters).values({ key: "submission", year, value: 1 });

  await db.insert(schema.testimonials).values({
    authorName: "Client démo",
    content: "Témoignage de démonstration, visible uniquement en environnement local.",
    rating: 5,
    status: "en_attente",
  });
  await db.insert(schema.messages).values({
    name: "Visiteur démo",
    email: "visiteur@demo.sentrajet.sn",
    subject: "Disponibilité d'un minibus",
    body: "Bonjour, avez-vous un minibus disponible le mois prochain ? (démo)",
  });
}
