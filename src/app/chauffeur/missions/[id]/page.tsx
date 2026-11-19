import { notFound } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { MapPin } from "lucide-react";
import { MissionBalance, MissionOperations } from "@/components/app/mission-operations";
import { ParcelForm } from "@/components/app/parcel-forms";
import { ParcelList } from "@/components/app/parcel-list";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { requireRole } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { kmOf, missionOperations, missionParcels } from "@/server/missions";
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
  const [ops, parcels] = await Promise.all([missionOperations(m.id), missionParcels(m.id)]);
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
      <div className="mb-6 space-y-3">
        <MissionBalance ops={ops} km={kmOf(m)} compact />
        {parcels.some((p) => !["livre", "incident"].includes(p.status)) && (
          <ButtonLink href={`/chauffeur/route/${m.id}`} className="w-full">
            Mode route : rappels des colis à l&apos;approche
          </ButtonLink>
        )}
      </div>
      {!open && <p className="mb-4 rounded-xl bg-mist p-3 text-sm">Mission clôturée par l&apos;exploitation : les opérations sont verrouillées.</p>}
      <MissionOperations missionId={m.id} ops={ops} open={open} defaultRevenueKind={m.kind === "voyage_commercial" ? "places" : "prestation"} />

      <Card title={`Colis de ce départ (${parcels.length})`} className="mt-6">
        <ParcelList parcels={parcels} />
        {open && (
          <details className="mt-4 rounded-xl border border-border p-4" open={parcels.length === 0}>
            <summary className="cursor-pointer text-sm font-semibold">Ajouter un colis</summary>
            <div className="mt-3">
              <ParcelForm missionId={m.id} pickup={m.pickup} destination={m.destination} />
            </div>
          </details>
        )}
      </Card>
    </>
  );
}
