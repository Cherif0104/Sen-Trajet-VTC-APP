import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

import { and, eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/server/db";
import { cancelBooking, confirmByReconciliation, holdSeats, takenSeats } from "@/server/navette/booking";
import { closeDeparture, ticketQrPayload, validateTicket, verifyQrPayload } from "@/server/navette/tickets";
import { assignDeparture, generateDepartures, openDeparture } from "@/server/navette/departures";
import { changePin, checkPin, lockDelayMinutes, loginWithPin, registerByPhone } from "@/server/navette/identity";
import { recordWebhookEvent, verifyHmacSignature } from "@/server/navette/payments";
import { queueEmail } from "@/server/core";
import { describeDatabaseUrl, nonProductionOnProductionDb } from "@/server/db/target";
import { TEST_TRAVELLER } from "@/server/db/navette-seed";
import { NAVETTE_DEFAULTS, mergeNavetteSettings, normalizeSenegalPhone } from "@/lib/navette";
import { can, homeFor } from "@/lib/permissions";
import { createHmac } from "node:crypto";

let db: DB;
let lineId: string;
let vehicleId: string;
let driverId: string;
let agentId: string;
let travellerId: string;
let stopsAller: { stopId: string; position: number }[];
let seq = 0;

/** Départ de test isolé, ouvert, avec une capacité donnée, à J+`days`. */
async function makeDeparture(capacity: number, days = 3, hour = 4 + (seq % 18)) {
  seq++;
  const departureAt = new Date(Date.now() + days * 86400_000);
  departureAt.setUTCHours(hour, seq % 60, 0, 0);
  const [d] = await db
    .insert(schema.navDepartures)
    .values({
      reference: `DEP-TEST-${seq}-${Math.random().toString(36).slice(2, 8)}`,
      lineId,
      direction: "aller",
      serviceDate: departureAt.toISOString().slice(0, 10),
      departureAt,
      capacity,
      price: 3000,
      status: "ouvert",
      vehicleId,
      driverId,
    })
    .returning();
  return d;
}

const key = () => `test-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const hold = (departureId: string, seats = 1, extra: Partial<Parameters<typeof holdSeats>[1]> = {}) =>
  holdSeats(db, {
    departureId,
    boardStopId: stopsAller[0].stopId,
    alightStopId: stopsAller[stopsAller.length - 1].stopId,
    seats,
    passengerName: "Client Test",
    passengerPhone: "+221700000101",
    userId: travellerId,
    createdBy: travellerId,
    idempotencyKey: key(),
    ...extra,
  });

beforeAll(async () => {
  if (process.env.DATABASE_URL) throw new Error("Tests interrompus : DATABASE_URL pointe vers une base distante.");
  db = await getDb();
  const [line] = await db.select().from(schema.navLines).where(eq(schema.navLines.code, "THIES-DAKAR"));
  lineId = line.id;
  stopsAller = await db
    .select({ stopId: schema.navLineStops.stopId, position: schema.navLineStops.position })
    .from(schema.navLineStops)
    .where(and(eq(schema.navLineStops.lineId, lineId), eq(schema.navLineStops.direction, "aller")))
    .orderBy(schema.navLineStops.position);
  const [v] = await db.select().from(schema.vehicles).where(eq(schema.vehicles.plate, "TEST-0000"));
  vehicleId = v.id;
  const [drv] = await db.select().from(schema.drivers).limit(1);
  driverId = drv.id;
  const [agent] = await db.select().from(schema.users).where(eq(schema.users.email, "agent.navette@demo.sentrajet.sn"));
  agentId = agent.id;
  const [t] = await db.select().from(schema.users).where(eq(schema.users.phoneE164, TEST_TRAVELLER.phone));
  travellerId = t.id;
});

describe("navette — données de test", () => {
  it("charge la ligne, les arrêts par sens, les horaires et des départs ouverts", async () => {
    expect(stopsAller).toHaveLength(9);
    const retour = await db.$count(schema.navLineStops, and(eq(schema.navLineStops.lineId, lineId), eq(schema.navLineStops.direction, "retour")));
    expect(retour).toBe(10);
    expect(await db.$count(schema.navSchedules)).toBe(2);
    expect(await db.$count(schema.navDepartures, eq(schema.navDepartures.status, "ouvert"))).toBeGreaterThan(0);
  });
});

describe("navette — réservation et surréservation", () => {
  it("n'attribue jamais plus de places que la capacité, même en simultané", async () => {
    const d = await makeDeparture(3);
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => hold(d.id, 1)));
    const ok = results.filter((r) => r.status === "fulfilled");
    expect(ok).toHaveLength(3);
    expect((await takenSeats(db, [d.id])).get(d.id)).toBe(3);
    const seats = await db.select().from(schema.navBookingSeats).where(eq(schema.navBookingSeats.departureId, d.id));
    expect(new Set(seats.map((s) => s.seatNumber)).size).toBe(3);
    const [after] = await db.select().from(schema.navDepartures).where(eq(schema.navDepartures.id, d.id));
    expect(after.status).toBe("complet");
  });

  it("l'index unique partiel refuse deux sièges actifs identiques", async () => {
    const d = await makeDeparture(2);
    const { booking } = await hold(d.id, 1);
    const [seat] = await db.select().from(schema.navBookingSeats).where(eq(schema.navBookingSeats.bookingId, booking.id));
    await expect(db.insert(schema.navBookingSeats).values({ departureId: d.id, bookingId: booking.id, seatNumber: seat.seatNumber, status: "confirme" })).rejects.toThrow();
    // Un siège libéré peut être réattribué.
    await db.update(schema.navBookingSeats).set({ status: "libere" }).where(eq(schema.navBookingSeats.id, seat.id));
    await db.insert(schema.navBookingSeats).values({ departureId: d.id, bookingId: booking.id, seatNumber: seat.seatNumber, status: "verrouille" });
  });

  it("libère les places dont le délai de paiement est dépassé", async () => {
    const d = await makeDeparture(2);
    const t0 = new Date();
    const first = await hold(d.id, 2, { now: t0 });
    await expect(hold(d.id, 1, { now: t0 })).rejects.toThrow(/complet/);
    const later = new Date(t0.getTime() + (NAVETTE_DEFAULTS.holdMinutes + 1) * 60_000);
    const second = await hold(d.id, 2, { now: later });
    expect(second.created).toBe(true);
    const [b1] = await db.select().from(schema.navBookings).where(eq(schema.navBookings.id, first.booking.id));
    expect(b1.status).toBe("expiree");
  });

  it("une même clé d'idempotence ne crée qu'une réservation", async () => {
    const d = await makeDeparture(5);
    const k = key();
    const [a, b] = await Promise.all([hold(d.id, 2, { idempotencyKey: k }), hold(d.id, 2, { idempotencyKey: k })]);
    expect(a.booking.id).toBe(b.booking.id);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);
    expect((await takenSeats(db, [d.id])).get(d.id)).toBe(2);
  });

  it("refuse un arrêt de descente situé avant la montée, et la réservation après l'heure limite", async () => {
    const d = await makeDeparture(5);
    await expect(hold(d.id, 1, { boardStopId: stopsAller[4].stopId, alightStopId: stopsAller[1].stopId })).rejects.toThrow(/après l'arrêt de montée/);
    const late = new Date(d.departureAt.getTime() - 30 * 60_000);
    await expect(hold(d.id, 1, { now: late })).rejects.toThrow(/ferme/);
  });

  it("le client annule lui-même une réservation non payée, et les places reviennent", async () => {
    const d = await makeDeparture(1);
    const { booking } = await hold(d.id, 1);
    await cancelBooking(db, { bookingId: booking.id, byUserId: travellerId, asClient: true });
    expect((await takenSeats(db, [d.id])).get(d.id) ?? 0).toBe(0);
    const [dep] = await db.select().from(schema.navDepartures).where(eq(schema.navDepartures.id, d.id));
    expect(dep.status).toBe("ouvert");
  });
});

describe("navette — paiement par rapprochement", () => {
  it("confirme avec traçabilité, émet un billet par place et refuse une référence réutilisée", async () => {
    const d = await makeDeparture(4);
    const { booking } = await hold(d.id, 2);
    await expect(confirmByReconciliation(db, { bookingId: booking.id, byUserId: agentId, method: "wave", reference: "T_WAVE_0001", amount: 3000 })).rejects.toThrow(/exactement 6/);
    await expect(confirmByReconciliation(db, { bookingId: booking.id, byUserId: agentId, method: "especes_agence", reference: "CAISSE-1", amount: 6000 })).rejects.toThrow(/pas autorisé/);
    const res = await confirmByReconciliation(db, { bookingId: booking.id, byUserId: agentId, method: "wave", reference: "T_WAVE_0001", amount: 6000 });
    expect(res.tickets).toHaveLength(2);
    expect(res.transaction.confirmedBy).toBe(agentId);
    expect(res.transaction.confirmedVia).toBe("rapprochement_administratif");
    expect(res.transaction.externalReference).toBe("T_WAVE_0001");
    await expect(confirmByReconciliation(db, { bookingId: booking.id, byUserId: agentId, method: "wave", reference: "T_WAVE_0002", amount: 6000 })).rejects.toThrow(/déjà confirmée/);
    const other = await hold(d.id, 1);
    await expect(confirmByReconciliation(db, { bookingId: other.booking.id, byUserId: agentId, method: "wave", reference: "T_WAVE_0001", amount: 3000 })).rejects.toThrow(/déjà servi/);
  });

  it("après expiration, ne confirme que s'il reste des places", async () => {
    const d = await makeDeparture(1);
    const t0 = new Date();
    const late = new Date(t0.getTime() + (NAVETTE_DEFAULTS.holdMinutes + 1) * 60_000);
    const first = await hold(d.id, 1, { now: t0 });
    await hold(d.id, 1, { now: late });
    await expect(confirmByReconciliation(db, { bookingId: first.booking.id, byUserId: agentId, method: "wave", reference: "T_LATE_1", amount: 3000, now: late })).rejects.toThrow(/plus assez de places/);
  });
});

describe("navette — billets et embarquement", () => {
  async function confirmedTickets(capacity = 3, seats = 2) {
    const d = await makeDeparture(capacity);
    const { booking } = await hold(d.id, seats);
    const res = await confirmByReconciliation(db, { bookingId: booking.id, byUserId: agentId, method: "orange_money", reference: `OM-${key()}`, amount: 3000 * seats });
    return { d, tickets: res.tickets };
  }

  it("signe le QR et refuse une signature falsifiée", async () => {
    const { tickets } = await confirmedTickets();
    const payload = ticketQrPayload(tickets[0].id);
    expect(verifyQrPayload(payload)).toBe(tickets[0].id);
    expect(verifyQrPayload(payload.slice(0, -1) + (payload.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(verifyQrPayload(`STN1.${tickets[1].id}.${payload.split(".")[2]}`)).toBeNull();
  });

  it("un billet ne sert qu'une fois, même scanné deux fois en même temps", async () => {
    const { d, tickets } = await confirmedTickets();
    const payload = ticketQrPayload(tickets[0].id);
    const both = await Promise.all([validateTicket(db, { departureId: d.id, input: payload, byUserId: agentId }), validateTicket(db, { departureId: d.id, input: payload, byUserId: agentId })]);
    expect(both.map((r) => r.result).sort()).toEqual(["deja_utilise", "valide"]);
    expect((await validateTicket(db, { departureId: d.id, input: payload, byUserId: agentId })).result).toBe("deja_utilise");
    const logs = await db.$count(schema.navTicketValidations, eq(schema.navTicketValidations.ticketId, tickets[0].id));
    expect(logs).toBe(3);
  });

  it("accepte le code manuel, refuse un autre départ, un billet inconnu et une réservation non payée", async () => {
    const { d, tickets } = await confirmedTickets();
    // Réservation non payée créée avant l'embarquement (un départ en embarquement n'accepte plus de réservation).
    const unpaid = await hold(d.id, 1);
    const code = `${tickets[1].code.slice(0, 3)}-${tickets[1].code.slice(3).toLowerCase()}`;
    expect((await validateTicket(db, { departureId: d.id, input: code, byUserId: agentId })).result).toBe("valide");
    const other = await makeDeparture(3);
    expect((await validateTicket(db, { departureId: other.id, input: ticketQrPayload(tickets[0].id), byUserId: agentId })).result).toBe("mauvais_depart");
    expect((await validateTicket(db, { departureId: d.id, input: "ZZZ-999", byUserId: agentId })).result).toBe("inexistant");
    expect((await validateTicket(db, { departureId: d.id, input: unpaid.booking.reference, byUserId: agentId })).result).toBe("non_confirme");
  });

  it("un billet annulé est refusé", async () => {
    const { d, tickets } = await confirmedTickets();
    await cancelBooking(db, { bookingId: tickets[0].bookingId, byUserId: agentId, asClient: false, reason: "Test" });
    expect((await validateTicket(db, { departureId: d.id, input: ticketQrPayload(tickets[0].id), byUserId: agentId })).result).toBe("annule");
  });

  it("la clôture marque les absents et termine le départ", async () => {
    const { d, tickets } = await confirmedTickets(3, 2);
    await validateTicket(db, { departureId: d.id, input: ticketQrPayload(tickets[0].id), byUserId: agentId });
    const res = await closeDeparture(db, { departureId: d.id, byUserId: agentId, notes: "RAS" });
    expect(res).toEqual({ boarded: 1, absent: 1 });
    const [dep] = await db.select().from(schema.navDepartures).where(eq(schema.navDepartures.id, d.id));
    expect(dep.status).toBe("termine");
    await expect(validateTicket(db, { departureId: d.id, input: ticketQrPayload(tickets[1].id), byUserId: agentId })).rejects.toThrow(/embarquement/);
  });
});

describe("navette — départs et véhicule", () => {
  it("génère les départs sans doublon", async () => {
    const from = new Date(Date.now() + 40 * 86400_000).toISOString().slice(0, 10);
    const a = await generateDepartures(db, { from, days: 3, byUserId: agentId });
    const b = await generateDepartures(db, { from, days: 3, byUserId: agentId });
    expect(a).toBe(6);
    expect(b).toBe(0);
  });

  it("refuse une capacité supérieure à la capacité autorisée et un véhicule déjà pris", async () => {
    const at = new Date(Date.now() + 20 * 86400_000);
    at.setUTCHours(10, 0, 0, 0);
    const mk = async (minutes: number) => {
      const [d] = await db
        .insert(schema.navDepartures)
        .values({ reference: `DEP-CONF-${key()}`, lineId, direction: minutes ? "retour" : "aller", serviceDate: at.toISOString().slice(0, 10), departureAt: new Date(at.getTime() + minutes * 60_000), price: 3000, status: "planifie" })
        .returning();
      return d;
    };
    const d1 = await mk(0);
    const d2 = await mk(60);
    await expect(assignDeparture(db, { departureId: d1.id, vehicleId, driverId: null, capacity: 20, byUserId: agentId })).rejects.toThrow(/entre 1 et 14/);
    await assignDeparture(db, { departureId: d1.id, vehicleId, driverId, capacity: null, byUserId: agentId });
    await expect(assignDeparture(db, { departureId: d2.id, vehicleId, driverId: null, capacity: null, byUserId: agentId })).rejects.toThrow(/déjà affecté/);
    await openDeparture(db, { departureId: d1.id });
    const [dep] = await db.select().from(schema.navDepartures).where(eq(schema.navDepartures.id, d1.id));
    expect(dep.capacity).toBe(14);
    expect(dep.status).toBe("ouvert");
  });
});

describe("navette — compte téléphone et PIN", () => {
  it("normalise les numéros sénégalais", () => {
    expect(normalizeSenegalPhone("77 123 45 67")).toBe("+221771234567");
    expect(normalizeSenegalPhone("00221 70-000-01-01")).toBe("+221700000101");
    expect(normalizeSenegalPhone("12345")).toBeNull();
  });

  it("refuse les PIN triviaux", () => {
    expect(() => checkPin("1234")).toThrow();
    expect(() => checkPin("12a4")).toThrow();
    expect(() => checkPin("4826")).not.toThrow();
    expect(() => checkPin("482619", 6)).not.toThrow();
    expect(() => checkPin("4826", 6)).toThrow(/6 chiffres/);
    expect(() => checkPin("123456", 6)).toThrow();
    expect(() => checkPin("999999", 6)).toThrow();
  });

  it("applique la longueur de PIN configurée aux nouveaux comptes", async () => {
    const six = { ...NAVETTE_DEFAULTS, pinLength: 6 as const };
    await expect(registerByPhone(db, { phone: "77 000 00 33", firstName: "Client", lastName: "Test", pin: "4826", settings: six, production: false })).rejects.toThrow(/6 chiffres/);
    await registerByPhone(db, { phone: "77 000 00 33", firstName: "Client", lastName: "Test", pin: "482619", settings: six, production: false });
    expect((await loginWithPin(db, { phone: "770000033", pin: "482619", ip: null })).ok).toBe(true);
  });

  it("change le PIN seulement avec le code actuel", async () => {
    const u = await registerByPhone(db, { phone: "77 000 00 44", firstName: "Client", lastName: "Test", pin: "5937", settings: NAVETTE_DEFAULTS, production: false });
    await expect(changePin(db, { userId: u.id, currentPin: "0001", newPin: "8264", length: 4 })).rejects.toThrow(/incorrect/);
    await expect(changePin(db, { userId: u.id, currentPin: "5937", newPin: "1111", length: 4 })).rejects.toThrow(/facile/);
    await expect(changePin(db, { userId: u.id, currentPin: "5937", newPin: "5937", length: 4 })).rejects.toThrow(/différent/);
    await changePin(db, { userId: u.id, currentPin: "5937", newPin: "8264", length: 4 });
    expect((await loginWithPin(db, { phone: "770000044", pin: "5937", ip: null })).ok).toBe(false);
    expect((await loginWithPin(db, { phone: "770000044", pin: "8264", ip: null })).ok).toBe(true);
  });

  it("n'ouvre pas l'inscription non vérifiée en production par défaut", async () => {
    await expect(registerByPhone(db, { phone: "77 000 00 11", firstName: "Client", lastName: "Test", pin: "4826", settings: NAVETTE_DEFAULTS, production: true })).rejects.toThrow(/SMS/);
    const u = await registerByPhone(db, { phone: "77 000 00 11", firstName: "Client", lastName: "Test", pin: "4826", settings: NAVETTE_DEFAULTS, production: false });
    expect(u.phoneVerifiedAt).toBeNull();
    expect(u.email.endsWith(".invalid")).toBe(true);
    expect(u.pinHash).not.toContain("4826");
    const [c] = await db.select().from(schema.customers).where(eq(schema.customers.userId, u.id));
    expect(c?.source).toBe("navette");
  });

  it("verrouille progressivement après 5 PIN erronés", async () => {
    expect(lockDelayMinutes(4)).toBe(0);
    expect(lockDelayMinutes(5)).toBe(15);
    expect(lockDelayMinutes(6)).toBe(30);
    await registerByPhone(db, { phone: "77 000 00 22", firstName: "Client", lastName: "Test", pin: "5937", settings: NAVETTE_DEFAULTS, production: false });
    for (let i = 0; i < 4; i++) expect((await loginWithPin(db, { phone: "770000022", pin: "0001", ip: null })).ok).toBe(false);
    const fifth = await loginWithPin(db, { phone: "770000022", pin: "0001", ip: null });
    expect(fifth.ok === false && fifth.message).toMatch(/bloqué 15 minutes/);
    const blocked = await loginWithPin(db, { phone: "770000022", pin: "5937", ip: null });
    expect(blocked.ok).toBe(false);
    const after = await loginWithPin(db, { phone: "770000022", pin: "5937", ip: null, now: new Date(Date.now() + 16 * 60_000) });
    expect(after.ok).toBe(true);
  });

  it("connecte le voyageur de test", async () => {
    expect((await loginWithPin(db, { phone: TEST_TRAVELLER.display, pin: TEST_TRAVELLER.pin, ip: "10.0.0.1" })).ok).toBe(true);
  });
});

describe("navette — droits, paiements en ligne, e-mails, garde-fous", () => {
  it("le chauffeur ne peut ni vendre ni encaisser une place navette", () => {
    expect(can("chauffeur", "navette.bookings")).toBe(false);
    expect(can("chauffeur", "navette.reconcile")).toBe(false);
    expect(can("navette_agent", "navette.reconcile")).toBe(true);
    expect(can("navette_commercial", "navette.reconcile")).toBe(false);
    expect(can("navette_agent", "dashboard.view")).toBe(false);
    expect(homeFor("navette_exploitation")).toBe("/gestion-navette");
    expect(can("super_admin", "navette.settings")).toBe(true);
  });

  it("une notification de prestataire n'est traitée qu'une fois et la signature est vérifiée", async () => {
    expect(await recordWebhookEvent(db, { provider: "wave", eventId: "evt_1", signatureValid: true, payload: { a: 1 } })).toBe(true);
    expect(await recordWebhookEvent(db, { provider: "wave", eventId: "evt_1", signatureValid: true, payload: { a: 1 } })).toBe(false);
    const sig = createHmac("sha256", "secret").update('{"a":1}').digest("hex");
    expect(verifyHmacSignature("secret", '{"a":1}', sig)).toBe(true);
    expect(verifyHmacSignature("secret", '{"a":2}', sig)).toBe(false);
    expect(verifyHmacSignature("secret", '{"a":1}', null)).toBe(false);
  });

  it("n'écrit jamais à une adresse technique et ne dit « envoyé » que si l'e-mail est parti", async () => {
    expect(await queueEmail("tel.221700000101@navette.invalid", "Test", "<p>x</p>")).toBe("ignore");
    expect(await queueEmail("client.test@example.sn", "Test", "<p>x</p>")).toBe("simule");
  });

  it("détecte un déploiement de test relié à la base de production, sans exposer le secret", () => {
    const prodUrl = "postgresql://postgres.krlxtssllnsycrkwnzrm:motdepasse@aws-0-eu-west-3.pooler.supabase.com:6543/postgres";
    const t = describeDatabaseUrl(prodUrl);
    expect(t).toEqual({ ref: "krlxtssllnsycrkwnzrm", host: "aws-0-eu-west-3.pooler.supabase.com", isProduction: true });
    expect(JSON.stringify(t)).not.toContain("motdepasse");
    expect(nonProductionOnProductionDb({ DATABASE_URL: prodUrl, VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(nonProductionOnProductionDb({ DATABASE_URL: prodUrl } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(nonProductionOnProductionDb({ DATABASE_URL: prodUrl, VERCEL_ENV: "production" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(nonProductionOnProductionDb({ DATABASE_URL: "postgresql://postgres.abcdefabcdefabcdefab:x@host:6543/postgres", VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv)).toBe(false);
  });

  it("ignore un paramètre invalide et garde la valeur par défaut", () => {
    const s = mergeNavetteSettings({ holdMinutes: 2, bookingCutoffMinutes: 30, inconnu: true });
    expect(s.holdMinutes).toBe(NAVETTE_DEFAULTS.holdMinutes);
    expect(s.bookingCutoffMinutes).toBe(30);
  });
});
