import Link from "next/link";
import { Card, EmptyState, PageHeader, StatusBadge } from "@/components/app/ui";
import { ReviewForm } from "@/components/app/review-form";
import { REVIEW_STATUSES } from "@/lib/catalog";
import { fdate } from "@/lib/format";
import { requireRole } from "@/server/auth";
import { myReviewableMissions } from "@/server/queries/client";

export const metadata = { title: "Mes avis" };

export default async function MyReviewsPage() {
  const user = await requireRole("client");
  const missions = await myReviewableMissions(user);
  const todo = missions.filter((m) => !m.reviewStatus);
  const done = missions.filter((m) => m.reviewStatus);
  return (
    <>
      <PageHeader title="Mes avis" description="Après chaque prestation terminée, notez le véhicule, le service et le chauffeur. Un avis par prestation, publié après vérification." />
      {missions.length === 0 ? (
        <EmptyState title="Aucune prestation terminée" text="Vous pourrez donner votre avis ici dès qu'une de vos prestations sera terminée." />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <div className="space-y-6">
            {todo.length === 0 && (
              <Card>
                <p className="text-sm text-muted-foreground">Merci : vous avez donné votre avis sur toutes vos prestations terminées.</p>
              </Card>
            )}
            {todo.map((m) => (
              <Card key={m.id} title={`${m.vehicleName} · ${m.startAt ? fdate(m.startAt) : m.reference}`}>
                <p className="mb-4 text-xs text-muted-foreground">Prestation {m.reference}</p>
                <ReviewForm missionId={m.id} hasDriver={m.hasDriver} />
              </Card>
            ))}
          </div>
          <Card title="Avis déjà donnés" className="h-fit">
            {done.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun pour l&apos;instant.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {done.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3">
                    <span>
                      {m.published && m.reviewStatus === "publie" ? (
                        <Link href={`/vehicules/${m.vehicleSlug}#avis`} className="font-medium hover:text-gold">
                          {m.vehicleName}
                        </Link>
                      ) : (
                        <span className="font-medium">{m.vehicleName}</span>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {m.reference}
                        {m.startAt ? ` · ${fdate(m.startAt)}` : ""}
                      </span>
                    </span>
                    <StatusBadge list={REVIEW_STATUSES} value={m.reviewStatus!} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
