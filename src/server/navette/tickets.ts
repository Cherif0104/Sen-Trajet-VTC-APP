import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { schema, type DB } from "../db";
import { isProductionDeployment } from "../db/target";
import { UserError } from "../admin/util";
import { assertNavetteWritable, lockDeparture } from "./common";
import { normalizeTicketCode } from "./booking";
import { BOARDING_DEPARTURE_STATUSES, type ValidationResult } from "@/lib/navette";

const QR_PREFIX = "STN1";
/** Clé de test, utilisée uniquement hors production : un billet de test n'est jamais valable en production. */
const NON_PRODUCTION_SECRET = "sen-trajet-navette-cle-de-test-non-production";

function ticketSecret(): string {
  const s = process.env.NAVETTE_TICKET_SECRET;
  if (s && s.length >= 32) return s;
  if (isProductionDeployment()) throw new UserError("Billets indisponibles : la clé NAVETTE_TICKET_SECRET n'est pas configurée en production.");
  return NON_PRODUCTION_SECRET;
}

const sign = (ticketId: string) => createHmac("sha256", ticketSecret()).update(`${QR_PREFIX}.${ticketId}`).digest("base64url").slice(0, 32);

/** Contenu du QR : identifiant du billet + signature. Rien de personnel, rien de modifiable. */
export const ticketQrPayload = (ticketId: string) => `${QR_PREFIX}.${ticketId}.${sign(ticketId)}`;

/** Renvoie l'identifiant du billet si la signature est authentique, sinon null. */
export function verifyQrPayload(payload: string): string | null {
  const parts = payload.trim().split(".");
  if (parts.length !== 3 || parts[0] !== QR_PREFIX || !/^[0-9a-f-]{36}$/i.test(parts[1])) return null;
  const expected = Buffer.from(sign(parts[1]));
  const given = Buffer.from(parts[2]);
  return expected.length === given.length && timingSafeEqual(expected, given) ? parts[1] : null;
}

export type ValidationOutcome = {
  result: ValidationResult;
  passengerName?: string;
  seatNumber?: number;
  bookingReference?: string;
  boardStopId?: string;
  alightStopId?: string;
};

/**
 * Contrôle d'un billet par le chauffeur : QR scanné ou code saisi. Toujours vérifié par le serveur,
 * dans une transaction qui verrouille le départ ; le passage à « utilisé » est atomique
 * (UPDATE … WHERE statut = 'valide'), donc deux scans simultanés ne valident qu'une fois.
 */
export async function validateTicket(db: DB, input: { departureId: string; input: string; byUserId: string; now?: Date }): Promise<ValidationOutcome> {
  assertNavetteWritable();
  const now = input.now ?? new Date();
  const raw = input.input.trim();
  const method = raw.startsWith(`${QR_PREFIX}.`) ? "qr" : "code";
  return db.transaction(async (tx) => {
    const departure = await lockDeparture(tx, input.departureId);
    if (!(BOARDING_DEPARTURE_STATUSES as readonly string[]).includes(departure.status)) throw new UserError("Ce départ n'est pas en phase d'embarquement.");

    const record = async (result: ValidationResult, ticketId: string | null, extra: Omit<ValidationOutcome, "result"> = {}) => {
      await tx.insert(schema.navTicketValidations).values({ ticketId, departureId: departure.id, byUserId: input.byUserId, method, result, createdAt: now });
      return { result, ...extra };
    };

    let ticket: typeof schema.navTickets.$inferSelect | undefined;
    if (method === "qr") {
      const id = verifyQrPayload(raw);
      if (id) [ticket] = await tx.select().from(schema.navTickets).where(eq(schema.navTickets.id, id));
    } else {
      const code = normalizeTicketCode(raw);
      if (code.length === 6) [ticket] = await tx.select().from(schema.navTickets).where(eq(schema.navTickets.code, code));
      if (!ticket && /^NAV\d{4}\d{5}$/.test(code)) {
        // Référence de réservation saisie à la place du code billet.
        const reference = `NAV-${code.slice(3, 7)}-${code.slice(7)}`;
        const [b] = await tx.select().from(schema.navBookings).where(eq(schema.navBookings.reference, reference));
        if (b && b.departureId !== departure.id) return record("mauvais_depart", null, { bookingReference: b.reference, passengerName: b.passengerName });
        if (b && b.status === "en_attente_paiement") return record("non_confirme", null, { bookingReference: b.reference, passengerName: b.passengerName });
      }
    }
    if (!ticket) return record("inexistant", null);

    const [booking] = await tx.select().from(schema.navBookings).where(eq(schema.navBookings.id, ticket.bookingId));
    const info = {
      passengerName: booking.passengerName,
      seatNumber: ticket.seatNumber,
      bookingReference: booking.reference,
      boardStopId: booking.boardStopId,
      alightStopId: booking.alightStopId,
    };
    if (ticket.departureId !== departure.id) return record("mauvais_depart", ticket.id, info);
    if (ticket.status === "utilise") return record("deja_utilise", ticket.id, info);
    if (ticket.status !== "valide" || booking.status === "annulee") return record("annule", ticket.id, info);
    if (booking.status !== "confirmee") return record("non_confirme", ticket.id, info);

    const used = await tx
      .update(schema.navTickets)
      .set({ status: "utilise", usedAt: now, usedBy: input.byUserId })
      .where(and(eq(schema.navTickets.id, ticket.id), eq(schema.navTickets.status, "valide"), eq(schema.navTickets.departureId, departure.id)))
      .returning({ id: schema.navTickets.id });
    if (!used.length) return record("deja_utilise", ticket.id, info);
    if (departure.status === "ouvert" || departure.status === "complet")
      await tx.update(schema.navDepartures).set({ status: "embarquement", updatedAt: now }).where(eq(schema.navDepartures.id, departure.id));
    return record("valide", ticket.id, info);
  });
}

/** Départ effectif : le véhicule part, l'heure réelle est enregistrée. */
export async function startDeparture(db: DB, input: { departureId: string; byUserId: string; now?: Date }) {
  assertNavetteWritable();
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const d = await lockDeparture(tx, input.departureId);
    if (!["ouvert", "complet", "embarquement"].includes(d.status)) throw new UserError("Ce départ ne peut pas être lancé dans son état actuel.");
    await tx.update(schema.navDepartures).set({ status: "en_cours", actualDepartureAt: now, updatedAt: now }).where(eq(schema.navDepartures.id, d.id));
  });
}

/**
 * Clôture (§12.3) : les billets non scannés passent « absent », les réservations confirmées
 * « effectuée », les réservations jamais payées « expirée ». Le départ devient « terminé ».
 */
export async function closeDeparture(db: DB, input: { departureId: string; byUserId: string; notes?: string | null; now?: Date }) {
  assertNavetteWritable();
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const d = await lockDeparture(tx, input.departureId);
    if (!(BOARDING_DEPARTURE_STATUSES as readonly string[]).includes(d.status)) throw new UserError("Ce départ est déjà clôturé ou n'a pas été ouvert.");
    const absent = await tx
      .update(schema.navTickets)
      .set({ status: "absent" })
      .where(and(eq(schema.navTickets.departureId, d.id), eq(schema.navTickets.status, "valide")))
      .returning({ id: schema.navTickets.id });
    const boarded = await tx.$count(schema.navTickets, and(eq(schema.navTickets.departureId, d.id), eq(schema.navTickets.status, "utilise")));
    const done = await tx
      .update(schema.navBookings)
      .set({ status: "effectuee", updatedAt: now })
      .where(and(eq(schema.navBookings.departureId, d.id), eq(schema.navBookings.status, "confirmee")))
      .returning({ id: schema.navBookings.id });
    const unpaid = await tx
      .update(schema.navBookings)
      .set({ status: "expiree", updatedAt: now })
      .where(and(eq(schema.navBookings.departureId, d.id), eq(schema.navBookings.status, "en_attente_paiement")))
      .returning({ id: schema.navBookings.id });
    if (unpaid.length)
      await tx.update(schema.navBookingSeats).set({ status: "libere" }).where(and(inArray(schema.navBookingSeats.bookingId, unpaid.map((u) => u.id)), eq(schema.navBookingSeats.status, "verrouille")));
    const changed = [...done.map((b) => ({ id: b.id, from: "confirmee", to: "effectuee" })), ...unpaid.map((b) => ({ id: b.id, from: "en_attente_paiement", to: "expiree" }))];
    if (changed.length)
      await tx.insert(schema.navBookingHistory).values(changed.map((c) => ({ bookingId: c.id, fromStatus: c.from, toStatus: c.to, byUserId: input.byUserId, note: "Clôture du départ." })));
    await tx
      .update(schema.navDepartures)
      .set({ status: "termine", closedAt: now, closedBy: input.byUserId, closingNotes: input.notes ?? null, actualDepartureAt: d.actualDepartureAt ?? now, updatedAt: now })
      .where(eq(schema.navDepartures.id, d.id));
    return { boarded, absent: absent.length };
  });
}
