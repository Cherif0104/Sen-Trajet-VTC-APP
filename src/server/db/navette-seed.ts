import { and, eq, sql } from "drizzle-orm";
import * as schema from "./schema";
import type { DB } from "./index";
import { hashPassword } from "../password";
import { DEMO_PASSWORD } from "./seed";
import { addDays, dakarInstant, NAVETTE_DEFAULTS } from "../../lib/navette";

/** PIN du voyageur de test (hors production uniquement). */
export const TEST_TRAVELLER = { phone: "+221700000101", display: "70 000 01 01", pin: "2468", fullName: "Client Test Navette" };

/** Arrêts du cahier des charges (§13.2 et §13.3), libellés repris tels quels ; heures de passage à valider (Q4). */
const ROUTE = {
  aller: [
    "Hersent — Station Vert-Blanc / Station Seringue",
    "Rond-point Champ de Courses",
    "Mairie / Place de France",
    "Auchan",
    "Stade L.S. Senghor — Péage",
    "Croisement Cambérène",
    "Patte d'Oie",
    "Bretelle de Colobane",
    "Place de l'Indépendance",
  ],
  retour: [
    "Place de l'Indépendance",
    "Patte d'Oie",
    "Croisement Cambérène",
    "Bountou Pikine",
    "Thiaroye",
    "Sedima",
    "Stade L.S. Senghor",
    "Auchan",
    "Place de France",
    "Hersent",
  ],
} as const;

/**
 * Données de test de la navette, jamais chargées en production : ligne et arrêts du cahier,
 * horaires de référence, véhicule FICTIF (capacité fictive), comptes de test, départs sur 7 jours.
 */
export async function seedNavetteTest(db: DB) {
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.navLines);
  if (count > 0) return;

  const [line] = await db
    .insert(schema.navLines)
    .values({ code: "THIES-DAKAR", name: "Navette Thiès ↔ Dakar", outboundLabel: "Thiès → Dakar", returnLabel: "Dakar → Thiès" })
    .returning();
  const names = [...new Set([...ROUTE.aller, ...ROUTE.retour])];
  const stops = await db
    .insert(schema.navStops)
    .values(names.map((name) => ({ name, zone: /Hersent|Champ de Courses|Place de France|Mairie/.test(name) ? "Thiès" : "Dakar et banlieue" })))
    .returning();
  const idOf = (name: string) => stops.find((s) => s.name === name)!.id;
  for (const direction of ["aller", "retour"] as const) {
    const list = ROUTE[direction];
    await db.insert(schema.navLineStops).values(
      list.map((name, i) => ({ lineId: line.id, direction, stopId: idOf(name), position: i + 1, pickup: i < list.length - 1, dropoff: i > 0 })),
    );
  }
  const schedules = await db
    .insert(schema.navSchedules)
    .values([
      { lineId: line.id, direction: "aller", departureTime: NAVETTE_DEFAULTS.referenceTimes.aller, price: NAVETTE_DEFAULTS.defaultPrice },
      { lineId: line.id, direction: "retour", departureTime: NAVETTE_DEFAULTS.referenceTimes.retour, price: NAVETTE_DEFAULTS.defaultPrice },
    ])
    .returning();

  const [vehicle] = await db
    .insert(schema.vehicles)
    .values({
      slug: "vehicule-test-navette-fictif",
      brand: "Véhicule de test",
      model: "(fictif)",
      plate: "TEST-0000",
      seats: 14,
      authorizedCapacity: 14,
      capacitySource: "Valeur FICTIVE de test : à remplacer par la capacité de la carte grise ou de l'homologation.",
      withDriver: "sur_demande",
      commercialStatus: "sur_demande",
      technicalStatus: "operationnel",
      publicationStatus: "brouillon",
    })
    .returning();

  const pw = await hashPassword(DEMO_PASSWORD);
  const staff = [
    { email: "admin.navette@demo.sentrajet.sn", fullName: "Admin Navette Test", role: "navette_admin" },
    { email: "agent.navette@demo.sentrajet.sn", fullName: "Agent Navette Test", role: "navette_agent" },
    { email: "exploitation.navette@demo.sentrajet.sn", fullName: "Exploitation Navette Test", role: "navette_exploitation" },
    { email: "commercial.navette@demo.sentrajet.sn", fullName: "Commercial Navette Test", role: "navette_commercial" },
  ];
  await db
    .insert(schema.users)
    .values(staff.map((s) => ({ ...s, passwordHash: pw, phone: "+221 70 000 00 00" })))
    .onConflictDoNothing();
  const [traveller] = await db
    .insert(schema.users)
    .values({
      email: `tel.${TEST_TRAVELLER.phone.slice(1)}@navette.invalid`,
      passwordHash: pw,
      fullName: TEST_TRAVELLER.fullName,
      phone: "+221 70 000 01 01",
      phoneE164: TEST_TRAVELLER.phone,
      pinHash: await hashPassword(TEST_TRAVELLER.pin),
      role: "client",
    })
    .onConflictDoNothing()
    .returning();
  if (traveller)
    await db.insert(schema.customers).values({ userId: traveller.id, fullName: TEST_TRAVELLER.fullName, phone: "+221 70 000 01 01", type: "particulier", source: "navette" });

  const [chauffeur] = await db
    .select({ id: schema.drivers.id })
    .from(schema.drivers)
    .innerJoin(schema.users, eq(schema.users.id, schema.drivers.userId))
    .where(and(eq(schema.users.email, "chauffeur@demo.sentrajet.sn")));

  const today = new Date().toISOString().slice(0, 10);
  const now = Date.now();
  for (let i = 0; i < 7; i++) {
    const serviceDate = addDays(today, i);
    for (const s of schedules) {
      const departureAt = dakarInstant(serviceDate, s.departureTime);
      const year = departureAt.getUTCFullYear();
      const [ctr] = await db
        .insert(schema.counters)
        .values({ key: "navette_departure", year, value: 1 })
        .onConflictDoUpdate({ target: [schema.counters.key, schema.counters.year], set: { value: sql`${schema.counters.value} + 1` } })
        .returning({ value: schema.counters.value });
      await db.insert(schema.navDepartures).values({
        reference: `DEP-${year}-${String(ctr.value).padStart(5, "0")}`,
        lineId: line.id,
        direction: s.direction,
        scheduleId: s.id,
        serviceDate,
        departureAt,
        vehicleId: vehicle.id,
        driverId: chauffeur?.id ?? null,
        capacity: 14,
        price: s.price,
        status: departureAt.getTime() > now && chauffeur ? "ouvert" : "planifie",
      });
    }
  }
}
