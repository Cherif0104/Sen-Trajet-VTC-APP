import Link from "next/link";
import { and, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { MessageCircle, Phone } from "lucide-react";
import { DataTable, EmptyState, FilterBar, FilterSelect, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { qOf } from "@/server/queries/admin";
import { PARCEL_PAYMENT_STATUSES, PARCEL_STATUSES } from "@/lib/domain";
import { fcfa, fdatetime } from "@/lib/format";
import { whatsappHref } from "@/lib/phone";

export const metadata = { title: "Colis" };

export default async function ParcelsPage({ searchParams }: PageProps<"/admin/colis">) {
  await requirePermission("missions.manage");
  const sp = await searchParams;
  const q = qOf(sp, "q");
  const status = qOf(sp, "status");
  const db = await getDb();
  const conds: SQL[] = [];
  if (status) conds.push(eq(schema.parcels.status, status));
  if (q) {
    const digits = q.replace(/\D/g, "");
    const like = `%${q}%`;
    conds.push(
      or(
        ilike(schema.parcels.reference, like),
        ilike(schema.parcels.recipientName, like),
        ilike(schema.parcels.senderName, like),
        ...(digits.length >= 4 ? [ilike(schema.parcels.recipientPhone, `%${digits}%`), ilike(schema.parcels.senderPhone, `%${digits}%`)] : []),
      )!,
    );
  }
  const rows = await db
    .select({ p: schema.parcels, mission: schema.missions.reference, pickup: schema.missions.pickup, destination: schema.missions.destination })
    .from(schema.parcels)
    .innerJoin(schema.missions, eq(schema.missions.id, schema.parcels.missionId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(schema.parcels.createdAt))
    .limit(300);
  const waiting = rows.filter((r) => r.p.status === "arrive" || r.p.status === "non_recupere").length;
  const toCollect = rows.filter((r) => r.p.paymentStatus === "a_destination" && r.p.status !== "livre").reduce((s, r) => s + r.p.price, 0);

  return (
    <>
      <PageHeader title="Colis" description="Tous les colis confiés pendant les départs. Recherche par téléphone, nom ou référence." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 md:grid-cols-3 max-md:[&>*:last-child:nth-child(odd)]:col-span-2">
        <StatCard label="Colis listés" value={rows.length} />
        <StatCard label="Arrivés ou non récupérés" value={waiting} href="/admin/colis?status=arrive" />
        <StatCard label="À encaisser à la remise" value={fcfa(toCollect)} />
      </div>
      <FilterBar action="/admin/colis" q={q} placeholder="Téléphone, nom ou COL-…">
        <FilterSelect name="status" value={status} options={PARCEL_STATUSES} placeholder="Tous les statuts" />
      </FilterBar>
      <DataTable
        columns={[
          { key: "r", label: "Colis" },
          { key: "d", label: "Destinataire" },
          { key: "m", label: "Départ" },
          { key: "p", label: "Prix" },
          { key: "s", label: "Statut" },
        ]}
        rows={rows.map(({ p, mission, pickup, destination }) => ({
          key: p.id,
          cells: {
            r: (
              <span className="flex items-center gap-3">
                {p.photoFileId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/files/${p.photoFileId}`} alt="" className="size-10 rounded-md object-cover" />
                ) : (
                  <span className="size-10 rounded-md bg-mist" />
                )}
                <span>
                  <span className="font-mono text-xs">{p.reference}</span>
                  <span className="block text-xs text-muted-foreground">{fdatetime(p.createdAt)}</span>
                </span>
              </span>
            ),
            d: (
              <span>
                {p.recipientName ?? "—"} · {p.destinationCity}
                <span className="mt-1 flex gap-2 text-xs">
                  <a href={`tel:${p.recipientPhone}`} className="inline-flex items-center gap-1 text-gold hover:underline">
                    <Phone className="size-3" /> {p.recipientPhone}
                  </a>
                  <a href={whatsappHref(p.recipientPhone)} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-gold hover:underline">
                    <MessageCircle className="size-3" /> WhatsApp
                  </a>
                </span>
              </span>
            ),
            m: (
              <Link href={`/admin/missions/${p.missionId}`} className="hover:text-gold">
                {mission}
                <span className="block text-xs text-muted-foreground">{[pickup, destination].filter(Boolean).join(" → ")}</span>
              </Link>
            ),
            p: (
              <span>
                {fcfa(p.price)}
                <span className="block">
                  <StatusBadge list={PARCEL_PAYMENT_STATUSES} value={p.paymentStatus} />
                </span>
              </span>
            ),
            s: <StatusBadge list={PARCEL_STATUSES} value={p.status} />,
          },
        }))}
        empty={<EmptyState title="Aucun colis" text="Les colis s'enregistrent depuis la fiche d'un départ (mission), au bureau ou par le chauffeur." />}
      />
    </>
  );
}
