import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "./db";
import type { CurrentUser } from "./auth";
import { UserError } from "./admin/util";
import { can } from "@/lib/permissions";
import { missionResult, routeKey } from "@/lib/mission-result";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;

/** Un responsable d'exploitation, ou le chauffeur affecté à la mission. */
export async function missionForActor(conn: Conn, user: CurrentUser, missionId: string) {
  const [m] = await conn.select().from(schema.missions).where(eq(schema.missions.id, missionId)).limit(1);
  if (!m) throw new UserError("Mission introuvable.");
  if (can(user.role, "missions.manage")) return { mission: m, isManager: true };
  if (user.role === "chauffeur" && m.driverId) {
    const [d] = await conn.select({ userId: schema.drivers.userId }).from(schema.drivers).where(eq(schema.drivers.id, m.driverId)).limit(1);
    if (d?.userId === user.id) return { mission: m, isManager: false };
  }
  throw new UserError("Cette mission ne vous est pas affectée.");
}

export function assertOpen(m: { closedAt: Date | null; status: string }) {
  if (m.closedAt) throw new UserError("Mission clôturée : les opérations sont verrouillées. Une correction passe par une régularisation en comptabilité.");
  if (m.status === "annulee") throw new UserError("Mission annulée.");
}

/** Le compteur du véhicule ne recule jamais. */
export async function bumpVehicleMileage(conn: Conn, vehicleId: string | null, km: number | null) {
  if (!vehicleId || km === null) return;
  await conn
    .update(schema.vehicles)
    .set({ mileage: sql`greatest(coalesce(${schema.vehicles.mileage}, 0), ${km})` })
    .where(eq(schema.vehicles.id, vehicleId));
}

export async function missionOperations(missionId: string) {
  const db = await getDb();
  const [revenues, expenses] = await Promise.all([
    db.select().from(schema.missionRevenues).where(eq(schema.missionRevenues.missionId, missionId)).orderBy(asc(schema.missionRevenues.receivedAt)),
    db
      .select({
        e: schema.expenses,
        docs: sql<number>`(select count(*)::int from ${schema.documents} d where d.entity_type = 'expense' and d.entity_id = ${schema.expenses.id})`,
      })
      .from(schema.expenses)
      .where(eq(schema.expenses.missionId, missionId))
      .orderBy(asc(schema.expenses.createdAt)),
  ]);
  return { revenues, expenses };
}

const kmOf = (m: { mileageStart: number | null; mileageEnd: number | null }) =>
  m.mileageStart !== null && m.mileageEnd !== null && m.mileageEnd >= m.mileageStart ? m.mileageEnd - m.mileageStart : null;

/** Bilans des missions clôturées, pour comparer, classer et agréger. */
export async function closedMissionResults(filter: { from?: string; to?: string; kind?: string; vehicleId?: string } = {}) {
  const db = await getDb();
  const conds = [isNotNull(schema.missions.closedAt), ne(schema.missions.status, "annulee")];
  if (filter.kind) conds.push(eq(schema.missions.kind, filter.kind));
  if (filter.vehicleId) conds.push(eq(schema.missions.vehicleId, filter.vehicleId));
  if (filter.from) conds.push(sql`${schema.missions.startAt} >= ${filter.from}::date`);
  if (filter.to) conds.push(sql`${schema.missions.startAt} < (${filter.to}::date + 1)`);
  const missions = await db
    .select({
      m: schema.missions,
      vehicle: sql<string | null>`${schema.vehicles.brand} || ' ' || ${schema.vehicles.model}`,
      driver: schema.drivers.fullName,
    })
    .from(schema.missions)
    .leftJoin(schema.vehicles, eq(schema.vehicles.id, schema.missions.vehicleId))
    .leftJoin(schema.drivers, eq(schema.drivers.id, schema.missions.driverId))
    .where(and(...conds))
    .orderBy(desc(schema.missions.startAt));
  const ids = missions.map((x) => x.m.id);
  if (!ids.length) return [];
  const [revs, exps] = await Promise.all([
    db.select({ missionId: schema.missionRevenues.missionId, kind: schema.missionRevenues.kind, amount: schema.missionRevenues.amount }).from(schema.missionRevenues).where(inArray(schema.missionRevenues.missionId, ids)),
    db
      .select({ missionId: schema.expenses.missionId, category: schema.expenses.category, amountTtc: schema.expenses.amountTtc, status: schema.expenses.status })
      .from(schema.expenses)
      .where(inArray(schema.expenses.missionId, ids)),
  ]);
  return missions.map(({ m, vehicle, driver }) => {
    const km = kmOf(m);
    return {
      mission: m,
      vehicle,
      driver,
      route: routeKey(m.pickup, m.destination),
      km,
      result: missionResult(
        revs.filter((r) => r.missionId === m.id),
        exps.filter((e) => e.missionId === m.id),
        km,
      ),
    };
  });
}

export { kmOf };

export async function missionParcels(missionId: string) {
  const db = await getDb();
  return db.select().from(schema.parcels).where(eq(schema.parcels.missionId, missionId)).orderBy(asc(schema.parcels.createdAt));
}
