import Link from "next/link";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { desc, eq } from "drizzle-orm";
import { DriverForm } from "@/components/app/driver-form";
import { Card, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { can } from "@/lib/permissions";
import { AccessQuickSend, SpaceAccess } from "@/components/app/space-access";
import { spaceAccessProps } from "@/server/access";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { MISSION_STATUSES } from "@/lib/domain";
import { fdatetime } from "@/lib/format";

export default async function DriverDetail({ params }: PageProps<"/admin/chauffeurs/[id]">) {
  const user = await requirePermission("drivers.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [d] = await db.select().from(schema.drivers).where(eq(schema.drivers.id, id)).limit(1);
  const access = d ? await spaceAccessProps("chauffeur", d) : null;
  if (!d) notFound();
  const missions = await db.select().from(schema.missions).where(eq(schema.missions.driverId, id)).orderBy(desc(schema.missions.startAt)).limit(30);
  const now = new Date();
  const upcoming = missions.filter((m) => !!m.startAt && m.startAt >= now && m.status !== "annulee").length;
  const done = missions.filter((m) => m.status === "terminee").length;
  const toClose = missions.filter((m) => !m.closedAt && m.status !== "annulee" && (m.endAt ?? m.startAt ?? now) < now).length;
  return (
    <>
      <PageHeader
        back={{ href: "/admin/chauffeurs", label: "Chauffeurs" }}
        title={d.fullName}
        description={d.userId ? "Compte espace chauffeur rattaché" : "Aucun compte espace chauffeur rattaché"}
        actions={
          <>
            {access && <AccessQuickSend {...access} />}
            {d.phone && (
              <ButtonLink href={`tel:${d.phone.replace(/\s/g, "")}`} variant="outline">
                <Phone className="size-4" /> Appeler
              </ButtonLink>
            )}
            {can(user.role, "missions.manage") && <ButtonLink href={`/admin/missions/nouvelle?chauffeur=${d.id}`}>Affecter une mission</ButtonLink>}
          </>
        }
      />
      <div className="mb-6 grid grid-cols-3 gap-3 md:gap-4">
        <StatCard label="À venir" value={upcoming} />
        <StatCard label="Terminées" value={done} hint="30 dernières" />
        <StatCard label="À clôturer" value={toClose} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card className="order-last xl:order-none" title="Fiche">
          <DriverForm driver={d} />
        </Card>
        <div className="min-w-0 space-y-6">
          {access && (
            <Card title="Accès à l'espace chauffeur">
              <SpaceAccess {...access} />
            </Card>
          )}
          <Card title="Missions">
            {missions.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune mission affectée.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {missions.map((m) => (
                  <li key={m.id}>
                    <Link href={`/admin/missions/${m.id}`} className="flex items-center justify-between gap-2 py-1 hover:text-gold">
                      <span>
                        {fdatetime(m.startAt)}
                        <span className="block text-xs text-muted-foreground">{[m.pickup, m.destination].filter(Boolean).join(" → ")}</span>
                      </span>
                      <StatusBadge list={MISSION_STATUSES} value={m.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
