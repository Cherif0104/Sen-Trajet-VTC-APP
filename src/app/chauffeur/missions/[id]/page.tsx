import { notFound } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { MapPin } from "lucide-react";
import { MissionBalance, MissionOperations } from "@/components/app/mission-operations";
import { PageHeader, StatusBadge } from "@/components/app/ui";
import { requireRole } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { kmOf, missionOperations } from "@/server/missions";
import { MISSION_KINDS, MISSION_STATUSES } from "@/lib/domain";
import { fdatetime } from "@/lib/format";

export const metadata = { title: "Recettes et dépenses de la mission" };

export default async function DriverMission({ params }: PageProps<"/chauffeur/missions/[id]">) {
  const user = await requireRole("chauffeur");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [row] = await db
    .select({ m: schema.missions, vehicle: sql<string | null>`${schema.vehicles.brand} || ' ' || ${schema.vehicles.model}` })
    .from(schema.missions)
    .innerJoin(schema.drivers, eq(schema.drivers.id, schema.missions.driverId))
    .leftJoin(schema.vehicles, eq(schema.vehicles.id, schema.missions.vehicleId))
    .where(and(eq(schema.missions.id, id), eq(schema.drivers.userId, user.id)))
    .limit(1);
  if (!row) notFound();
  const { m, vehicle } = row;
  const ops = await missionOperations(m.id);
  const open = !m.closedAt && m.status !== "annulee";
  return (
    <>
      <PageHeader
        back={{ href: "/chauffeur", label: "Mes missions" }}
        title={[m.pickup, m.destination].filter(Boolean).join(" → ") || m.reference}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge list={MISSION_KINDS} value={m.kind} />
            <StatusBadge list={MISSION_STATUSES} value={m.status} />
            <span className="flex items-center gap-1">
              <MapPin className="size-3.5 text-gold" />
              {fdatetime(m.startAt)}
              {vehicle ? ` · ${vehicle}` : ""}
            </span>
          </span>
        }
      />
      <div className="mb-6">
        <MissionBalance ops={ops} km={kmOf(m)} compact />
      </div>
      {!open && <p className="mb-4 rounded-xl bg-mist p-3 text-sm">Mission clôturée par l&apos;exploitation : les opérations sont verrouillées.</p>}
      <MissionOperations missionId={m.id} ops={ops} open={open} defaultRevenueKind={m.kind === "voyage_commercial" ? "places" : "prestation"} />
    </>
  );
}
