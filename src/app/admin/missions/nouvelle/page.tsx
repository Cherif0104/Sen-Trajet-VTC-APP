import { eq } from "drizzle-orm";
import { MissionForm } from "@/components/app/mission-form";
import { Card, PageHeader } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { customerOptions, driverOptions, serviceContractOptions, vehicleOptions } from "@/server/queries/admin";
import { MISSION_KINDS } from "@/lib/domain";

export const metadata = { title: "Nouvelle mission" };

export default async function NewMission({ searchParams }: PageProps<"/admin/missions/nouvelle">) {
  await requirePermission("missions.manage");
  const sp = await searchParams;
  const requestId = typeof sp.demande === "string" && /^[0-9a-f-]{36}$/.test(sp.demande) ? sp.demande : undefined;
  const db = await getDb();
  const kind = MISSION_KINDS.find((k) => k.value === sp.type)?.value;
  const [customers, vehicles, drivers, contracts, r] = await Promise.all([
    customerOptions(),
    vehicleOptions(),
    driverOptions(),
    serviceContractOptions(),
    requestId ? db.select().from(schema.requests).where(eq(schema.requests.id, requestId)).then((x) => x[0]) : undefined,
  ]);
  const dt = (d: string | null, t: string | null) => (d ? `${d}T${t && /^\d{2}:\d{2}$/.test(t) ? t : "08:00"}` : undefined);
  return (
    <>
      <PageHeader back={r ? { href: `/admin/demandes/${r.id}`, label: `Demande ${r.reference}` } : { href: "/admin/missions", label: "Missions" }} title={kind === "voyage_commercial" ? "Nouveau voyage commercial" : "Nouvelle mission"} />
      <Card>
        <MissionForm
          options={{ customers, vehicles, drivers, contracts }}
          defaults={
            r
              ? {
                  kind: "location",
                  requestId: r.id,
                  customerId: r.customerId ?? undefined,
                  vehicleId: r.vehicleId ?? undefined,
                  startAt: dt(r.startDate, r.startTime),
                  endAt: dt(r.endDate, r.endTime),
                  pickup: r.pickup ?? undefined,
                  destination: r.destination ?? undefined,
                  notes: r.passengers ? `${r.passengers} passager(s).` : undefined,
                }
              : { kind: kind ?? "location", ...(kind === "voyage_commercial" ? { pickup: "Dakar" } : {}) }
          }
        />
      </Card>
    </>
  );
}
