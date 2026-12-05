import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { OwnerForm } from "@/components/app/owner-form";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { PersonAvatar } from "@/components/app/person-avatar";
import { PhotoUploadForm } from "@/components/app/photo-upload-form";
import { AccessQuickSend, SpaceAccess } from "@/components/app/space-access";
import { spaceAccessProps } from "@/server/access";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import {
  CONTRACT_STATUSES,
  SUBMISSION_STATUSES,
  contractTypeLabel,
  paymentCategoryLabel,
  paymentMethodLabel,
} from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { FileLink } from "@/components/app/file-actions";
import {
  OwnerMoneySummary,
  PartnerFleet,
} from "@/components/app/partner-fleet";
import { ownerMoneyByCategory, partnerFleet } from "@/server/queries/partners";

export default async function OwnerDetail({
  params,
}: PageProps<"/admin/proprietaires/[id]">) {
  const user = await requirePermission("owners.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [o] = await db
    .select()
    .from(schema.owners)
    .where(eq(schema.owners.id, id))
    .limit(1);
  if (!o) notFound();
  const [access, subs, fleet, contracts, payments, byNature] =
    await Promise.all([
      spaceAccessProps("proprietaire", o),
      db
        .select()
        .from(schema.ownerSubmissions)
        .where(eq(schema.ownerSubmissions.ownerId, id))
        .orderBy(desc(schema.ownerSubmissions.createdAt)),
      partnerFleet({ ownerId: id }),
      db
        .select()
        .from(schema.contracts)
        .where(eq(schema.contracts.ownerId, id))
        .orderBy(desc(schema.contracts.createdAt)),
      db
        .select()
        .from(schema.payments)
        .where(eq(schema.payments.ownerId, id))
        .orderBy(desc(schema.payments.paidAt))
        .limit(30),
      ownerMoneyByCategory(id),
    ]);
  const internal = can(user.role, "finance.manage");
  const paid = payments
    .filter((p) => p.direction === "decaissement")
    .reduce((s, p) => s + p.amount, 0);
  return (
    <>
      <PageHeader
        back={{ href: "/admin/proprietaires", label: "Propriétaires" }}
        title={o.fullName}
        description={
          o.userId
            ? "Compte espace propriétaire actif"
            : "Pas de compte espace propriétaire"
        }
        actions={<AccessQuickSend {...access} />}
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Fiche">
          <div className="mb-5 flex items-center gap-4">
            <PersonAvatar name={o.fullName} fileId={o.photoFileId} size="lg" />
            <div className="min-w-0 flex-1">
              <PhotoUploadForm target="owner" id={o.id} />
            </div>
          </div>
          <OwnerForm owner={o} />
        </Card>
        <div className="space-y-6">
          <Card title="Accès à l'espace propriétaire">
            <SpaceAccess {...access} />
          </Card>
          <Card title="Véhicules proposés">
            {subs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Aucune proposition.
              </p>
            ) : (
              <ul className="-my-2 divide-y divide-border text-sm">
                {subs.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`/admin/proprietaires/soumissions/${s.id}`}
                      className="flex items-center justify-between gap-2 py-2.5 hover:text-gold"
                    >
                      <span>
                        {s.brand} {s.model}{" "}
                        <span className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                          {s.reference}
                        </span>
                      </span>
                      <StatusBadge
                        list={SUBMISSION_STATUSES}
                        value={s.status}
                      />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <PartnerFleet
            rows={fleet}
            internal={internal}
            newContractHref={
              can(user.role, "contracts.manage")
                ? (v, t) =>
                    `/admin/contrats/nouveau?proprietaire=${o.id}&vehicule=${v}&type=${t}`
                : undefined
            }
          />
          <Card
            title="Contrats"
            actions={
              can(user.role, "contracts.manage") && (
                <a
                  href={`/admin/contrats/nouveau?proprietaire=${o.id}`}
                  className="text-sm text-gold hover:underline"
                >
                  Nouveau contrat
                </a>
              )
            }
          >
            {contracts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun contrat.</p>
            ) : (
              <ul className="-my-2 divide-y divide-border text-sm">
                {contracts.map((c) => (
                  <li key={c.id}>
                    <a
                      href={`/admin/contrats/${c.id}`}
                      className="flex items-center justify-between gap-2 py-2.5 hover:text-gold"
                    >
                      <span>
                        {c.number} · {c.title}
                        <span className="block text-xs text-muted-foreground">
                          {contractTypeLabel(c.type)}
                          {c.endDate ? ` · jusqu'au ${fdate(c.endDate)}` : ""}
                        </span>
                      </span>
                      <StatusBadge list={CONTRACT_STATUSES} value={c.status} />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card
            title={`Avances et reversements (${fcfa(paid)})`}
            actions={
              can(user.role, "finance.manage") && (
                <a
                  href={`/admin/finances?proprietaire=${o.id}#reversement`}
                  className="text-sm text-gold hover:underline"
                >
                  Enregistrer
                </a>
              )
            }
          >
            {payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Aucun reversement enregistré.
              </p>
            ) : (
              <>
                <OwnerMoneySummary rows={byNature} />
                <ul className="-my-2 divide-y divide-border text-sm">
                  {payments.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between py-2.5"
                    >
                      <span>
                        {fdate(p.paidAt)} ·{" "}
                        {paymentCategoryLabel(p.category) || "Reversement"} ·{" "}
                        {paymentMethodLabel(p.method)}
                        {p.reference && (
                          <span className="block text-xs text-muted-foreground">
                            {p.reference}
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-3">
                        {p.proofFileId && (
                          <FileLink
                            src={`/api/files/${p.proofFileId}`}
                            title="Justificatif"
                            className="text-xs text-gold hover:underline"
                          >
                            Justificatif
                          </FileLink>
                        )}
                        <span className="font-medium">{fcfa(p.amount)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
