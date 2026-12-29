import "server-only";
import { randomInt } from "node:crypto";
import { and, asc, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import { schema, type DB } from "../db";
import { nextReference } from "../core";
import { UserError } from "../admin/util";
import { assertNavetteWritable, loadNavetteSettings, lockDeparture, type Conn, type Tx } from "./common";
import { BOOKABLE_DEPARTURE_STATUSES, type ReconciliationMethod, RECONCILIATION_METHODS, fday, ftime } from "@/lib/navette";

const ACTIVE_SEAT = ["verrouille", "confirme"] as const;

/** Places occupées par départ : confirmées, ou verrouillées dont le délai de paiement court encore. */
export async function takenSeats(conn: Conn, departureIds: string[], now = new Date()): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!departureIds.length) return out;
  const rows = await conn
    .select({ departureId: schema.navBookingSeats.departureId, n: sql<number>`count(*)::int` })
    .from(schema.navBookingSeats)
    .where(
      and(
        inArray(schema.navBookingSeats.departureId, departureIds),
        or(eq(schema.navBookingSeats.status, "confirme"), and(eq(schema.navBookingSeats.status, "verrouille"), gt(schema.navBookingSeats.holdExpiresAt, now))),
      ),
    )
    .groupBy(schema.navBookingSeats.departureId);
  for (const r of rows) out.set(r.departureId, Number(r.n));
  return out;
}

async function history(tx: Conn, bookingId: string, fromStatus: string | null, toStatus: string, byUserId: string | null, note?: string) {
  await tx.insert(schema.navBookingHistory).values({ bookingId, fromStatus, toStatus, byUserId, note: note ?? null });
}

/**
 * Libère les places dont le délai de paiement est dépassé. Appelée à l'intérieur de la transaction
 * qui verrouille le départ : aucune tâche planifiée n'est nécessaire pour que les places reviennent.
 */
export async function releaseExpiredHolds(tx: Conn, departureId: string, now = new Date()): Promise<number> {
  const expired = await tx
    .update(schema.navBookings)
    .set({ status: "expiree", updatedAt: now })
    .where(and(eq(schema.navBookings.departureId, departureId), eq(schema.navBookings.status, "en_attente_paiement"), lt(schema.navBookings.holdExpiresAt, now)))
    .returning({ id: schema.navBookings.id });
  if (!expired.length) return 0;
  const ids = expired.map((b) => b.id);
  await tx.update(schema.navBookingSeats).set({ status: "libere" }).where(and(inArray(schema.navBookingSeats.bookingId, ids), eq(schema.navBookingSeats.status, "verrouille")));
  await tx.insert(schema.navBookingHistory).values(ids.map((bookingId) => ({ bookingId, fromStatus: "en_attente_paiement", toStatus: "expiree", note: "Délai de paiement dépassé : places libérées." })));
  await tx.update(schema.navPaymentTransactions).set({ status: "annule", updatedAt: now }).where(and(inArray(schema.navPaymentTransactions.bookingId, ids), eq(schema.navPaymentTransactions.status, "en_attente")));
  return ids.length;
}

async function freeSeatNumbers(tx: Tx, departureId: string, capacity: number): Promise<number[]> {
  const used = await tx
    .select({ n: schema.navBookingSeats.seatNumber })
    .from(schema.navBookingSeats)
    .where(and(eq(schema.navBookingSeats.departureId, departureId), inArray(schema.navBookingSeats.status, [...ACTIVE_SEAT])));
  const taken = new Set(used.map((u) => u.n));
  const free: number[] = [];
  for (let i = 1; i <= capacity; i++) if (!taken.has(i)) free.push(i);
  return free;
}

/** Met à jour « complet » / « ouvert » selon les places restantes. */
async function syncFullStatus(tx: Tx, departure: { id: string; status: string; capacity: number }) {
  if (departure.status !== "ouvert" && departure.status !== "complet") return;
  const free = await freeSeatNumbers(tx, departure.id, departure.capacity);
  const next = free.length === 0 ? "complet" : "ouvert";
  if (next !== departure.status) await tx.update(schema.navDepartures).set({ status: next, updatedAt: new Date() }).where(eq(schema.navDepartures.id, departure.id));
}

export async function assertStopsOnRoute(conn: Conn, lineId: string, direction: string, boardStopId: string, alightStopId: string) {
  const stops = await conn
    .select()
    .from(schema.navLineStops)
    .where(and(eq(schema.navLineStops.lineId, lineId), eq(schema.navLineStops.direction, direction), inArray(schema.navLineStops.stopId, [boardStopId, alightStopId])));
  const board = stops.find((s) => s.stopId === boardStopId);
  const alight = stops.find((s) => s.stopId === alightStopId);
  if (!board || !board.pickup) throw new UserError("Cet arrêt de montée n'est pas desservi dans ce sens.", { cause: "boardStopId" });
  if (!alight || !alight.dropoff) throw new UserError("Cet arrêt de descente n'est pas desservi dans ce sens.", { cause: "alightStopId" });
  if (board.position >= alight.position) throw new UserError("L'arrêt de descente doit se trouver après l'arrêt de montée.", { cause: "alightStopId" });
}

export type HoldInput = {
  departureId: string;
  boardStopId: string;
  alightStopId: string;
  seats: number;
  passengerName: string;
  passengerPhone: string | null;
  /** Compte du voyageur (vide si un agent réserve pour une personne sans compte). */
  userId: string | null;
  customerId?: string | null;
  /** Auteur de la réservation : le voyageur lui-même ou l'agent. */
  createdBy: string;
  idempotencyKey: string;
  now?: Date;
};

/**
 * Bloque des places en attendant le paiement. Le départ est verrouillé (SELECT … FOR UPDATE) :
 * deux réservations simultanées sont traitées l'une après l'autre, et l'index unique partiel sur
 * (départ, siège) empêche toute double attribution même en cas d'erreur de logique.
 */
export async function holdSeats(db: DB, input: HoldInput) {
  assertNavetteWritable();
  const now = input.now ?? new Date();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(input.idempotencyKey)) throw new UserError("Formulaire expiré : rechargez la page.");
  return db.transaction(async (tx) => {
    const settings = await loadNavetteSettings(tx);
    const departure = await lockDeparture(tx, input.departureId);
    const [existing] = await tx
      .select()
      .from(schema.navBookings)
      .where(and(eq(schema.navBookings.createdBy, input.createdBy), eq(schema.navBookings.idempotencyKey, input.idempotencyKey)));
    if (existing) return { booking: existing, created: false };

    if (!Number.isInteger(input.seats) || input.seats < 1) throw new UserError("Choisissez au moins une place.", { cause: "seats" });
    if (input.seats > settings.maxSeatsPerBooking) throw new UserError(`${settings.maxSeatsPerBooking} places au maximum par réservation.`, { cause: "seats" });
    if (!(BOOKABLE_DEPARTURE_STATUSES as readonly string[]).includes(departure.status) && departure.status !== "complet")
      throw new UserError("Ce départ n'est pas ouvert à la réservation.");
    if (!departure.vehicleId || departure.capacity < 1) throw new UserError("Ce départ n'a pas encore de véhicule : réservation impossible.");
    const cutoff = new Date(departure.departureAt.getTime() - settings.bookingCutoffMinutes * 60_000);
    if (now >= cutoff) throw new UserError(`La réservation ferme ${settings.bookingCutoffMinutes} minutes avant le départ.`);
    await assertStopsOnRoute(tx, departure.lineId, departure.direction, input.boardStopId, input.alightStopId);

    await releaseExpiredHolds(tx, departure.id, now);
    const free = await freeSeatNumbers(tx, departure.id, departure.capacity);
    if (free.length < input.seats)
      throw new UserError(free.length ? `Il ne reste que ${free.length} place${free.length > 1 ? "s" : ""} sur ce départ.` : "Ce départ est complet.", { cause: "seats" });

    const holdExpiresAt = new Date(Math.min(now.getTime() + settings.holdMinutes * 60_000, cutoff.getTime()));
    const reference = await nextReference(tx, "navette_booking");
    const [booking] = await tx
      .insert(schema.navBookings)
      .values({
        reference,
        userId: input.userId,
        customerId: input.customerId ?? null,
        departureId: departure.id,
        boardStopId: input.boardStopId,
        alightStopId: input.alightStopId,
        seats: input.seats,
        unitPrice: departure.price,
        total: departure.price * input.seats,
        passengerName: input.passengerName,
        passengerPhone: input.passengerPhone,
        status: "en_attente_paiement",
        holdExpiresAt,
        idempotencyKey: input.idempotencyKey,
        createdBy: input.createdBy,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    await tx.insert(schema.navBookingSeats).values(free.slice(0, input.seats).map((seatNumber) => ({ departureId: departure.id, bookingId: booking.id, seatNumber, status: "verrouille", holdExpiresAt })));
    await history(tx, booking.id, null, "en_attente_paiement", input.createdBy, `Places bloquées jusqu'à ${fday(holdExpiresAt)} à ${ftime(holdExpiresAt)} (heure de Dakar).`);
    await syncFullStatus(tx, departure);
    return { booking, created: true };
  });
}

/** Annule une réservation. Un client n'annule lui-même qu'une réservation non payée (Q9). */
export async function cancelBooking(db: DB, input: { bookingId: string; byUserId: string; asClient: boolean; reason?: string | null; now?: Date }) {
  assertNavetteWritable();
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const [b0] = await tx.select().from(schema.navBookings).where(eq(schema.navBookings.id, input.bookingId));
    if (!b0) throw new UserError("Réservation introuvable.");
    const departure = await lockDeparture(tx, b0.departureId);
    const [b] = await tx.select().from(schema.navBookings).where(eq(schema.navBookings.id, input.bookingId)).for("update");
    if (input.asClient) {
      if (b.userId !== input.byUserId) throw new UserError("Réservation introuvable.");
      if (b.status !== "en_attente_paiement") throw new UserError("Une réservation payée s'annule auprès de l'assistance SEN TRAJET.");
      const settings = await loadNavetteSettings(tx);
      if (departure.departureAt.getTime() - now.getTime() < settings.clientCancelUntilMinutes * 60_000)
        throw new UserError("Le délai d'annulation en ligne est dépassé : contactez l'assistance.");
    }
    if (!["en_attente_paiement", "confirmee"].includes(b.status)) throw new UserError("Cette réservation n'est plus active.");
    await tx.update(schema.navBookings).set({ status: "annulee", cancelledAt: now, updatedAt: now }).where(eq(schema.navBookings.id, b.id));
    await tx.update(schema.navBookingSeats).set({ status: "libere" }).where(and(eq(schema.navBookingSeats.bookingId, b.id), inArray(schema.navBookingSeats.status, [...ACTIVE_SEAT])));
    await tx.update(schema.navTickets).set({ status: "annule", revokedAt: now }).where(and(eq(schema.navTickets.bookingId, b.id), eq(schema.navTickets.status, "valide")));
    await tx.update(schema.navPaymentTransactions).set({ status: "annule", updatedAt: now }).where(and(eq(schema.navPaymentTransactions.bookingId, b.id), eq(schema.navPaymentTransactions.status, "en_attente")));
    const note = [input.reason, b.status === "confirmee" ? "Réservation payée : remboursement éventuel à traiter par un agent." : null].filter(Boolean).join(" ");
    await history(tx, b.id, b.status, "annulee", input.byUserId, note || undefined);
    await syncFullStatus(tx, departure);
    return { ...b, status: "annulee", wasPaid: b.status === "confirmee" };
  });
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const newTicketCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
export const normalizeTicketCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const displayTicketCode = (code: string) => `${code.slice(0, 3)}-${code.slice(3)}`;

export type ReconcileInput = {
  bookingId: string;
  byUserId: string;
  method: ReconciliationMethod;
  reference: string;
  amount: number;
  note?: string | null;
  now?: Date;
};

/**
 * Rapprochement administratif (§14.1) : un agent habilité constate la réception du paiement
 * et confirme la réservation. Trace : qui, quand, quel moyen, quelle référence, quel montant.
 * Émet un billet par place. Un retour navigateur ne confirme jamais rien.
 */
export async function confirmByReconciliation(db: DB, input: ReconcileInput) {
  assertNavetteWritable();
  const now = input.now ?? new Date();
  const reference = input.reference.trim();
  if (reference.length < 4) throw new UserError("Saisissez la référence de la transaction (au moins 4 caractères).", { cause: "reference" });
  if (!RECONCILIATION_METHODS.some((m) => m.value === input.method)) throw new UserError("Moyen de paiement inconnu.", { cause: "method" });
  return db.transaction(async (tx) => {
    const settings = await loadNavetteSettings(tx);
    if (!settings.reconciliationMethods.includes(input.method)) throw new UserError("Ce moyen de paiement n'est pas autorisé pour la navette (voir les paramètres).", { cause: "method" });
    const [b0] = await tx.select().from(schema.navBookings).where(eq(schema.navBookings.id, input.bookingId));
    if (!b0) throw new UserError("Réservation introuvable.");
    const departure = await lockDeparture(tx, b0.departureId);
    const [b] = await tx.select().from(schema.navBookings).where(eq(schema.navBookings.id, input.bookingId)).for("update");
    if (b.status === "confirmee") throw new UserError("Cette réservation est déjà confirmée.");
    if (!["en_attente_paiement", "expiree"].includes(b.status)) throw new UserError("Cette réservation n'est plus active : impossible de la confirmer.");
    if (!["ouvert", "complet", "embarquement"].includes(departure.status)) throw new UserError("Ce départ n'accepte plus de confirmation.");
    if (input.amount !== b.total) throw new UserError(`Le montant reçu doit être exactement ${b.total} FCFA pour cette réservation.`, { cause: "amount" });
    const [dup] = await tx
      .select({ id: schema.navPaymentTransactions.id })
      .from(schema.navPaymentTransactions)
      .where(and(eq(schema.navPaymentTransactions.method, input.method), eq(schema.navPaymentTransactions.externalReference, reference), eq(schema.navPaymentTransactions.status, "confirme")));
    if (dup) throw new UserError("Cette référence de transaction a déjà servi à confirmer une autre réservation.", { cause: "reference" });

    await releaseExpiredHolds(tx, departure.id, now);
    let seats = await tx
      .select()
      .from(schema.navBookingSeats)
      .where(and(eq(schema.navBookingSeats.bookingId, b.id), eq(schema.navBookingSeats.status, "verrouille")));
    if (seats.length < b.seats) {
      // Délai dépassé : on réattribue des places si le départ en a encore.
      const free = await freeSeatNumbers(tx, departure.id, departure.capacity);
      const missing = b.seats - seats.length;
      if (free.length < missing) throw new UserError("Le délai de paiement est dépassé et le départ n'a plus assez de places : proposez un autre départ ou un remboursement.");
      const added = await tx
        .insert(schema.navBookingSeats)
        .values(free.slice(0, missing).map((seatNumber) => ({ departureId: departure.id, bookingId: b.id, seatNumber, status: "verrouille" })))
        .returning();
      seats = [...seats, ...added];
    }
    await tx.update(schema.navBookingSeats).set({ status: "confirme", holdExpiresAt: null }).where(inArray(schema.navBookingSeats.id, seats.map((s) => s.id)));
    await tx.update(schema.navBookings).set({ status: "confirmee", confirmedAt: now, holdExpiresAt: null, updatedAt: now }).where(eq(schema.navBookings.id, b.id));
    const [transaction] = await tx
      .insert(schema.navPaymentTransactions)
      .values({
        bookingId: b.id,
        provider: "rapprochement",
        amount: input.amount,
        status: "confirme",
        idempotencyKey: `rapprochement:${input.method}:${reference}`,
        method: input.method,
        externalReference: reference,
        confirmedVia: "rapprochement_administratif",
        confirmedBy: input.byUserId,
        confirmedAt: now,
        note: input.note ?? null,
      })
      .returning();
    const tickets = await tx
      .insert(schema.navTickets)
      .values(seats.map((s) => ({ bookingId: b.id, departureId: departure.id, seatNumber: s.seatNumber, code: newTicketCode() })))
      .returning();
    await history(tx, b.id, b.status, "confirmee", input.byUserId, `Paiement constaté par rapprochement (${input.method}, réf. ${reference}).`);
    await syncFullStatus(tx, departure);
    return { booking: { ...b, status: "confirmee" }, transaction, tickets };
  });
}

/** Réservations d'un voyageur, les plus proches d'abord. */
export async function bookingsOfUser(conn: Conn, userId: string) {
  return conn
    .select({ booking: schema.navBookings, departure: schema.navDepartures })
    .from(schema.navBookings)
    .innerJoin(schema.navDepartures, eq(schema.navDepartures.id, schema.navBookings.departureId))
    .where(eq(schema.navBookings.userId, userId))
    .orderBy(asc(schema.navDepartures.departureAt));
}
