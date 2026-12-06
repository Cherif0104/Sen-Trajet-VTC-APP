import Image from "next/image";
import { notFound } from "next/navigation";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { ArrowDown, ArrowUp, ExternalLink, Star } from "lucide-react";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { VehicleForm } from "@/components/app/vehicle-form";
import { FileInput } from "@/components/file-input";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextField } from "@/components/forms";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { can } from "@/lib/permissions";
import { RelatedLinks } from "@/components/app/related-links";
import { closedMissionResults } from "@/server/missions";
import { getDb, schema } from "@/server/db";
import { ownerOptions, supplierOptions } from "@/server/queries/admin";
import { vehicleFormOptions } from "@/server/queries/catalog-admin";
import { availabilityFor } from "@/server/availability";
import { availabilityLabel, isBookable, reviewSummary, UNAVAILABILITY_REASONS, unavailabilityReasonLabel, VEHICLE_VIEWS } from "@/lib/catalog";
import {
  approveVehiclePublication,
  archiveVehicle,
  deleteUnavailability,
  deleteVehicleImage,
  moveVehicleImage,
  saveUnavailability,
  setVehicleCover,
  updateVehicleImage,
  uploadVehicleImages,
} from "@/server/actions/admin-fleet";
import { CONTRACT_FOR_OWNERSHIP, CONTRACT_STATUSES, contractTypeLabel, vehicleOwnershipLabel, MAINTENANCE_STATUSES, maintenanceTypeLabel, MISSION_STATUSES, PUBLICATION_STATUSES } from "@/lib/domain";
import { fcfa, fdate, fdatetime } from "@/lib/format";
import { CustomerField } from "@/components/app/customer-field";

export default async function VehicleDetail({ params }: PageProps<"/admin/vehicules/[id]">) {
  const user = await requirePermission("vehicles.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = await getDb();
  const [v] = await db.select().from(schema.vehicles).where(eq(schema.vehicles.id, id)).limit(1);
  if (!v) notFound();
  const [{ categories, features }, owners, vf, images, maint, missions, suppliers, profile, results, unavail, reviews, avail] = await Promise.all([
    vehicleFormOptions(),
    ownerOptions(),
    db.select({ id: schema.vehicleFeatures.featureId }).from(schema.vehicleFeatures).where(eq(schema.vehicleFeatures.vehicleId, id)),
    db.select().from(schema.vehicleImages).where(eq(schema.vehicleImages.vehicleId, id)).orderBy(asc(schema.vehicleImages.sortOrder)),
    db.select().from(schema.maintenance).where(eq(schema.maintenance.vehicleId, id)).orderBy(desc(schema.maintenance.scheduledDate)).limit(10),
    db.select().from(schema.missions).where(eq(schema.missions.vehicleId, id)).orderBy(desc(schema.missions.startAt)).limit(10),
    supplierOptions(),
    db.select({ id: schema.pricingProfiles.id }).from(schema.pricingProfiles).where(eq(schema.pricingProfiles.vehicleId, id)).then((x) => x[0]),
    closedMissionResults({ vehicleId: id }),
    db.select().from(schema.vehicleUnavailability).where(eq(schema.vehicleUnavailability.vehicleId, id)).orderBy(desc(schema.vehicleUnavailability.startDate)).limit(20),
    db.select().from(schema.vehicleReviews).where(eq(schema.vehicleReviews.vehicleId, id)),
    availabilityFor([v]).then((m) => m.get(v.id) ?? "sur_reservation"),
  ]);
  const linked = [...new Set(unavail.map((u) => u.customerId).filter((x): x is string => !!x))];
  const customerNames = new Map(
    (linked.length ? await db.select({ id: schema.customers.id, fullName: schema.customers.fullName, companyName: schema.customers.companyName }).from(schema.customers).where(inArray(schema.customers.id, linked)) : []).map((c) => [c.id, c.companyName ?? c.fullName]),
  );
  const today = new Date().toISOString().slice(0, 10);
  const summary = reviewSummary(reviews.filter((r) => r.status === "publie"));
  const pendingReviews = reviews.filter((r) => r.status === "en_attente").length;
  const canPublish = can(user.role, "vehicles.publish");
  const net = results.reduce((s, r) => s + r.result.net, 0);
  const owner = v.ownerId ? owners.find((o) => o.value === v.ownerId) : undefined;
  const supplier = v.supplierId ? suppliers.find((o) => o.value === v.supplierId) : undefined;
  const contracts = await db
    .select({ id: schema.contracts.id, number: schema.contracts.number, title: schema.contracts.title, type: schema.contracts.type, status: schema.contracts.status, endDate: schema.contracts.endDate })
    .from(schema.contracts)
    .where(eq(schema.contracts.vehicleId, id))
    .orderBy(desc(schema.contracts.createdAt));
  const expectedType = CONTRACT_FOR_OWNERSHIP[v.ownership] ?? "acquisition";
  const anchor = contracts.find((c) => c.type === expectedType && (c.status === "signe" || c.status === "actif"));
  const party = v.ownership === "proprietaire_partenaire" && v.ownerId ? `&proprietaire=${v.ownerId}` : v.ownership === "location_fournisseur" && v.supplierId ? `&fournisseur=${v.supplierId}` : "";
  const gallery: ({ id: string; url: string; alt: string | null } | (typeof images)[number])[] = [
    ...(v.coverImage && !images.some((i) => i.url === v.coverImage) ? [{ id: "cover", url: v.coverImage, alt: null }] : []),
    ...images,
  ];

  return (
    <>
      <PageHeader
        back={{ href: "/admin/vehicules", label: "Véhicules" }}
        title={`${v.brand} ${v.model}${v.version ? ` ${v.version}` : ""}`}
        description={<StatusBadge list={PUBLICATION_STATUSES} value={v.publicationStatus} />}
        actions={
          <>
            {v.publicationStatus === "publie" && (
              <ButtonLink href={`/vehicules/${v.slug}`} variant="outline" target="_blank">
                <ExternalLink className="size-4" /> Voir sur le site
              </ButtonLink>
            )}
            {v.publicationStatus !== "archive" && can(user.role, "quotes.manage") && (
              <ButtonLink href={`/admin/devis/simulateur?vehicule=${v.id}`} variant="outline">
                Simuler un devis
              </ButtonLink>
            )}
            {v.publicationStatus !== "archive" && can(user.role, "missions.manage") && (
              <ButtonLink href={`/admin/missions/nouvelle?vehicule=${v.id}`} variant="outline">
                Planifier une mission
              </ButtonLink>
            )}
            {v.publicationStatus === "a_valider" && canPublish && (
              <ConfirmActionButton action={approveVehiclePublication} fields={{ id: v.id }} confirm="Valider et publier ce véhicule sur le site ?">
                Valider et publier
              </ConfirmActionButton>
            )}
            {v.publicationStatus !== "archive" && (
              <ConfirmActionButton action={archiveVehicle} fields={{ id: v.id }} confirm="Archiver ce véhicule ? Il sera retiré du site, l'historique est conservé." variant="ghost">
                Archiver
              </ConfirmActionButton>
            )}
          </>
        }
      />
      <RelatedLinks
        items={[
          { label: "Propriétaire", value: owner?.label ?? "", href: owner && can(user.role, "owners.manage") ? `/admin/proprietaires/${owner.value}` : null },
          { label: "Fournisseur", value: supplier?.label ?? "", href: supplier && can(user.role, "suppliers.manage") ? `/admin/fournisseurs/${supplier.value}` : null },
          { label: "Profil tarifaire", value: profile ? "Configuré" : "À configurer", href: can(user.role, "quotes.manage") ? "/admin/devis/tarifs" : null },
          { label: `Résultat (${results.length} mission${results.length > 1 ? "s" : ""} clôturée${results.length > 1 ? "s" : ""})`, value: results.length ? fcfa(net) : "", href: "/admin/rentabilite" },
        ]}
      />
      <div className="grid gap-6 xl:grid-cols-[1.7fr_1fr]">
        <div className="order-last min-w-0 xl:order-none">
          <VehicleForm vehicle={v} featureIds={vf.map((x) => x.id)} categories={categories} features={features} owners={owners} suppliers={suppliers} canPublish={canPublish} />
        </div>
        <div className="min-w-0 space-y-6">
          <Card
            title="Contrat de rattachement"
            actions={
              <ButtonLink href={`/admin/contrats/nouveau?type=${expectedType}&vehicule=${v.id}${party}`} size="sm" variant="outline">
                Nouveau contrat
              </ButtonLink>
            }
          >
            <p className={`mb-3 rounded-lg p-3 text-sm ${anchor ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
              {vehicleOwnershipLabel(v.ownership)} ·{" "}
              {anchor ? `rattaché au contrat ${anchor.number}` : `aucun contrat « ${contractTypeLabel(expectedType)} » signé : le véhicule ne peut pas être publié.`}
            </p>
            {contracts.length > 0 && (
              <ul className="space-y-2 text-sm">
                {contracts.map((c) => (
                  <li key={c.id}>
                    <a href={`/admin/contrats/${c.id}`} className="flex items-center justify-between gap-2 hover:text-gold">
                      <span>
                        {c.title}
                        <span className="block text-xs text-muted-foreground">
                          {c.number} · {contractTypeLabel(c.type)}
                          {c.endDate ? ` · fin ${fdate(c.endDate)}` : ""}
                        </span>
                      </span>
                      <StatusBadge list={CONTRACT_STATUSES} value={c.status} />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={`Photos et galerie (${gallery.length})`}>
            <p className="mb-3 text-xs text-muted-foreground">
              Ordre d&apos;affichage de la galerie. Indiquez la vue (avant, intérieur, coffre…) et une légende ; cochez « Illustration » pour toute image qui n&apos;est pas une photo réelle de ce véhicule.
            </p>
            {gallery.length === 0 ? (
              <p className="mb-4 text-sm text-muted-foreground">Aucune photo. Le site affichera un visuel neutre.</p>
            ) : (
              <ul className="mb-4 space-y-3">
                {gallery.map((img, i) => (
                  <li key={img.id} className="rounded-xl border border-border p-2.5">
                    <div className="flex gap-3">
                      <div className={`relative aspect-[4/3] w-28 shrink-0 overflow-hidden rounded-lg bg-mist ${v.coverImage === img.url ? "ring-2 ring-gold" : ""}`}>
                        <Image src={img.url} alt={img.alt ?? ""} fill sizes="112px" className="object-cover" unoptimized={img.url.startsWith("/api/")} />
                        {v.coverImage === img.url && (
                          <span className="absolute top-1 left-1 inline-flex items-center gap-1 rounded-full bg-ink/80 px-1.5 py-0.5 text-[0.6rem] text-gold-light">
                            <Star className="size-2.5" /> Principale
                          </span>
                        )}
                        {"isIllustration" in img && img.isIllustration && <span className="absolute right-1 bottom-1 rounded bg-white/90 px-1 text-[0.6rem] font-medium">Illustration</span>}
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
                        <p className="truncate text-xs text-muted-foreground">
                          {"caption" in img && img.caption ? img.caption : "Sans légende"}
                          {"view" in img && img.view ? ` · ${VEHICLE_VIEWS.find((x) => x.value === img.view)?.label ?? img.view}` : ""}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {img.id !== "cover" && (
                            <>
                              <ConfirmActionButton action={moveVehicleImage} fields={{ imageId: img.id, dir: "up" }} size="icon-xs" variant="outline" disabled={i === 0} aria-label="Monter">
                                <ArrowUp className="size-3" />
                              </ConfirmActionButton>
                              <ConfirmActionButton action={moveVehicleImage} fields={{ imageId: img.id, dir: "down" }} size="icon-xs" variant="outline" disabled={i === gallery.length - 1} aria-label="Descendre">
                                <ArrowDown className="size-3" />
                              </ConfirmActionButton>
                            </>
                          )}
                          {v.coverImage !== img.url && (
                            <ConfirmActionButton action={setVehicleCover} fields={{ vehicleId: v.id, url: img.url }} size="xs" variant="outline">
                              Principale
                            </ConfirmActionButton>
                          )}
                          {img.id !== "cover" && (
                            <ConfirmActionButton action={deleteVehicleImage} fields={{ imageId: img.id }} confirm="Supprimer cette photo ?" size="xs" variant="ghost" className="text-destructive">
                              Supprimer
                            </ConfirmActionButton>
                          )}
                        </div>
                      </div>
                    </div>
                    {"caption" in img && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs font-medium text-gold">Légende, vue et nature</summary>
                        <ActionForm action={updateVehicleImage} className="mt-2 space-y-2">
                          <input type="hidden" name="imageId" value={img.id} />
                          <TextField name="caption" label="Légende" defaultValue={img.caption} maxLength={160} />
                          <SelectField name="view" label="Vue" options={VEHICLE_VIEWS} placeholder="Non précisée" defaultValue={img.view ?? ""} />
                          <TextField name="alt" label="Texte alternatif (accessibilité, référencement)" defaultValue={img.alt} maxLength={160} />
                          <CheckboxField name="isIllustration" label="Illustration (pas une photo réelle de ce véhicule)" defaultChecked={img.isIllustration} />
                          <SubmitButton size="sm" variant="outline" pendingLabel="…">
                            Enregistrer
                          </SubmitButton>
                        </ActionForm>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={uploadVehicleImages} className="space-y-3" resetOnSuccess>
              <input type="hidden" name="vehicleId" value={v.id} />
              <FileInput name="images" label="Ajouter des photos" accept="image/jpeg,image/png,image/webp" multiple hint="JPG, PNG ou WebP en haute résolution (3,5 Mo max par photo)." />
              <SubmitButton variant="outline" className="w-full" pendingLabel="Envoi…">
                Téléverser
              </SubmitButton>
            </ActionForm>
          </Card>
          <Card title="Disponibilité et calendrier">
            <p className={`mb-3 rounded-lg p-3 text-sm ${isBookable(avail) ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
              Affiché sur le site : <strong>{availabilityLabel(avail)}</strong>
            </p>
            {unavail.length > 0 && (
              <ul className="mb-4 space-y-2 text-sm">
                {unavail.map((u) => (
                  <li key={u.id} className={`flex items-start justify-between gap-2 ${u.endDate < today ? "opacity-60" : ""}`}>
                    <span>
                      {fdate(u.startDate)}
                      {u.endDate !== u.startDate ? ` → ${fdate(u.endDate)}` : ""}
                      <span className="block text-xs text-muted-foreground">
                        {unavailabilityReasonLabel(u.reason)}
                        {u.customerId ? ` · ${customerNames.get(u.customerId) ?? "client"}` : ""}
                        {u.note ? ` · ${u.note}` : ""}
                      </span>
                    </span>
                    <ConfirmActionButton action={deleteUnavailability} fields={{ id: u.id }} confirm="Supprimer cette période ?" size="xs" variant="ghost" className="text-destructive">
                      Retirer
                    </ConfirmActionButton>
                  </li>
                ))}
              </ul>
            )}
            <details>
              <summary className="cursor-pointer text-sm font-medium text-gold">Bloquer une période</summary>
              <ActionForm action={saveUnavailability} className="mt-3 space-y-3" resetOnSuccess>
                <input type="hidden" name="vehicleId" value={v.id} />
                <div className="grid grid-cols-2 gap-3">
                  <TextField name="startDate" type="date" label="Du" required defaultValue={today} />
                  <TextField name="endDate" type="date" label="Au" />
                </div>
                <SelectField name="reason" label="Motif" options={UNAVAILABILITY_REASONS} defaultValue="maintenance" />
                <CustomerField label="Client professionnel (si affecté)" create={false} />
                <TextField name="note" label="Note interne" />
                <SubmitButton size="sm" variant="outline" pendingLabel="…">
                  Enregistrer la période
                </SubmitButton>
              </ActionForm>
            </details>
            <p className="mt-3 text-xs text-muted-foreground">Les missions planifiées et la maintenance en cours bloquent aussi le véhicule ; aucune demande en conflit n&apos;est acceptée.</p>
          </Card>
          <Card title="Avis clients" actions={can(user.role, "reviews.manage") ? <a href={`/admin/avis?vehicule=${v.id}`} className="text-sm text-gold hover:underline">Modérer</a> : undefined}>
            {!summary ? (
              <p className="text-sm text-muted-foreground">Aucun avis publié : le site affiche « Nouveau véhicule ».</p>
            ) : (
              <p className="text-sm">
                <strong className="text-lg">{summary.vehicle.toFixed(1)}</strong>/5 · {summary.count} avis
              </p>
            )}
            {pendingReviews > 0 && <p className="mt-1 text-xs text-amber-700">{pendingReviews} avis en attente de modération.</p>}
          </Card>
          <Card title="Maintenance" actions={<a href={`/admin/maintenance?vehicule=${v.id}`} className="text-sm text-gold hover:underline">Gérer</a>}>
            {maint.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune intervention enregistrée.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {maint.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2">
                    <span>
                      {maintenanceTypeLabel(m.type)} <span className="text-xs text-muted-foreground">· {fdate(m.completedDate ?? m.scheduledDate)}</span>
                    </span>
                    <StatusBadge list={MAINTENANCE_STATUSES} value={m.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Dernières missions">
            {missions.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune mission.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {missions.map((m) => (
                  <li key={m.id}>
                    <a href={`/admin/missions/${m.id}`} className="flex items-center justify-between gap-2 hover:text-gold">
                      <span>{fdatetime(m.startAt)}</span>
                      <StatusBadge list={MISSION_STATUSES} value={m.status} />
                    </a>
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
