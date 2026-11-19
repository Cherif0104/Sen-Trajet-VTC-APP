import { notFound } from "next/navigation";
import { and, eq, notInArray } from "drizzle-orm";
import { RouteMode } from "@/components/app/route-mode";
import { PageHeader } from "@/components/app/ui";
import { requireRole } from "@/server/auth";
import { getDb, schema } from "@/server/db";

export const metadata = { title: "Mode route" };

export default async function RoutePage({ params }: PageProps<"/chauffeur/route/[id]">) {
  const user = await requireRole("chauffeur");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [m] = await db
    .select({ id: schema.missions.id, reference: schema.missions.reference, pickup: schema.missions.pickup, destination: schema.missions.destination })
    .from(schema.missions)
    .innerJoin(schema.drivers, eq(schema.drivers.id, schema.missions.driverId))
    .where(and(eq(schema.missions.id, id), eq(schema.drivers.userId, user.id)))
    .limit(1);
  if (!m) notFound();
  const parcels = await db
    .select()
    .from(schema.parcels)
    .where(and(eq(schema.parcels.missionId, m.id), notInArray(schema.parcels.status, ["livre", "incident"])));
  return (
    <>
      <PageHeader back={{ href: `/chauffeur/missions/${m.id}`, label: "Retour à la mission" }} title={`Mode route · ${[m.pickup, m.destination].filter(Boolean).join(" → ") || m.reference}`} description={`${parcels.length} colis à remettre`} />
      <RouteMode
        missionId={m.id}
        parcels={parcels.map((p) => ({
          id: p.id,
          reference: p.reference,
          recipientName: p.recipientName,
          recipientPhone: p.recipientPhone,
          destinationCity: p.destinationCity,
          destinationDetail: p.destinationDetail,
          destLat: p.destLat,
          destLng: p.destLng,
          pieces: p.pieces,
          description: p.description,
          photoFileId: p.photoFileId,
          toCollect: p.paymentStatus === "a_destination" ? p.price : 0,
        }))}
      />
    </>
  );
}
