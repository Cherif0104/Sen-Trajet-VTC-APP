import Link from "next/link";
import { and, desc, eq, gt, type SQL } from "drizzle-orm";
import { Star } from "lucide-react";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { Card, EmptyState, PageHeader, StatusBadge } from "@/components/app/ui";
import { FilterBar, FilterSelect } from "@/components/app/filter-bar";
import { REVIEW_CRITERIA, REVIEW_STATUSES } from "@/lib/catalog";
import { fdatetime } from "@/lib/format";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { moderateReview } from "@/server/actions/reviews";

export const metadata = { title: "Avis clients" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const FILTERS = [
  { value: "a_moderer", label: "À modérer" },
  { value: "signales", label: "Signalés" },
  { value: "publie", label: "Publiés" },
  { value: "rejete", label: "Refusés" },
];

export default async function ReviewsPage({ searchParams }: PageProps<"/admin/avis">) {
  await requirePermission("reviews.manage");
  const sp = await searchParams;
  const filtre = sp.filtre === undefined ? "a_moderer" : one(sp.filtre);
  const vehicle = one(sp.vehicule);
  const r = schema.vehicleReviews;
  const conds: SQL[] = [];
  if (filtre === "a_moderer") conds.push(eq(r.status, "en_attente"));
  else if (filtre === "signales") conds.push(gt(r.reportCount, 0));
  else if (filtre === "publie" || filtre === "rejete") conds.push(eq(r.status, filtre));
  if (/^[0-9a-f-]{36}$/.test(vehicle)) conds.push(eq(r.vehicleId, vehicle));
  const db = await getDb();
  const rows = await db
    .select({ r, brand: schema.vehicles.brand, model: schema.vehicles.model, vehicleId: schema.vehicles.id, mission: schema.missions.reference, missionId: schema.missions.id })
    .from(r)
    .innerJoin(schema.vehicles, eq(schema.vehicles.id, r.vehicleId))
    .leftJoin(schema.missions, eq(schema.missions.id, r.missionId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(r.createdAt))
    .limit(200);

  return (
    <>
      <PageHeader
        title="Avis clients"
        description="Seuls les clients ayant terminé une prestation peuvent noter le véhicule (7 critères), le service et le chauffeur. Aucun avis n'est publié sans votre validation."
      />
      <FilterBar action="/admin/avis">
        <FilterSelect name="filtre" value={filtre} options={FILTERS} placeholder="Tous les avis" />
        {vehicle && <input type="hidden" name="vehicule" value={vehicle} />}
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState title="Aucun avis dans cette vue" text="Les avis apparaissent ici dès qu'un client les dépose depuis son espace, après une prestation terminée." />
      ) : (
        <div className="space-y-4">
          {rows.map(({ r: x, brand, model, vehicleId, mission, missionId }) => (
            <Card key={x.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    <Link href={`/admin/vehicules/${vehicleId}`} className="hover:text-gold">
                      {brand} {model}
                    </Link>{" "}
                    <span className="font-normal text-muted-foreground">· {x.authorName}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {fdatetime(x.createdAt)}
                    {mission && missionId ? (
                      <>
                        {" "}
                        · mission{" "}
                        <Link href={`/admin/missions/${missionId}`} className="underline-offset-2 hover:underline">
                          {mission}
                        </Link>
                      </>
                    ) : null}
                    {x.verified ? " · client vérifié" : ""}
                  </p>
                </div>
                <StatusBadge list={REVIEW_STATUSES} value={x.status} />
              </div>
              <div className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <p className="flex items-center gap-1 font-medium">
                  <Star className="size-4 fill-gold text-gold" /> Véhicule {x.vehicleRating}/5
                </p>
                {x.serviceRating !== null && <p>Service {x.serviceRating}/5</p>}
                {x.driverRating !== null && <p>Chauffeur {x.driverRating}/5 (non publié dans la note véhicule)</p>}
                {REVIEW_CRITERIA.map((c) => (x.ratings[c.value] ? <p key={c.value} className="text-muted-foreground">{c.label} : {x.ratings[c.value]}/5</p> : null))}
              </div>
              {x.comment && <p className="mt-3 rounded-lg bg-mist p-3 text-sm whitespace-pre-line">{x.comment}</p>}
              {x.reportCount > 0 && (
                <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                  Signalé {x.reportCount} fois · dernier motif : {x.lastReportReason ?? "—"}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {x.status !== "publie" && (
                  <ConfirmActionButton action={moderateReview} fields={{ id: x.id, decision: "publie" }} size="sm">
                    Publier
                  </ConfirmActionButton>
                )}
                {x.status !== "rejete" && (
                  <ConfirmActionButton action={moderateReview} fields={{ id: x.id, decision: "rejete" }} confirm="Refuser cet avis ? Il ne sera pas affiché sur le site." size="sm" variant="outline">
                    Refuser
                  </ConfirmActionButton>
                )}
                {x.reportCount > 0 && x.status === "publie" && (
                  <ConfirmActionButton action={moderateReview} fields={{ id: x.id, decision: "garder" }} size="sm" variant="ghost">
                    Garder l&apos;avis (lever les signalements)
                  </ConfirmActionButton>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
