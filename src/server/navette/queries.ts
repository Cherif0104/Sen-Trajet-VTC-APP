import "server-only";
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import { takenSeats } from "./booking";
import { addDays, todayDakar } from "@/lib/navette";

export type RouteStop = { id: string; lineStopId: string; name: string; zone: string | null; position: number; offsetMinutes: number | null; pickup: boolean; dropoff: boolean };

export async function routeStops(lineId: string, direction: string): Promise<RouteStop[]> {
  const db = await getDb();
  const rows = await db
    .select({ ls: schema.navLineStops, stop: schema.navStops })
    .from(schema.navLineStops)
    .innerJoin(schema.navStops, eq(schema.navStops.id, schema.navLineStops.stopId))
    .where(and(eq(schema.navLineStops.lineId, lineId), eq(schema.navLineStops.direction, direction)))
    .orderBy(asc(schema.navLineStops.position));
  return rows.map((r) => ({
    id: r.stop.id,
    lineStopId: r.ls.id,
    name: r.stop.name,
    zone: r.stop.zone,
    position: r.ls.position,
    offsetMinutes: r.ls.offsetMinutes,
    pickup: r.ls.pickup,
    dropoff: r.ls.dropoff,
  }));
}

export async function stopNames(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const db = await getDb();
  const rows = await db.select({ id: schema.navStops.id, name: schema.navStops.name }).from(schema.navStops).where(inArray(schema.navStops.id, [...new Set(ids)]));
  for (const r of rows) out.set(r.id, r.name);
  return out;
}

/** Départs proposés au public : ouverts ou complets, à venir, avec les places restantes. */
export async function publicDepartures(opts: { direction?: string; from?: string; days?: number; now?: Date } = {}) {
  const db = await getDb();
  const now = opts.now ?? new Date();
  const from = opts.from ?? todayDakar(now);
  const until = addDays(from, opts.days ?? 7);
  const rows = await db
    .select()
    .from(schema.navDepartures)
    .where(
      and(
        inArray(schema.navDepartures.status, ["ouvert", "complet"]),
        gte(schema.navDepartures.departureAt, now),
        gte(schema.navDepartures.serviceDate, from),
        lt(schema.navDepartures.serviceDate, until),
        opts.direction ? eq(schema.navDepartures.direction, opts.direction) : undefined,
      ),
    )
    .orderBy(asc(schema.navDepartures.departureAt));
  const taken = await takenSeats(db, rows.map((r) => r.id), now);
  return rows.map((d) => ({ ...d, remaining: Math.max(0, d.capacity - (taken.get(d.id) ?? 0)) }));
}

export async function departureById(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await getDb();
  const [d] = await db
    .select({ departure: schema.navDepartures, line: schema.navLines, vehicle: schema.vehicles, driver: schema.drivers })
    .from(schema.navDepartures)
    .innerJoin(schema.navLines, eq(schema.navLines.id, schema.navDepartures.lineId))
    .leftJoin(schema.vehicles, eq(schema.vehicles.id, schema.navDepartures.vehicleId))
    .leftJoin(schema.drivers, eq(schema.drivers.id, schema.navDepartures.driverId))
    .where(eq(schema.navDepartures.id, id));
  if (!d) return null;
  const taken = (await takenSeats(db, [id])).get(id) ?? 0;
  return { ...d, taken, remaining: Math.max(0, d.departure.capacity - taken) };
}

export async function bookingByReference(reference: string) {
  const db = await getDb();
  const [row] = await db
    .select({ booking: schema.navBookings, departure: schema.navDepartures, line: schema.navLines })
    .from(schema.navBookings)
    .innerJoin(schema.navDepartures, eq(schema.navDepartures.id, schema.navBookings.departureId))
    .innerJoin(schema.navLines, eq(schema.navLines.id, schema.navDepartures.lineId))
    .where(eq(schema.navBookings.reference, reference));
  if (!row) return null;
  const [tickets, transactions, history, names] = await Promise.all([
    db.select().from(schema.navTickets).where(eq(schema.navTickets.bookingId, row.booking.id)).orderBy(asc(schema.navTickets.seatNumber)),
    db
      .select({ tx: schema.navPaymentTransactions, by: schema.users.fullName })
      .from(schema.navPaymentTransactions)
      .leftJoin(schema.users, eq(schema.users.id, schema.navPaymentTransactions.confirmedBy))
      .where(eq(schema.navPaymentTransactions.bookingId, row.booking.id))
      .orderBy(desc(schema.navPaymentTransactions.createdAt)),
    db
      .select({ h: schema.navBookingHistory, by: schema.users.fullName })
      .from(schema.navBookingHistory)
      .leftJoin(schema.users, eq(schema.users.id, schema.navBookingHistory.byUserId))
      .where(eq(schema.navBookingHistory.bookingId, row.booking.id))
      .orderBy(desc(schema.navBookingHistory.createdAt)),
    stopNames([row.booking.boardStopId, row.booking.alightStopId]),
  ]);
  return { ...row, tickets, transactions, history, boardStop: names.get(row.booking.boardStopId) ?? "", alightStop: names.get(row.booking.alightStopId) ?? "" };
}

export async function departuresBetween(from: string, until: string) {
  const db = await getDb();
  const rows = await db
    .select({ departure: schema.navDepartures, vehicle: schema.vehicles.plate, vehicleName: sql<string | null>`${schema.vehicles.brand} || ' ' || ${schema.vehicles.model}`, driver: schema.drivers.fullName })
    .from(schema.navDepartures)
    .leftJoin(schema.vehicles, eq(schema.vehicles.id, schema.navDepartures.vehicleId))
    .leftJoin(schema.drivers, eq(schema.drivers.id, schema.navDepartures.driverId))
    .where(and(gte(schema.navDepartures.serviceDate, from), lt(schema.navDepartures.serviceDate, until)))
    .orderBy(asc(schema.navDepartures.departureAt));
  const taken = await takenSeats(db, rows.map((r) => r.departure.id));
  return rows.map((r) => ({ ...r, taken: taken.get(r.departure.id) ?? 0 }));
}

export async function bookingsOfDeparture(departureId: string) {
  const db = await getDb();
  const rows = await db.select().from(schema.navBookings).where(eq(schema.navBookings.departureId, departureId)).orderBy(asc(schema.navBookings.createdAt));
  const tickets = rows.length
    ? await db.select().from(schema.navTickets).where(inArray(schema.navTickets.bookingId, rows.map((r) => r.id))).orderBy(asc(schema.navTickets.seatNumber))
    : [];
  const names = await stopNames(rows.flatMap((r) => [r.boardStopId, r.alightStopId]));
  return rows.map((b) => ({ ...b, tickets: tickets.filter((t) => t.bookingId === b.id), boardStop: names.get(b.boardStopId) ?? "", alightStop: names.get(b.alightStopId) ?? "" }));
}

export async function listBookings(opts: { status?: string; limit?: number } = {}) {
  const db = await getDb();
  return db
    .select({ booking: schema.navBookings, departure: schema.navDepartures })
    .from(schema.navBookings)
    .innerJoin(schema.navDepartures, eq(schema.navDepartures.id, schema.navBookings.departureId))
    .where(opts.status ? eq(schema.navBookings.status, opts.status) : undefined)
    .orderBy(desc(schema.navBookings.createdAt))
    .limit(opts.limit ?? 100);
}

export async function navDashboard(now = new Date()) {
  const db = await getDb();
  const today = todayDakar(now);
  const [todayDeps, pending, confirmedToday, upcomingUnassigned] = await Promise.all([
    departuresBetween(today, addDays(today, 1)),
    db.$count(schema.navBookings, and(eq(schema.navBookings.status, "en_attente_paiement"), gte(schema.navBookings.holdExpiresAt, now))),
    db.$count(schema.navBookings, and(eq(schema.navBookings.status, "confirmee"), gte(schema.navBookings.confirmedAt, new Date(`${today}T00:00:00Z`)))),
    db.$count(schema.navDepartures, and(inArray(schema.navDepartures.status, ["brouillon", "planifie"]), gte(schema.navDepartures.departureAt, now))),
  ]);
  return { todayDeps, pending, confirmedToday, upcomingUnassigned };
}

/** Départs affectés au chauffeur connecté, d'aujourd'hui à J+2. */
export async function driverDepartures(userId: string, now = new Date()) {
  const db = await getDb();
  const today = todayDakar(now);
  const rows = await db
    .select({ departure: schema.navDepartures, vehicle: schema.vehicles.plate })
    .from(schema.navDepartures)
    .innerJoin(schema.drivers, eq(schema.drivers.id, schema.navDepartures.driverId))
    .leftJoin(schema.vehicles, eq(schema.vehicles.id, schema.navDepartures.vehicleId))
    .where(and(eq(schema.drivers.userId, userId), gte(schema.navDepartures.serviceDate, today), lt(schema.navDepartures.serviceDate, addDays(today, 3))))
    .orderBy(asc(schema.navDepartures.departureAt));
  const counts = rows.length
    ? await db
        .select({ departureId: schema.navTickets.departureId, status: schema.navTickets.status, n: sql<number>`count(*)::int` })
        .from(schema.navTickets)
        .where(inArray(schema.navTickets.departureId, rows.map((r) => r.departure.id)))
        .groupBy(schema.navTickets.departureId, schema.navTickets.status)
    : [];
  return rows.map((r) => {
    const c = counts.filter((x) => x.departureId === r.departure.id);
    const n = (s: string) => Number(c.find((x) => x.status === s)?.n ?? 0);
    return { ...r, passengers: n("valide") + n("utilise") + n("absent"), boarded: n("utilise") };
  });
}
