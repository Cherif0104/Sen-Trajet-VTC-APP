import "server-only";
import { and, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { getDb, schema } from "./db";
import { computeAvailability, overlaps, unavailabilityReasonLabel, type Availability } from "@/lib/catalog";
import { fdate } from "@/lib/format";

const ACTIVE_MISSION = ["planifiee", "en_cours"];
const DAY = 86_400_000;

/** Disponibilité affichée de chaque véhicule, recalculée à partir des missions et des indisponibilités. */
export async function availabilityFor(vehicles: { id: string; commercialStatus: string; technicalStatus: string; availableFrom: string | null }[]) {
  const out = new Map<string, Availability>();
  if (vehicles.length === 0) return out;
  const db = await getDb();
  const ids = vehicles.map((v) => v.id);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const [missions, blocks] = await Promise.all([
    db
      .select({ vehicleId: schema.missions.vehicleId, startAt: schema.missions.startAt, endAt: schema.missions.endAt, status: schema.missions.status })
      .from(schema.missions)
      .where(and(inArray(schema.missions.vehicleId, ids), inArray(schema.missions.status, ACTIVE_MISSION))),
    db
      .select({ vehicleId: schema.vehicleUnavailability.vehicleId, reason: schema.vehicleUnavailability.reason })
      .from(schema.vehicleUnavailability)
      .where(and(inArray(schema.vehicleUnavailability.vehicleId, ids), lte(schema.vehicleUnavailability.startDate, today), gte(schema.vehicleUnavailability.endDate, today))),
  ]);
  for (const v of vehicles) {
    const onMission = missions.some(
      (m) => m.vehicleId === v.id && (m.status === "en_cours" || (m.startAt && m.startAt <= now && (m.endAt ?? new Date(m.startAt.getTime() + 4 * 3600_000)) >= now)),
    );
    const blockedToday = blocks.find((b) => b.vehicleId === v.id) ?? null;
    out.set(v.id, computeAvailability({ ...v, onMission, blockedToday }, today));
  }
  return out;
}

export type Conflict = { from: string; to: string; label: string };

/**
 * Périodes déjà prises pour ce véhicule entre deux dates (incluses) : missions planifiées ou en cours,
 * indisponibilités saisies. Sert à refuser une réservation en conflit et à afficher le calendrier.
 */
export async function vehicleConflicts(vehicleId: string, startDate: string, endDate: string, opts: { exceptMissionId?: string } = {}): Promise<Conflict[]> {
  const db = await getDb();
  const s = Date.parse(`${startDate}T00:00:00Z`);
  const e = Date.parse(`${endDate}T00:00:00Z`) + DAY;
  const [missions, blocks] = await Promise.all([
    db
      .select({ id: schema.missions.id, startAt: schema.missions.startAt, endAt: schema.missions.endAt })
      .from(schema.missions)
      .where(and(eq(schema.missions.vehicleId, vehicleId), inArray(schema.missions.status, ACTIVE_MISSION), opts.exceptMissionId ? ne(schema.missions.id, opts.exceptMissionId) : undefined)),
    db
      .select()
      .from(schema.vehicleUnavailability)
      .where(and(eq(schema.vehicleUnavailability.vehicleId, vehicleId), lte(schema.vehicleUnavailability.startDate, endDate), gte(schema.vehicleUnavailability.endDate, startDate))),
  ]);
  const out: Conflict[] = [];
  for (const m of missions) {
    if (!m.startAt) continue;
    const ms = m.startAt.getTime();
    const me = (m.endAt ?? new Date(ms + 4 * 3600_000)).getTime();
    if (overlaps(s, e, ms, me)) out.push({ from: m.startAt.toISOString().slice(0, 10), to: new Date(me).toISOString().slice(0, 10), label: "Mission planifiée" });
  }
  for (const b of blocks) out.push({ from: b.startDate, to: b.endDate, label: unavailabilityReasonLabel(b.reason) ?? "Indisponible" });
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

export const conflictText = (c: Conflict[]) => c.map((x) => (x.from === x.to ? `le ${fdate(x.from)}` : `du ${fdate(x.from)} au ${fdate(x.to)}`)).join(", ");

/** Périodes occupées des 90 prochains jours, sans détail client : affichées sur la fiche publique. */
export async function busyPeriods(vehicleId: string, days = 90) {
  const from = new Date().toISOString().slice(0, 10);
  const to = new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
  const list = await vehicleConflicts(vehicleId, from, to);
  return list.map(({ from, to }) => ({ from, to }));
}
