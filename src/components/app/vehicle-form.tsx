import { ActionForm, CheckboxField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { saveVehicle } from "@/server/actions/admin-fleet";
import { OwnershipFields } from "@/components/app/ownership-fields";
import { COMMERCIAL_STATUSES, FUELS, PUBLICATION_STATUSES, SERVICES, TECHNICAL_STATUSES, TRANSMISSIONS } from "@/lib/domain";
import { BODY_TYPES, COMFORT_LEVELS, DRIVETRAINS, FEATURE_GROUPS, PRICE_INCLUDE_ITEMS } from "@/lib/catalog";
import type { schema } from "@/server/db";

type Vehicle = typeof schema.vehicles.$inferSelect;
type Opt = { value: string; label: string };

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-2xl border border-border bg-white p-5">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {hint && <p className="-mt-2 text-xs text-muted-foreground">{hint}</p>}
      {children}
    </fieldset>
  );
}

function Sub({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      {children}
    </div>
  );
}

export function VehicleForm({
  vehicle,
  featureIds = [],
  categories,
  features,
  owners,
  suppliers,
  canPublish = true,
}: {
  vehicle?: Vehicle;
  featureIds?: string[];
  categories: Opt[];
  features: (Opt & { group: string })[];
  owners: Opt[];
  suppliers: Opt[];
  canPublish?: boolean;
}) {
  const v = vehicle;
  const publication = canPublish ? PUBLICATION_STATUSES : PUBLICATION_STATUSES.map((o) => (o.value === "publie" ? { ...o, label: "Publier (soumis à validation)" } : o));
  const groups = [...FEATURE_GROUPS.map((g) => g.value), ...new Set(features.map((f) => f.group).filter((g) => !FEATURE_GROUPS.some((x) => x.value === g)))];
  return (
    <ActionForm action={saveVehicle} className="space-y-6">
      {v && <input type="hidden" name="id" value={v.id} />}
      <input type="hidden" name="withDriver" value="inclus" />
      <Section title="Identification">
        <div className="grid gap-4 md:grid-cols-3">
          <TextField name="brand" label="Marque" required defaultValue={v?.brand} />
          <TextField name="model" label="Modèle" required defaultValue={v?.model} />
          <TextField name="version" label="Version / finition" defaultValue={v?.version} />
          <SelectField name="categoryId" label="Catégorie" options={categories} placeholder="Sans catégorie" defaultValue={v?.categoryId ?? ""} className="md:col-span-2" hint="Choisissez la sous-catégorie la plus précise." />
          <TextField name="plate" label="Immatriculation (interne)" defaultValue={v?.plate} hint="Jamais affichée sur le site." />
        </div>
      </Section>

      <Section title="Origine et état" hint="Quelle que soit l'origine, le véhicule doit être rattaché à un contrat signé (acquisition, exploitation ou location) avant d'être publié.">
        <OwnershipFields ownership={v?.ownership} ownerId={v?.ownerId} supplierId={v?.supplierId} condition={v?.condition} conditionNotes={v?.conditionNotes} owners={owners} suppliers={suppliers} />
      </Section>

      <Section title="Documents et échéances" hint="Informations internes, jamais affichées sur le site. Les échéances proches sont signalées dans le tableau de bord.">
        <div className="grid gap-4 md:grid-cols-3">
          <TextField name="vin" label="N° de châssis (VIN)" defaultValue={v?.vin} />
          <TextField name="firstRegistrationDate" type="date" label="1re mise en circulation" defaultValue={v?.firstRegistrationDate} />
          <TextField name="inspectionExpiresAt" type="date" label="Visite technique valable jusqu'au" defaultValue={v?.inspectionExpiresAt} />
          <TextField name="insuranceExpiresAt" type="date" label="Assurance valable jusqu'au" defaultValue={v?.insuranceExpiresAt} />
        </div>
        <CheckboxField name="hasGps" label="Traceur GPS installé" defaultChecked={v?.hasGps} />
      </Section>

      <Section title="Caractéristiques techniques" hint="Laissez vide toute information non vérifiée sur le véhicule ou sa carte grise : elle ne sera pas affichée.">
        <Sub title="Véhicule">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <TextField name="year" type="number" label="Année de fabrication" defaultValue={v?.year} />
            <TextField name="circulationYear" type="number" label="Année de mise en circulation" defaultValue={v?.circulationYear} />
            <SelectField name="bodyType" label="Carrosserie" options={BODY_TYPES} placeholder="Non renseignée" defaultValue={v?.bodyType ?? ""} />
            <TextField name="engine" label="Motorisation" defaultValue={v?.engine} placeholder="Ex. 2.8 D-4D 204 ch" />
            <SelectField name="fuel" label="Énergie" options={FUELS} placeholder="Non renseignée" defaultValue={v?.fuel ?? ""} />
            <SelectField name="transmission" label="Boîte" options={TRANSMISSIONS} placeholder="Non renseignée" defaultValue={v?.transmission ?? ""} />
            <SelectField name="drivetrain" label="Transmission (traction)" options={DRIVETRAINS} placeholder="Non renseignée" defaultValue={v?.drivetrain ?? ""} />
            <TextField name="mileage" type="number" label="Kilométrage (interne)" defaultValue={v?.mileage} />
            <TextField name="color" label="Couleur extérieure" defaultValue={v?.color} />
            <TextField name="interiorColor" label="Couleur intérieure" defaultValue={v?.interiorColor} />
          </div>
        </Sub>
        <Sub title="Capacités">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <TextField name="seats" type="number" label="Places passagers" defaultValue={v?.seats} />
            <TextField name="driversCount" type="number" label="Chauffeurs" defaultValue={v?.driversCount ?? 1} />
            <TextField name="doors" type="number" label="Portes" defaultValue={v?.doors} />
            <TextField name="luggageCount" type="number" label="Nombre de bagages" defaultValue={v?.luggageCount} hint="Grandes valises." />
            <TextField name="luggage" label="Bagages (précision)" defaultValue={v?.luggage} placeholder="Ex. 3 grandes valises + 2 cabines" className="md:col-span-2" />
            <TextField name="trunkCapacity" label="Capacité du coffre" defaultValue={v?.trunkCapacity} placeholder="Ex. 450 L" />
            <TextField name="payloadKg" type="number" label="Charge utile (kg)" defaultValue={v?.payloadKg} />
            <TextField name="cargoVolumeM3" label="Volume utile (m³)" defaultValue={v?.cargoVolumeM3 ?? undefined} inputMode="decimal" />
          </div>
        </Sub>
        <Sub title="Dimensions et poids">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <TextField name="lengthMm" type="number" label="Longueur (mm)" defaultValue={v?.lengthMm} />
            <TextField name="widthMm" type="number" label="Largeur (mm)" defaultValue={v?.widthMm} />
            <TextField name="heightMm" type="number" label="Hauteur (mm)" defaultValue={v?.heightMm} />
            <TextField name="weightKg" type="number" label="Poids à vide (kg)" defaultValue={v?.weightKg} />
          </div>
        </Sub>
      </Section>

      <Section title="Présentation">
        <TextField name="shortDescription" label="Accroche (cartes du catalogue)" defaultValue={v?.shortDescription} maxLength={200} />
        <TextAreaField name="description" label="Description détaillée" rows={5} defaultValue={v?.description} />
        <TextField name="usages" label="Usages recommandés" defaultValue={v?.usages} placeholder="Ex. Transferts aéroport, délégations, missions terrain" />
        <div className="grid gap-4 md:grid-cols-[220px_1fr]">
          <SelectField name="comfortLevel" label="Niveau de confort" options={COMFORT_LEVELS} placeholder="Non renseigné" defaultValue={v?.comfortLevel ?? ""} />
          <div className="space-y-2">
            <p className="text-sm font-medium">Prestations proposées avec ce véhicule</p>
            <div className="flex flex-wrap gap-2">
              {SERVICES.filter((s) => s.value !== "partenariat").map((s) => (
                <label key={s.value} className="flex cursor-pointer items-center gap-2 rounded-full border border-input px-3 py-1.5 text-sm has-[:checked]:border-gold has-[:checked]:bg-accent">
                  <input type="checkbox" name="serviceTypes" value={s.value} defaultChecked={v?.serviceTypes.includes(s.value)} className="size-4 accent-[#C99A32]" />
                  {s.title}
                </label>
              ))}
            </div>
          </div>
        </div>
        <TextAreaField
          name="videos"
          label="Vidéos de présentation (une par ligne)"
          rows={2}
          defaultValue={v?.videos.map((x) => [x.url, x.title].filter(Boolean).join(" ")).join("\n")}
          hint="Lien YouTube, Vimeo ou fichier MP4 en https, suivi d'un titre facultatif. Ex. https://youtu.be/xxxx Visite intérieure"
        />
      </Section>

      <Section title="Équipements" hint="Cochez uniquement les équipements vérifiés sur ce véhicule : un équipement non coché n'est jamais affiché.">
        {features.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun équipement défini. Créez-en dans « Équipements ».</p>
        ) : (
          groups.map((g) => {
            const list = features.filter((f) => f.group === g);
            if (!list.length) return null;
            return (
              <Sub key={g} title={FEATURE_GROUPS.find((x) => x.value === g)?.label ?? g}>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((f) => (
                    <label key={f.value} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-input bg-white px-3 py-2.5 text-sm has-[:checked]:border-gold has-[:checked]:bg-accent">
                      <input type="checkbox" name="features" value={f.value} defaultChecked={featureIds.includes(f.value)} className="size-4 accent-[#C99A32]" />
                      {f.label}
                    </label>
                  ))}
                </div>
              </Sub>
            );
          })
        )}
        <TextAreaField name="customFeatures" label="Équipements spécifiques (un par ligne)" rows={3} defaultValue={v?.customFeatures.join("\n")} />
      </Section>

      <Section title="Tarifs et formules" hint="Tous les véhicules sont proposés avec chauffeur. Un tarif n'est affiché que s'il est validé et que vous avez précisé ce qu'il couvre ; sinon le site indique « Tarif sur devis ».">
        <Sub title="Formules (FCFA, prix indicatifs)">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
            <TextField name="priceHour" type="number" label="Heure" defaultValue={v?.priceHour} />
            <TextField name="priceHalfDay" type="number" label="Demi-journée" defaultValue={v?.priceHalfDay} />
            <TextField name="priceDay" type="number" label="Journée" defaultValue={v?.priceDay} />
            <TextField name="priceWeek" type="number" label="Semaine" defaultValue={v?.priceWeek} />
            <TextField name="priceMonth" type="number" label="Mois" defaultValue={v?.priceMonth} />
            <TextField name="priceTrip" type="number" label="Forfait trajet (à partir de)" defaultValue={v?.priceTrip} />
          </div>
        </Sub>
        <Sub title="Ce que couvre le tarif">
          <div className="grid gap-2 sm:grid-cols-2">
            {PRICE_INCLUDE_ITEMS.map((it) => {
              const cur = it.value === "chauffeur" ? "inclus" : (v?.priceIncludes[it.value] ?? "");
              return (
                <div key={it.value} className="flex items-center justify-between gap-3 rounded-lg border border-input px-3 py-2 text-sm">
                  <span>{it.label}</span>
                  {it.value === "chauffeur" ? (
                    <span className="text-xs font-medium text-emerald-700">Toujours inclus</span>
                  ) : (
                    <span className="flex gap-3">
                      {(["inclus", "exclu"] as const).map((opt) => (
                        <label key={opt} className="flex items-center gap-1.5">
                          <input type="radio" name={`inc_${it.value}`} value={opt} defaultChecked={cur === opt} className="accent-[#C99A32]" />
                          {opt === "inclus" ? "Inclus" : "Non inclus"}
                        </label>
                      ))}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </Sub>
        <Sub title="Conditions">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <TextField name="minDuration" label="Durée minimale" defaultValue={v?.minDuration} placeholder="Ex. 4 heures" />
            <TextField name="includedKm" type="number" label="Km inclus par jour" defaultValue={v?.includedKm} />
            <TextField name="extraKmPrice" type="number" label="Km supplémentaire (FCFA)" defaultValue={v?.extraKmPrice} />
            <TextField name="depositPct" type="number" label="Acompte (%)" defaultValue={v?.depositPct} />
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <TextAreaField name="overageTerms" label="Dépassement (horaire, kilométrique)" rows={2} defaultValue={v?.overageTerms} />
            <TextAreaField name="bookingTerms" label="Conditions de réservation" rows={2} defaultValue={v?.bookingTerms} />
            <TextAreaField name="extraFees" label="Frais supplémentaires" rows={2} defaultValue={v?.extraFees} />
          </div>
        </Sub>
        <CheckboxField name="pricesValidated" label="Tarifs validés par la direction" defaultChecked={v?.pricesValidated} />
        <CheckboxField name="pricesHidden" label="Fonctionner uniquement sur devis : masquer les tarifs sur le site" defaultChecked={v?.pricesHidden} />
      </Section>

      <Section title="Disponibilité et publication" hint="Les missions planifiées, la maintenance et les périodes d'indisponibilité mettent à jour la disponibilité affichée automatiquement.">
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          <SelectField name="commercialStatus" label="Statut commercial" options={COMMERCIAL_STATUSES} defaultValue={v?.commercialStatus ?? "sur_demande"} />
          <SelectField name="technicalStatus" label="Statut technique" options={TECHNICAL_STATUSES} defaultValue={v?.technicalStatus ?? "operationnel"} />
          <TextField name="availableFrom" type="date" label="Disponible à partir du" defaultValue={v?.availableFrom} />
          <SelectField name="publicationStatus" label="Publication" options={publication} defaultValue={v?.publicationStatus ?? "brouillon"} />
        </div>
        {!canPublish && <p className="text-xs text-muted-foreground">La mise en ligne est validée par la direction : un véhicule que vous publiez passe « À valider ».</p>}
        <CheckboxField name="featured" label="Mettre en avant sur la page d'accueil" defaultChecked={v?.featured} />
      </Section>

      <div className="sticky bottom-4 flex justify-end">
        <SubmitButton pendingLabel="Enregistrement…" className="shadow-lg">
          {v ? "Enregistrer les modifications" : "Créer le véhicule"}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
