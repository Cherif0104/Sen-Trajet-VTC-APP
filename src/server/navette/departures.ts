import "server-only";
import { and, eq, gt, inArray, isNull, lt, ne, notInArray, or } from "drizzle-orm";
import { schema, type DB } from "../db";
import { nextReference } from "../core";
import { UserError } from "../admin/util";
import { assertNavetteWritable, loadNavetteSettings, lockDeparture, type Tx } from "./common";
import { takenSeats } from "./booking";
import { addDays, dakarInstant, isoWeekday } from "@/lib/navette";

/**
 * Crée les départs des horaires actifs sur une période, sans doublon (index unique ligne + sens + heure).
 * Les départs sont créés « planifiés » : ils ne s'ouvrent à la vente qu'avec un véhicule et une capacité.
 */
export async function generateDepartures(db: DB, input: { from: string; days: number; byUserId: string | null }) {
  assertNavetteWritable();
  if (input.days < 1 || input.days > 60) throw new UserError("Entre 1 et 60 jours.", { cause: "days" });
  const schedules = await db.select().from(schema.navSchedules).where(eq(schema.navSchedules.active, true));
  let created = 0;
  for (let i = 0; i < input.days; i++) {
    const serviceDate = addDays(input.from, i);
    const day = String(isoWeekday(serviceDate));
    for (const s of schedules) {
      if (!s.weekdays.includes(day)) continue;
      const departureAt = dakarInstant(serviceDate, s.departureTime);
      const inserted = await db.transaction(async (tx) => {
        const [exists] = await tx
          .select({ id: schema.navDepartures.id })
          .from(schema.navDepartures)
          .where(and(eq(schema.navDepartures.lineId, s.lineId), eq(schema.navDepartures.direction, s.direction), eq(schema.navDepartures.departureAt, departureAt)));
        if (exists) return 0;
        const reference = await nextReference(tx, "navette_departure");
        const rows = await tx
          .insert(schema.navDepartures)
          .values({ reference, lineId: s.lineId, direction: s.direction, scheduleId: s.id, serviceDate, departureAt, price: s.price, status: "planifie" })
          .onConflictDoNothing()
          .returning({ id: schema.navDepartures.id });
        return rows.length;
      });
      created += inserted;
    }
  }
  return created;
}

const LIVE_DEPARTURE = ["brouillon", "planifie", "ouvert", "complet", "embarquement", "en_cours"];

/**
 * Vérifie qu'un véhicule ou un chauffeur n'est pas déjà pris sur la fenêtre du trajet (durée
 * estimée + battement), ni par un autre départ navette, ni par une mission de location.
 */
async function assertNoConflict(tx: Tx, input: { departureId: string; departureAt: Date; vehicleId: string | null; driverId: string | null }) {
  const settings = await loadNavetteSettings(tx);
  const span = (settings.tripDurationMinutes + settings.turnaroundMinutes) * 60_000;
  const start = new Date(input.departureAt.getTime() - span);
  const end = new Date(input.departureAt.getTime() + span);
  const checks: { col: "vehicleId" | "driverId"; id: string | null; label: string }[] = [
    { col: "vehicleId", id: input.vehicleId, label: "Ce véhicule" },
    { col: "driverId", id: input.driverId, label: "Ce chauffeur" },
  ];
  for (const c of checks) {
    if (!c.id) continue;
    const [other] = await tx
      .select({ reference: schema.navDepartures.reference, at: schema.navDepartures.departureAt })
      .from(schema.navDepartures)
      .where(
        and(
          eq(schema.navDepartures[c.col], c.id),
          ne(schema.navDepartures.id, input.departureId),
          inArray(schema.navDepartures.status, LIVE_DEPARTURE),
          gt(schema.navDepartures.departureAt, start),
          lt(schema.navDepartures.departureAt, end),
        ),
      )
      .limit(1);
    if (other) throw new UserError(`${c.label} est déjà affecté au départ ${other.reference}, trop proche pour enchaîner (trajet estimé ${settings.tripDurationMinutes} min + ${settings.turnaroundMinutes} min de battement).`, { cause: c.col });
    const tripEnd = new Date(input.departureAt.getTime() + settings.tripDurationMinutes * 60_000);
    const [mission] = await tx
      .select({ reference: schema.missions.reference })
      .from(schema.missions)
      .where(
        and(
          eq(schema.missions[c.col], c.id),
          notInArray(schema.missions.status, ["annulee", "terminee"]),
          lt(schema.missions.startAt, tripEnd),
          // Sans date de fin, une mission est supposée occuper le véhicule le jour de son début.
          or(gt(schema.missions.endAt, input.departureAt), and(isNull(schema.missions.endAt), gt(schema.missions.startAt, new Date(input.departureAt.getTime() - 86400_000)))),
        ),
      )
      .limit(1);
    if (mission) throw new UserError(`${c.label} est engagé sur la mission ${mission.reference} à ce moment-là.`, { cause: c.col });
  }
}

/** Affecte véhicule, chauffeur et capacité vendable (jamais au-delà de la capacité autorisée du véhicule). */
export async function assignDeparture(db: DB, input: { departureId: string; vehicleId: string | null; driverId: string | null; capacity: number | null; price?: number | null; byUserId: string }) {
  assertNavetteWritable();
  return db.transaction(async (tx) => {
    const d = await lockDeparture(tx, input.departureId);
    if (["termine", "annule", "en_cours"].includes(d.status)) throw new UserError("Ce départ ne peut plus être modifié.");
    let capacity = 0;
    if (input.vehicleId) {
      const [v] = await tx.select().from(schema.vehicles).where(eq(schema.vehicles.id, input.vehicleId)).for("update");
      if (!v) throw new UserError("Véhicule introuvable.", { cause: "vehicleId" });
      if (!v.authorizedCapacity) throw new UserError("Renseignez d'abord la capacité autorisée de ce véhicule (documents officiels).", { cause: "vehicleId" });
      capacity = input.capacity ?? v.authorizedCapacity;
      if (capacity < 1 || capacity > v.authorizedCapacity) throw new UserError(`La capacité vendable doit être comprise entre 1 et ${v.authorizedCapacity} (capacité autorisée du véhicule).`, { cause: "capacity" });
    }
    const taken = (await takenSeats(tx, [d.id])).get(d.id) ?? 0;
    if (capacity < taken) throw new UserError(`${taken} places sont déjà réservées : la capacité ne peut pas descendre en dessous.`, { cause: "capacity" });
    if (input.driverId) {
      const [drv] = await tx.select({ id: schema.drivers.id, status: schema.drivers.status }).from(schema.drivers).where(eq(schema.drivers.id, input.driverId));
      if (!drv || drv.status !== "actif") throw new UserError("Chauffeur introuvable ou inactif.", { cause: "driverId" });
    }
    await assertNoConflict(tx, { departureId: d.id, departureAt: d.departureAt, vehicleId: input.vehicleId, driverId: input.driverId });
    const price = input.price ?? d.price;
    if (price < 0) throw new UserError("Tarif invalide.", { cause: "price" });
    if (price !== d.price && taken > 0) throw new UserError("Des places sont déjà réservées : le tarif de ce départ ne peut plus changer.", { cause: "price" });
    let status = d.status;
    if (!input.vehicleId && (status === "ouvert" || status === "complet")) status = "planifie";
    await tx
      .update(schema.navDepartures)
      .set({ vehicleId: input.vehicleId, driverId: input.driverId, capacity, price, status, updatedAt: new Date() })
      .where(eq(schema.navDepartures.id, d.id));
  });
}

/** Ouvre un départ à la réservation : véhicule, chauffeur et capacité obligatoires, départ futur. */
export async function openDeparture(db: DB, input: { departureId: string; now?: Date }) {
  assertNavetteWritable();
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const d = await lockDeparture(tx, input.departureId);
    if (!["brouillon", "planifie"].includes(d.status)) throw new UserError("Ce départ est déjà ouvert ou terminé.");
    if (!d.vehicleId || d.capacity < 1) throw new UserError("Affectez d'abord un véhicule et sa capacité.");
    if (!d.driverId) throw new UserError("Affectez d'abord un chauffeur.");
    if (d.departureAt <= now) throw new UserError("Ce départ est passé.");
    await tx.update(schema.navDepartures).set({ status: "ouvert", updatedAt: now }).where(eq(schema.navDepartures.id, d.id));
  });
}

/**
 * Annule un départ : réservations annulées, billets révoqués. Les réservations payées sont
 * signalées « remboursement à traiter » dans leur historique (aucun remboursement automatique).
 */
export async function cancelDeparture(db: DB, input: { departureId: string; byUserId: string; reason: string; now?: Date }) {
  assertNavetteWritable();
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const d = await lockDeparture(tx, input.departureId);
    if (["termine", "annule", "en_cours"].includes(d.status)) throw new UserError("Ce départ ne peut plus être annulé.");
    const bookings = await tx
      .update(schema.navBookings)
      .set({ status: "annulee", cancelledAt: now, updatedAt: now })
      .where(and(eq(schema.navBookings.departureId, d.id), inArray(schema.navBookings.status, ["en_attente_paiement", "confirmee"])))
      .returning({ id: schema.navBookings.id, userId: schema.navBookings.userId, reference: schema.navBookings.reference, confirmedAt: schema.navBookings.confirmedAt });
    await tx.update(schema.navBookingSeats).set({ status: "libere" }).where(and(eq(schema.navBookingSeats.departureId, d.id), inArray(schema.navBookingSeats.status, ["verrouille", "confirme"])));
    await tx.update(schema.navTickets).set({ status: "annule", revokedAt: now }).where(and(eq(schema.navTickets.departureId, d.id), eq(schema.navTickets.status, "valide")));
    if (bookings.length)
      await tx.insert(schema.navBookingHistory).values(
        bookings.map((b) => ({
          bookingId: b.id,
          fromStatus: b.confirmedAt ? "confirmee" : "en_attente_paiement",
          toStatus: "annulee",
          byUserId: input.byUserId,
          note: `Départ annulé : ${input.reason}${b.confirmedAt ? " — remboursement à traiter par un agent." : ""}`,
        })),
      );
    await tx.update(schema.navDepartures).set({ status: "annule", notes: input.reason, updatedAt: now }).where(eq(schema.navDepartures.id, d.id));
    return bookings;
  });
}
