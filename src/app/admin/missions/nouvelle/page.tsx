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
  const quoteId = typeof sp.devis === "string" && /^[0-9a-f-]{36}$/.test(sp.devis) ? sp.devis : undefined;
  const uuid = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : undefined);
  const preset = { customerId: uuid(sp.client), vehicleId: uuid(sp.vehicule), driverId: uuid(sp.chauffeur) };
  const db = await getDb();
  const kind = MISSION_KINDS.find((k) => k.value === sp.type)?.value;
  const [customers, vehicles, drivers, contracts, r, q] = await Promise.all([
    customerOptions(),
    vehicleOptions(),
    driverOptions(),
    serviceContractOptions(),
    requestId ? db.select().from(schema.requests).where(eq(schema.requests.id, requestId)).then((x) => x[0]) : undefined,
    quoteId ? db.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId)).then((x) => x[0]) : undefined,
  ]);
  const sim = q?.pricing as { mode?: string; vehicleId?: string; days?: number; zone?: string; km?: number; origin?: string; destination?: string; startDate?: string; endDate?: string } | null | undefined;
  const dt = (d: string | null, t: string | null) => (d ? `${d}T${t && /^\d{2}:\d{2}$/.test(t) ? t : "08:00"}` : undefined);
  return (
    <>
      <PageHeader back={q ? { href: `/admin/devis/${q.id}`, label: `Devis ${q.number}` } : r ? { href: `/admin/demandes/${r.id}`, label: `Demande ${r.reference}` } : { href: "/admin/missions", label: "Missions" }} title={kind === "voyage_commercial" ? "Nouveau voyage commercial" : "Nouvelle mission"} />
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
              : q
                ? {
                    kind: "location",
                    requestId: q.requestId ?? undefined,
                    customerId: q.customerId ?? undefined,
                    vehicleId: sim?.vehicleId ?? undefined,
                    expectedRevenue: q.subtotal,
                    ...(sim?.mode === "express"
                      ? { pickup: sim.origin ?? undefined, destination: sim.destination ?? undefined, startAt: dt(sim.startDate ?? null, null), endAt: dt(sim.endDate ?? null, "20:00") }
                      : {}),
                    notes: sim?.days ? `Selon devis ${q.number} : ${sim.days} jour(s), ${sim.km ?? 0} km estimés${sim.zone === "dakar" ? " (Dakar)" : " (hors Dakar)"}.` : `Selon devis ${q.number}.`,
                  }
                : { kind: kind ?? "location", ...preset, ...(kind === "voyage_commercial" ? { pickup: "Dakar" } : {}) }
          }
        />
      </Card>
    </>
  );
}
