"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray, max, or } from "drizzle-orm";
import { getDb, schema } from "../db";
import { createSession, destroySession, getCurrentUser, type CurrentUser } from "../auth";
import { audit, notifyUser } from "../core";
import { CROSS_SITE, UserError, bool, int, isCrossSite, oneOf, req, str } from "../admin/util";
import { fail, type ActionState } from "@/lib/action-state";
import { can, type Permission } from "@/lib/permissions";
import {
  DIRECTIONS,
  NAVETTE_DEFAULTS,
  RECONCILIATION_METHODS,
  VALIDATION_RESULTS,
  navetteSettingsSchema,
  normalizeSenegalPhone,
  type ValidationResult,
} from "@/lib/navette";
import { assertNavetteWritable, getNavetteSettings, loadNavetteSettings, NAVETTE_SETTINGS_KEY } from "../navette/common";
import { cancelBooking, confirmByReconciliation, holdSeats } from "../navette/booking";
import { attachCustomer, changePin, loginWithPin, registerByPhone } from "../navette/identity";
import { assignDeparture, cancelDeparture, generateDepartures, openDeparture } from "../navette/departures";
import { closeDeparture, startDeparture, validateTicket, type ValidationOutcome } from "../navette/tickets";

const isRedirect = (e: unknown) => !!e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
const isDuplicate = (e: unknown) => {
  for (let cur = e, i = 0; cur && typeof cur === "object" && i < 4; cur = (cur as { cause?: unknown }).cause, i++) if ((cur as { code?: unknown }).code === "23505") return true;
  return false;
};

/** Enveloppe commune : refus inter-sites, contrôle d'accès serveur, messages d'erreur lisibles. */
function navAction(check: (u: CurrentUser | null) => CurrentUser | null, fn: (user: CurrentUser, fd: FormData) => Promise<ActionState | void>) {
  return async (_prev: ActionState, fd: FormData): Promise<ActionState> => {
    if (await isCrossSite()) return fail(fd, CROSS_SITE);
    const user = check(await getCurrentUser());
    if (!user) return fail(fd, "Session expirée ou accès non autorisé : reconnectez-vous.");
    try {
      return (await fn(user, fd)) ?? { ok: true, message: "Enregistré." };
    } catch (e) {
      if (isRedirect(e)) throw e;
      if (e instanceof UserError) {
        const field = typeof e.cause === "string" ? e.cause : undefined;
        return fail(fd, e.message, field ? { [field]: e.message } : undefined);
      }
      if (isDuplicate(e)) return fail(fd, "Cet enregistrement existe déjà : rechargez la page pour voir l'état actuel.");
      console.error(e);
      return fail(fd, "Une erreur est survenue. Réessayez ou contactez l'assistance.");
    }
  };
}

const withPermission = (p: Permission) => (u: CurrentUser | null) => (u && can(u.role, p) ? u : null);
const anyUser = (u: CurrentUser | null) => u;

async function clientIp() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

const safeNavetteNext = (next: string | null) =>
  next && /^\/navette(\/[\w\-/?=&]*)?$/.test(next) && !/(\.\.|\/\/)/.test(next) ? next : "/navette";

/* ───────── Voyageur : compte téléphone + PIN ───────── */

export async function navetteLogin(_prev: ActionState, fd: FormData): Promise<ActionState> {
  if (await isCrossSite()) return fail(fd, CROSS_SITE);
  const phone = str(fd, "phone") ?? "";
  const pin = str(fd, "password") ?? "";
  if (!normalizeSenegalPhone(phone)) return fail(fd, "Numéro sénégalais invalide (ex. 77 123 45 67).", { phone: "Numéro invalide" });
  const db = await getDb();
  const ip = await clientIp();
  const res = await loginWithPin(db, { phone, pin, ip });
  if (!res.ok) return fail(fd, res.message);
  await createSession(res.userId);
  await audit(res.userId, "navette.login", "user", res.userId);
  redirect(safeNavetteNext(str(fd, "next")));
}

export async function navetteRegister(_prev: ActionState, fd: FormData): Promise<ActionState> {
  if (await isCrossSite()) return fail(fd, CROSS_SITE);
  if (str(fd, "password") !== str(fd, "confirm")) return fail(fd, "Les deux PIN ne correspondent pas.", { confirm: "Différent du premier PIN" });
  if (!bool(fd, "consent")) return fail(fd, "Acceptez l'utilisation de votre numéro pour gérer vos réservations.", { consent: "Obligatoire" });
  try {
    const db = await getDb();
    const user = await registerByPhone(db, {
      phone: str(fd, "phone") ?? "",
      firstName: str(fd, "firstName") ?? "",
      lastName: str(fd, "lastName") ?? "",
      pin: str(fd, "password") ?? "",
      settings: await getNavetteSettings(),
    });
    await createSession(user.id);
    await audit(user.id, "navette.signup", "user", user.id, { phoneVerified: false });
  } catch (e) {
    if (e instanceof UserError) return fail(fd, e.message, typeof e.cause === "string" ? { [e.cause]: e.message } : undefined);
    if (isDuplicate(e)) return fail(fd, "Ce numéro a déjà un compte : connectez-vous avec votre PIN.");
    console.error(e);
    return fail(fd, "Inscription impossible pour le moment. Réessayez.");
  }
  redirect(safeNavetteNext(str(fd, "next")));
}

export async function navetteLogout() {
  if (await isCrossSite()) return;
  await destroySession();
  redirect("/navette");
}

export const changeMyPin = navAction(anyUser, async (user, fd) => {
  if (user.role !== "client") throw new UserError("Le code PIN ne concerne que les comptes voyageurs.");
  const newPin = str(fd, "newPin") ?? "";
  if (newPin !== (str(fd, "confirmPin") ?? "")) throw new UserError("Les deux nouveaux codes ne correspondent pas.", { cause: "confirmPin" });
  const settings = await getNavetteSettings();
  await changePin(await getDb(), { userId: user.id, currentPin: str(fd, "currentPin") ?? "", newPin, length: settings.pinLength });
  await audit(user.id, "navette.pin_change", "user", user.id);
  return { ok: true, message: "Code PIN modifié." };
});

/* ───────── Voyageur : réservation ───────── */

export const reserveSeats = navAction(anyUser, async (user, fd) => {
  if (user.role !== "client") throw new UserError("Ce compte est un compte d'équipe : réservez depuis le back-office navette, ou connectez-vous avec un compte voyageur.");
  const db = await getDb();
  const customerId = user.phone ? await attachCustomer(db, { userId: user.id, fullName: user.fullName, phone: user.phone }) : null;
  const { booking, created } = await holdSeats(db, {
    departureId: req(fd, "departureId", "Le départ"),
    boardStopId: req(fd, "boardStopId", "L'arrêt de montée"),
    alightStopId: req(fd, "alightStopId", "L'arrêt de descente"),
    seats: int(fd, "seats") ?? 1,
    passengerName: str(fd, "passengerName") ?? user.fullName,
    passengerPhone: user.phone,
    userId: user.id,
    customerId,
    createdBy: user.id,
    idempotencyKey: req(fd, "idempotencyKey", "La clé du formulaire"),
  });
  if (created) await audit(user.id, "navette.booking_hold", "nav_booking", booking.id, { reference: booking.reference, seats: booking.seats });
  redirect(`/navette/mes-billets/${booking.reference}`);
});

export const cancelMyBooking = navAction(anyUser, async (user, fd) => {
  const db = await getDb();
  const b = await cancelBooking(db, { bookingId: req(fd, "bookingId", "La réservation"), byUserId: user.id, asClient: true });
  await audit(user.id, "navette.booking_cancel_client", "nav_booking", b.id);
  revalidatePath("/navette/mes-billets");
  return { ok: true, message: "Réservation annulée : les places sont libérées." };
});

/* ───────── Back-office : paramètres ───────── */

export const saveNavetteSettings = navAction(withPermission("navette.settings"), async (user, fd) => {
  assertNavetteWritable();
  const methods = RECONCILIATION_METHODS.map((m) => m.value).filter((m) => fd.get(`method_${m}`) === "on");
  const n = (k: keyof typeof NAVETTE_DEFAULTS) => int(fd, k) ?? (NAVETTE_DEFAULTS[k] as number);
  const parsed = navetteSettingsSchema.safeParse({
    holdMinutes: n("holdMinutes"),
    bookingCutoffMinutes: n("bookingCutoffMinutes"),
    maxSeatsPerBooking: n("maxSeatsPerBooking"),
    tripDurationMinutes: n("tripDurationMinutes"),
    turnaroundMinutes: n("turnaroundMinutes"),
    defaultPrice: n("defaultPrice"),
    generationDays: n("generationDays"),
    reconciliationMethods: methods,
    paymentInstructions: str(fd, "paymentInstructions") ?? "",
    paymentNumber: str(fd, "paymentNumber") ?? "",
    clientCancelUntilMinutes: n("clientCancelUntilMinutes"),
    cancellationPolicy: str(fd, "cancellationPolicy") ?? "",
    luggagePolicy: str(fd, "luggagePolicy") ?? "",
    supportPhone: str(fd, "supportPhone") ?? "",
    referenceTimes: { aller: str(fd, "timeAller") ?? "", retour: str(fd, "timeRetour") ?? "" },
    allowUnverifiedPhoneSignupInProduction: bool(fd, "allowUnverifiedPhoneSignupInProduction"),
    pinLength: int(fd, "pinLength") ?? NAVETTE_DEFAULTS.pinLength,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new UserError(`Paramètre invalide (${issue.path.join(".")}) : ${issue.message}`);
  }
  const db = await getDb();
  await db
    .insert(schema.settings)
    .values({ key: NAVETTE_SETTINGS_KEY, value: parsed.data })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: parsed.data, updatedAt: new Date() } });
  await audit(user.id, "navette.settings_update", "settings", NAVETTE_SETTINGS_KEY, parsed.data);
  revalidatePath("/gestion-navette", "layout");
  revalidatePath("/navette", "layout");
  return { ok: true, message: "Paramètres enregistrés." };
});

/* ───────── Back-office : lignes, arrêts, horaires ───────── */

export const saveLine = navAction(withPermission("navette.settings"), async (user, fd) => {
  assertNavetteWritable();
  const db = await getDb();
  const values = {
    name: req(fd, "name", "Le nom"),
    outboundLabel: req(fd, "outboundLabel", "Le libellé aller"),
    returnLabel: req(fd, "returnLabel", "Le libellé retour"),
    status: str(fd, "status") === "inactive" ? "inactive" : "active",
    updatedAt: new Date(),
  };
  const id = str(fd, "id");
  if (id) await db.update(schema.navLines).set(values).where(eq(schema.navLines.id, id));
  else await db.insert(schema.navLines).values({ ...values, code: req(fd, "code", "Le code").toUpperCase() });
  await audit(user.id, "navette.line_save", "nav_line", id);
  revalidatePath("/gestion-navette/lignes");
});

export const createStop = navAction(withPermission("navette.settings"), async (user, fd) => {
  assertNavetteWritable();
  const db = await getDb();
  const [s] = await db
    .insert(schema.navStops)
    .values({ name: req(fd, "name", "Le nom de l'arrêt"), zone: str(fd, "zone"), instructions: str(fd, "instructions"), kind: str(fd, "kind") === "appoint" ? "appoint" : "regulier" })
    .returning();
  await audit(user.id, "navette.stop_create", "nav_stop", s.id);
  revalidatePath("/gestion-navette/lignes");
  return { ok: true, message: "Arrêt créé : ajoutez-le maintenant à un sens de la ligne." };
});

export const addStopToLine = navAction(withPermission("navette.settings"), async (user, fd) => {
  assertNavetteWritable();
  const db = await getDb();
  const lineId = req(fd, "lineId", "La ligne");
  const direction = oneOf(fd, "direction", DIRECTIONS);
  const stopId = req(fd, "stopId", "L'arrêt");
  const [{ last }] = await db
    .select({ last: max(schema.navLineStops.position) })
    .from(schema.navLineStops)
    .where(and(eq(schema.navLineStops.lineId, lineId), eq(schema.navLineStops.direction, direction)));
  await db.insert(schema.navLineStops).values({ lineId, direction, stopId, position: (last ?? 0) + 1, offsetMinutes: int(fd, "offsetMinutes") });
  await audit(user.id, "navette.line_stop_add", "nav_line", lineId, { direction, stopId });
  revalidatePath("/gestion-navette/lignes");
  return { ok: true, message: "Arrêt ajouté en fin de parcours." };
});

/** Déplace un arrêt d'un cran (haut / bas) dans l'ordre de passage d'un sens. */
export const moveLineStop = navAction(withPermission("navette.settings"), async (user, fd) => {
  assertNavetteWritable();
  const db = await getDb();
  const id = req(fd, "id", "L'arrêt");
  const up = str(fd, "dir") === "up";
  await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(schema.navLineStops).where(eq(schema.navLineStops.id, id)).for("update");
    if (!cur) throw new UserError("Arrêt introuvable.");
    const siblings = await tx
      .select()
      .from(schema.navLineStops)
      .where(and(eq(schema.navLineStops.lineId, cur.lineId), eq(schema.navLineStops.direction, cur.direction)))
      .orderBy(asc(schema.navLineStops.position));
    const i = siblings.findIndex((s) => s.id === id);
    const j = up ? i - 1 : i + 1;
    if (j < 0 || j >= siblings.length) return;
    const other = siblings[j];
    // Position temporaire pour respecter l'unicité (ligne, sens, position) pendant l'échange.
    await tx.update(schema.navLineStops).set({ position: -1 }).where(eq(schema.navLineStops.id, cur.id));
    await tx.update(schema.navLineStops).set({ position: cur.position }).where(eq(schema.navLineStops.id, other.id));
    await tx.update(schema.navLineStops).set({ position: other.position }).where(eq(schema.navLineStops.id, cur.id));
  });
  await audit(user.id, "navette.line_stop_move", "nav_line_stop", id, { up });
  revalidatePath("/gestion-navette/lignes");
  return { ok: true };
});

export const updateLineStop = navAction(withPermission("navette.settings"), async (user, fd) => {
  assertNavetteWritable();
  const db = await getDb();
  const id = req(fd, "id", "L'arrêt");
  if (fd.get("remove") === "1") {
    const [ls] = await db.select().from(schema.navLineStops).where(eq(schema.navLineStops.id, id));
    if (!ls) throw new UserError("Arrêt introuvable.");
    const [ref] = await db
      .select({ id: schema.navBookings.id })
      .from(schema.navBookings)
      .where(or(eq(schema.navBookings.boardStopId, ls.stopId), eq(schema.navBookings.alightStopId, ls.stopId)))
      .limit(1);
    if (ref) throw new UserError("Des réservations utilisent cet arrêt : retirez plutôt la montée et la descente.");
    await db.delete(schema.navLineStops).where(eq(schema.navLineStops.id, id));
  } else {
    await db
      .update(schema.navLineStops)
      .set({ offsetMinutes: int(fd, "offsetMinutes"), pickup: bool(fd, "pickup"), dropoff: bool(fd, "dropoff") })
      .where(eq(schema.navLineStops.id, id));
  }
  await audit(user.id, "navette.line_stop_update", "nav_line_stop", id);
  revalidatePath("/gestion-navette/lignes");
  return { ok: true, message: "Arrêt mis à jour." };
});

export const saveSchedule = navAction(withPermission("navette.settings"), async (user, fd) => {
  assertNavetteWritable();
  const db = await getDb();
  const time = req(fd, "departureTime", "L'heure");
  if (!/^[0-2]\d:[0-5]\d$/.test(time)) throw new UserError("Heure au format HH:MM.", { cause: "departureTime" });
  const weekdays = ["1", "2", "3", "4", "5", "6", "7"].filter((d) => fd.get(`day_${d}`) === "on").join("");
  if (!weekdays) throw new UserError("Choisissez au moins un jour de service.");
  const price = int(fd, "price");
  if (price === null || price < 0) throw new UserError("Tarif invalide.", { cause: "price" });
  const id = str(fd, "id");
  const values = { departureTime: time, weekdays, price, active: bool(fd, "active"), updatedAt: new Date() };
  if (id) await db.update(schema.navSchedules).set(values).where(eq(schema.navSchedules.id, id));
  else await db.insert(schema.navSchedules).values({ ...values, lineId: req(fd, "lineId", "La ligne"), direction: oneOf(fd, "direction", DIRECTIONS) });
  await audit(user.id, "navette.schedule_save", "nav_schedule", id, values);
  revalidatePath("/gestion-navette/horaires");
  return { ok: true, message: "Horaire enregistré. Les départs déjà créés gardent leur tarif." };
});

/* ───────── Back-office : départs et véhicules ───────── */

export const generateDeparturesAction = navAction(withPermission("navette.departures"), async (user, fd) => {
  const db = await getDb();
  const settings = await loadNavetteSettings(db);
  const from = str(fd, "from") ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new UserError("Date invalide.", { cause: "from" });
  const n = await generateDepartures(db, { from, days: int(fd, "days") ?? settings.generationDays, byUserId: user.id });
  await audit(user.id, "navette.departures_generate", "nav_departure", null, { from, created: n });
  revalidatePath("/gestion-navette/departs");
  return { ok: true, message: n ? `${n} départ${n > 1 ? "s" : ""} créé${n > 1 ? "s" : ""} (planifiés, à ouvrir après affectation).` : "Aucun nouveau départ : ils existent déjà sur cette période." };
});

export const assignDepartureAction = navAction(withPermission("navette.departures"), async (user, fd) => {
  const db = await getDb();
  const departureId = req(fd, "departureId", "Le départ");
  await assignDeparture(db, { departureId, vehicleId: str(fd, "vehicleId"), driverId: str(fd, "driverId"), capacity: int(fd, "capacity"), price: int(fd, "price"), byUserId: user.id });
  await audit(user.id, "navette.departure_assign", "nav_departure", departureId, { vehicleId: str(fd, "vehicleId"), driverId: str(fd, "driverId"), capacity: int(fd, "capacity") });
  revalidatePath(`/gestion-navette/departs/${departureId}`);
  return { ok: true, message: "Affectation enregistrée." };
});

export const openDepartureAction = navAction(withPermission("navette.departures"), async (user, fd) => {
  const db = await getDb();
  const departureId = req(fd, "departureId", "Le départ");
  await openDeparture(db, { departureId });
  await audit(user.id, "navette.departure_open", "nav_departure", departureId);
  revalidatePath(`/gestion-navette/departs/${departureId}`);
  return { ok: true, message: "Départ ouvert à la réservation." };
});

export const cancelDepartureAction = navAction(withPermission("navette.departures"), async (user, fd) => {
  const db = await getDb();
  const departureId = req(fd, "departureId", "Le départ");
  const reason = req(fd, "reason", "Le motif");
  const bookings = await cancelDeparture(db, { departureId, byUserId: user.id, reason });
  for (const b of bookings) await notifyUser(db, b.userId, `Départ annulé — réservation ${b.reference}`, `${reason}. Contactez l'assistance pour un autre départ${b.confirmedAt ? " ou un remboursement" : ""}.`, `/navette/mes-billets/${b.reference}`);
  await audit(user.id, "navette.departure_cancel", "nav_departure", departureId, { reason, bookings: bookings.length });
  revalidatePath(`/gestion-navette/departs/${departureId}`);
  return { ok: true, message: `Départ annulé. ${bookings.length} réservation(s) annulée(s) ; les payées sont à rembourser par un agent.` };
});

export const setVehicleCapacity = navAction(withPermission("navette.departures"), async (user, fd) => {
  assertNavetteWritable();
  const db = await getDb();
  const vehicleId = req(fd, "vehicleId", "Le véhicule");
  const capacity = int(fd, "authorizedCapacity");
  if (capacity !== null && (capacity < 1 || capacity > 80)) throw new UserError("Capacité entre 1 et 80.", { cause: "authorizedCapacity" });
  const source = str(fd, "capacitySource");
  if (capacity !== null && !source) throw new UserError("Indiquez le document qui justifie cette capacité.", { cause: "capacitySource" });
  await db.update(schema.vehicles).set({ authorizedCapacity: capacity, capacitySource: source, updatedAt: new Date() }).where(eq(schema.vehicles.id, vehicleId));
  await audit(user.id, "navette.vehicle_capacity", "vehicle", vehicleId, { capacity, source });
  revalidatePath("/gestion-navette/vehicules");
  return { ok: true, message: "Capacité autorisée enregistrée." };
});

/* ───────── Back-office : réservations et paiements ───────── */

/** Réservation saisie par un agent pour un voyageur (au guichet ou par téléphone). */
export const agentBookAction = navAction(withPermission("navette.bookings"), async (user, fd) => {
  const db = await getDb();
  const name = req(fd, "passengerName", "Le nom du voyageur");
  const phone = normalizeSenegalPhone(req(fd, "passengerPhone", "Le téléphone du voyageur"));
  if (!phone) throw new UserError("Numéro sénégalais invalide.", { cause: "passengerPhone" });
  const [account] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.phoneE164, phone));
  const customerId = await attachCustomer(db, { userId: account?.id ?? null, fullName: name, phone });
  const { booking } = await holdSeats(db, {
    departureId: req(fd, "departureId", "Le départ"),
    boardStopId: req(fd, "boardStopId", "L'arrêt de montée"),
    alightStopId: req(fd, "alightStopId", "L'arrêt de descente"),
    seats: int(fd, "seats") ?? 1,
    passengerName: name,
    passengerPhone: phone,
    userId: account?.id ?? null,
    customerId,
    createdBy: user.id,
    idempotencyKey: req(fd, "idempotencyKey", "La clé du formulaire"),
  });
  await audit(user.id, "navette.booking_agent", "nav_booking", booking.id, { reference: booking.reference });
  redirect(`/gestion-navette/reservations/${booking.reference}`);
});

export const cancelBookingAction = navAction(withPermission("navette.bookings"), async (user, fd) => {
  const db = await getDb();
  const b = await cancelBooking(db, { bookingId: req(fd, "bookingId", "La réservation"), byUserId: user.id, asClient: false, reason: req(fd, "reason", "Le motif") });
  await notifyUser(db, b.userId, `Réservation ${b.reference} annulée`, b.wasPaid ? "Un agent vous contactera pour le remboursement éventuel." : undefined, `/navette/mes-billets/${b.reference}`);
  await audit(user.id, "navette.booking_cancel", "nav_booking", b.id, { wasPaid: b.wasPaid });
  revalidatePath(`/gestion-navette/reservations/${b.reference}`);
  return { ok: true, message: b.wasPaid ? "Réservation annulée. Remboursement à traiter (noté dans l'historique)." : "Réservation annulée." };
});

export const reconcileAction = navAction(withPermission("navette.reconcile"), async (user, fd) => {
  const db = await getDb();
  const amount = int(fd, "amount");
  if (amount === null) throw new UserError("Saisissez le montant reçu.", { cause: "amount" });
  const res = await confirmByReconciliation(db, {
    bookingId: req(fd, "bookingId", "La réservation"),
    byUserId: user.id,
    method: oneOf(fd, "method", RECONCILIATION_METHODS),
    reference: req(fd, "reference", "La référence de transaction"),
    amount,
    note: str(fd, "note"),
  });
  await notifyUser(db, res.booking.userId, `Réservation ${res.booking.reference} confirmée`, "Votre paiement a été vérifié. Votre billet est disponible.", `/navette/mes-billets/${res.booking.reference}`);
  await audit(user.id, "navette.payment_reconciled", "nav_booking", res.booking.id, { method: res.transaction.method, reference: res.transaction.externalReference, amount });
  revalidatePath(`/gestion-navette/reservations/${res.booking.reference}`);
  return { ok: true, message: `Paiement confirmé : ${res.tickets.length} billet${res.tickets.length > 1 ? "s" : ""} émis.` };
});

/* ───────── Chauffeur ───────── */

/** Le chauffeur n'agit que sur ses propres départs ; l'exploitation navette sur tous. */
async function assertCanBoard(user: CurrentUser, departureId: string) {
  if (can(user.role, "navette.departures")) return;
  if (user.role !== "chauffeur") throw new UserError("Accès réservé au chauffeur du départ.");
  const db = await getDb();
  const [row] = await db
    .select({ id: schema.navDepartures.id })
    .from(schema.navDepartures)
    .innerJoin(schema.drivers, eq(schema.drivers.id, schema.navDepartures.driverId))
    .where(and(eq(schema.navDepartures.id, departureId), eq(schema.drivers.userId, user.id)));
  if (!row) throw new UserError("Ce départ ne vous est pas affecté.");
}

export type ScanState = ActionState & { outcome?: ValidationOutcome & { label: string; tone: string; boardStop?: string; alightStop?: string }; at?: number };

export async function scanTicket(_prev: ScanState, fd: FormData): Promise<ScanState> {
  if (await isCrossSite()) return { ok: false, message: CROSS_SITE };
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Session expirée : reconnectez-vous." };
  try {
    const departureId = req(fd, "departureId", "Le départ");
    await assertCanBoard(user, departureId);
    const db = await getDb();
    const outcome = await validateTicket(db, { departureId, input: req(fd, "code", "Le code du billet"), byUserId: user.id });
    const stopIds = [outcome.boardStopId, outcome.alightStopId].filter((x): x is string => !!x);
    const stops = stopIds.length ? await db.select({ id: schema.navStops.id, name: schema.navStops.name }).from(schema.navStops).where(inArray(schema.navStops.id, stopIds)) : [];
    const meta = VALIDATION_RESULTS.find((r) => r.value === outcome.result)!;
    revalidatePath(`/chauffeur/navette/${departureId}`);
    return {
      ok: outcome.result === "valide",
      at: Date.now(),
      outcome: {
        ...outcome,
        label: meta.label,
        tone: meta.tone,
        boardStop: stops.find((s) => s.id === outcome.boardStopId)?.name,
        alightStop: stops.find((s) => s.id === outcome.alightStopId)?.name,
      },
    };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message, at: Date.now() };
    console.error(e);
    return { ok: false, message: "Vérification impossible : réessayez.", at: Date.now() };
  }
}

export const startDepartureAction = navAction(anyUser, async (user, fd) => {
  const departureId = req(fd, "departureId", "Le départ");
  await assertCanBoard(user, departureId);
  await startDeparture(await getDb(), { departureId, byUserId: user.id });
  await audit(user.id, "navette.departure_start", "nav_departure", departureId);
  revalidatePath(`/chauffeur/navette/${departureId}`);
  return { ok: true, message: "Départ effectif enregistré." };
});

export const closeDepartureAction = navAction(anyUser, async (user, fd) => {
  const departureId = req(fd, "departureId", "Le départ");
  await assertCanBoard(user, departureId);
  const res = await closeDeparture(await getDb(), { departureId, byUserId: user.id, notes: str(fd, "notes") });
  await audit(user.id, "navette.departure_close", "nav_departure", departureId, res);
  revalidatePath(`/chauffeur/navette/${departureId}`);
  return { ok: true, message: `Départ clôturé : ${res.boarded} embarqué(s), ${res.absent} absent(s).` };
});

export type { ValidationResult };
