import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { FileText, Mail, Pencil, Phone } from "lucide-react";
import { OwnerForm } from "@/components/app/owner-form";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { PersonAvatar } from "@/components/app/person-avatar";
import { PhotoUploadForm } from "@/components/app/photo-upload-form";
import { AccessQuickSend, SpaceAccess } from "@/components/app/space-access";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { WhatsAppComposer } from "@/components/app/whatsapp-composer";
import { PartnerPaymentForm } from "@/components/app/partner-payment-form";
import { FileLink } from "@/components/app/file-actions";
import { PartnerFleet } from "@/components/app/partner-fleet";
import { spaceAccessProps } from "@/server/access";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { getSettings } from "@/server/settings";
import { deletePartnerPayment } from "@/server/actions/partner-payments";
import { partnerFleet } from "@/server/queries/partners";
import { CONTRACT_STATUSES, OWNER_PAYOUT_CATEGORIES, OWNER_STATUSES, SUBMISSION_STATUSES, contractTypeLabel, paymentCategoryLabel, paymentMethodLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { payoutRates, ratesLabel } from "@/lib/payouts";
import { partnerTemplates, payoutTemplates } from "@/lib/whatsapp";
import { SITE_URL } from "@/lib/site";

export default async function OwnerDetail({ params }: PageProps<"/admin/proprietaires/[id]">) {
  const user = await requirePermission("owners.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [o] = await db.select().from(schema.owners).where(eq(schema.owners.id, id)).limit(1);
  if (!o) notFound();
  const [access, subs, fleet, contracts, payments, settings] = await Promise.all([
    spaceAccessProps("proprietaire", o),
    db.select().from(schema.ownerSubmissions).where(eq(schema.ownerSubmissions.ownerId, id)).orderBy(desc(schema.ownerSubmissions.createdAt)),
    partnerFleet({ ownerId: id }),
    db.select().from(schema.contracts).where(eq(schema.contracts.ownerId, id)).orderBy(desc(schema.contracts.createdAt)),
    db.select().from(schema.payments).where(eq(schema.payments.ownerId, id)).orderBy(desc(schema.payments.paidAt), desc(schema.payments.createdAt)).limit(200),
    getSettings(),
  ]);
  const finance = can(user.role, "finance.manage");
  const out = payments.filter((p) => p.direction === "decaissement");
  const sum = (list: typeof out) => list.reduce((s, p) => s + p.amount, 0);
  const totals = {
    paid: sum(out.filter((p) => p.category !== "caution")),
    deposits: sum(out.filter((p) => p.category === "caution")),
    advances: sum(out.filter((p) => p.category === "avance")),
    vat: out.reduce((s, p) => s + p.taxAmount, 0),
  };
  const rates = Object.fromEntries(OWNER_PAYOUT_CATEGORIES.map((c) => [c.value, payoutRates(c.value, settings.payouts, o)]));
  const contractOptions = contracts.map((c) => ({ value: c.id, label: `${c.number} · ${c.title}` }));
  const contractNumber = new Map(contracts.map((c) => [c.id, c.number]));
  const today = new Date().toISOString().slice(0, 10);
  const spaceUrl = o.userId ? `${SITE_URL}/proprietaire/paiements` : null;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/proprietaires", label: "Propriétaires" }}
        title={o.companyName ? `${o.fullName} · ${o.companyName}` : o.fullName}
        description={o.userId ? "Espace propriétaire actif" : "Pas encore d'espace propriétaire"}
        actions={<AccessQuickSend {...access} />}
      />

      <div className="mb-6 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi label="Versé (hors cautions)" value={fcfa(totals.paid)} />
        <Kpi label="Dont avances" value={fcfa(totals.advances)} />
        <Kpi label="Cautions versées" value={fcfa(totals.deposits)} />
        <Kpi label="TVA versée" value={totals.vat ? fcfa(totals.vat) : "Aucune"} hint={`Par défaut : ${ratesLabel(rates.reversement)}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="min-w-0 space-y-6">
          <Card title={`Paiements au partenaire (${out.length})`}>
            {finance && (
              <details className="group mb-5 rounded-xl border border-gold/40 bg-gold/5 p-3" open={out.length === 0}>
                <summary className="cursor-pointer list-none text-sm font-semibold text-ink">
                  <span className="text-gold">+</span> Enregistrer un paiement (forfait, traite, avance, caution…)
                </summary>
                <div className="mt-4">
                  <PartnerPaymentForm ownerId={o.id} contracts={contractOptions} rates={rates} today={today} />
                </div>
              </details>
            )}
            {out.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun paiement enregistré pour ce partenaire.</p>
            ) : (
              <ul className="-my-3 divide-y divide-border">
                {out.map((p) => {
                  const label = paymentCategoryLabel(p.category) || "Reversement";
                  const base = p.baseAmount ?? p.amount;
                  return (
                    <li key={p.id} className="space-y-2 py-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium">
                            {label} <span className="font-normal text-muted-foreground">· {fdate(p.paidAt)}</span>
                          </p>
                          <p className="text-xs break-words text-muted-foreground">
                            {paymentMethodLabel(p.method)}
                            {p.reference ? ` · réf. ${p.reference}` : ""}
                            {p.contractId && contractNumber.get(p.contractId) ? ` · contrat ${contractNumber.get(p.contractId)}` : ""}
                          </p>
                          {p.notes && <p className="mt-1 text-xs break-words">{p.notes}</p>}
                          {(p.taxAmount > 0 || p.withholdingAmount > 0) && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Convenu {fcfa(base)}
                              {p.taxAmount ? ` + TVA ${fcfa(p.taxAmount)}` : ""}
                              {p.withholdingAmount ? ` - retenue ${fcfa(p.withholdingAmount)}` : ""}
                            </p>
                          )}
                        </div>
                        <p className="shrink-0 font-semibold">{fcfa(p.amount)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <WhatsAppComposer
                          kind="versement"
                          id={p.id}
                          phone={o.phone}
                          recipient="du partenaire"
                          size="sm"
                          label="Confirmer par WhatsApp"
                          templates={payoutTemplates({ name: o.fullName, label, amount: p.amount, base, vat: p.taxAmount, withholding: p.withholdingAmount, paidAt: p.paidAt, method: paymentMethodLabel(p.method), reference: p.reference, notes: p.notes, spaceUrl })}
                        />
                        {p.proofFileId && (
                          <FileLink src={`/api/files/${p.proofFileId}`} title="Justificatif" className="text-xs text-gold hover:underline">
                            Justificatif
                          </FileLink>
                        )}
                        {finance && (
                          <ConfirmActionButton action={deletePartnerPayment} fields={{ id: p.id }} confirm={`Supprimer ce paiement de ${fcfa(p.amount)} du ${fdate(p.paidAt)} ? Il disparaît aussi de la comptabilité et de l'espace du partenaire.`} size="xs" variant="ghost" className="text-destructive">
                            Supprimer
                          </ConfirmActionButton>
                        )}
                      </div>
                      {finance && (
                        <details className="rounded-xl border border-border p-3">
                          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-gold">
                            <Pencil className="size-3.5" /> Modifier ou ajouter une note
                          </summary>
                          <div className="mt-3">
                            <PartnerPaymentForm ownerId={o.id} contracts={contractOptions} rates={rates} today={today} payment={p} />
                          </div>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <PartnerFleet
            rows={fleet}
            internal={finance}
            newContractHref={can(user.role, "contracts.manage") ? (v, t) => `/admin/contrats/nouveau?proprietaire=${o.id}&vehicule=${v}&type=${t}` : undefined}
          />

          <Card
            title="Contrats"
            actions={
              can(user.role, "contracts.manage") && (
                <a href={`/admin/contrats/nouveau?proprietaire=${o.id}`} className="text-sm text-gold hover:underline">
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
                    <a href={`/admin/contrats/${c.id}`} className="flex items-center justify-between gap-2 py-2.5 hover:text-gold">
                      <span className="min-w-0">
                        <span className="block truncate">
                          {c.number} · {c.title}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {contractTypeLabel(c.type)}
                          {c.amount ? ` · ${fcfa(c.amount)} / mois` : ""}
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
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Contacter le partenaire">
            <div className="mb-3 flex items-center gap-3">
              <PersonAvatar name={o.fullName} fileId={o.photoFileId} size="lg" />
              <div className="min-w-0 text-sm">
                <p className="truncate font-semibold">{o.fullName}</p>
                <StatusBadge list={OWNER_STATUSES} value={o.status} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <WhatsAppComposer kind="proprietaire" id={o.id} phone={o.phone} recipient="du partenaire" label="Écrire sur WhatsApp" templates={partnerTemplates(o.fullName)} />
              {o.phone && (
                <a href={`tel:${o.phone.replace(/\s/g, "")}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:border-gold">
                  <Phone className="size-4" /> Appeler
                </a>
              )}
              {o.email && (
                <a href={`mailto:${o.email}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:border-gold">
                  <Mail className="size-4" /> E-mail
                </a>
              )}
              <Link href={`/admin/documents/nouveau?proprietaire=${o.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm hover:border-gold">
                <FileText className="size-4" /> Proposition ou courrier
              </Link>
            </div>
            {o.payoutDetails && (
              <p className="mt-3 rounded-lg bg-mist p-2 text-xs break-words">
                <span className="font-medium">Coordonnées de paiement :</span> {o.payoutDetails}
              </p>
            )}
          </Card>

          <Card title="Accès à l'espace propriétaire">
            <SpaceAccess {...access} />
          </Card>

          {subs.length > 0 && (
            <Card title="Véhicules proposés">
              <ul className="-my-2 divide-y divide-border text-sm">
                {subs.map((s) => (
                  <li key={s.id}>
                    <a href={`/admin/proprietaires/soumissions/${s.id}`} className="flex items-center justify-between gap-2 py-2.5 hover:text-gold">
                      <span>
                        {s.brand} {s.model} <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">{s.reference}</span>
                      </span>
                      <StatusBadge list={SUBMISSION_STATUSES} value={s.status} />
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Fiche du partenaire">
            <details>
              <summary className="cursor-pointer list-none text-sm font-medium text-gold">Modifier la fiche, la photo et les taux de TVA ou de retenue</summary>
              <div className="mt-4 space-y-5">
                <PhotoUploadForm target="owner" id={o.id} />
                <OwnerForm owner={o} />
              </div>
            </details>
          </Card>
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-white p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-semibold">{value}</p>
      {hint && <p className="mt-0.5 text-[0.7rem] text-muted-foreground">{hint}</p>}
    </div>
  );
}
