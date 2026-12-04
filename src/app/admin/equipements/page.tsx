import { asc, eq, sql } from "drizzle-orm";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { Card, PageHeader } from "@/components/app/ui";
import { FeatureIcon, FEATURE_ICON_OPTIONS } from "@/components/feature-icon";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { FEATURE_GROUPS } from "@/lib/catalog";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { deleteFeature, saveFeature } from "@/server/actions/admin-fleet";

export const metadata = { title: "Équipements" };

export default async function FeaturesPage() {
  await requirePermission("catalog.manage");
  const db = await getDb();
  const rows = await db
    .select({ f: schema.features, count: sql<number>`count(${schema.vehicleFeatures.vehicleId})::int` })
    .from(schema.features)
    .leftJoin(schema.vehicleFeatures, eq(schema.vehicleFeatures.featureId, schema.features.id))
    .groupBy(schema.features.id)
    .orderBy(asc(schema.features.sortOrder), asc(schema.features.name));
  const groups = [...FEATURE_GROUPS, ...[...new Set(rows.map((r) => r.f.group))].filter((g) => !FEATURE_GROUPS.some((x) => x.value === g)).map((g) => ({ value: g, label: g }))];

  return (
    <>
      <PageHeader
        title="Équipements"
        description="Bibliothèque d'équipements classés par famille. Sur chaque fiche véhicule, cochez uniquement ceux qui sont vérifiés : les autres ne sont jamais affichés."
      />
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          {rows.length === 0 && (
            <Card>
              <p className="text-sm text-muted-foreground">Aucun équipement.</p>
            </Card>
          )}
          {groups.map((g) => {
            const list = rows.filter((r) => r.f.group === g.value);
            if (!list.length) return null;
            return (
              <Card key={g.value} title={`${g.label} (${list.length})`}>
                <ul className="-my-2 divide-y divide-border">
                  {list.map(({ f, count }) => (
                    <li key={f.id} className="py-3">
                      <ActionForm action={saveFeature} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                        <input type="hidden" name="id" value={f.id} />
                        <span className="hidden h-11 w-8 items-center justify-center text-gold sm:flex">
                          <FeatureIcon name={f.icon} className="size-5" />
                        </span>
                        <TextField name="name" label={`Nom · ${count} véhicule(s)`} defaultValue={f.name} className="flex-1 sm:min-w-48" />
                        <SelectField name="group" label="Famille" options={groups} defaultValue={f.group} className="sm:w-40" />
                        <SelectField name="icon" label="Icône" options={FEATURE_ICON_OPTIONS} placeholder="Coche" defaultValue={f.icon ?? ""} className="sm:w-40" />
                        <TextField name="sortOrder" type="number" label="Ordre" defaultValue={f.sortOrder} className="sm:w-20" />
                        <SubmitButton variant="outline">Enregistrer</SubmitButton>
                        <ConfirmActionButton action={deleteFeature} fields={{ id: f.id }} confirm={`Supprimer « ${f.name} » ? Il sera retiré de ${count} véhicule(s).`} variant="ghost" className="h-11 text-destructive">
                          Supprimer
                        </ConfirmActionButton>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
        <Card title="Nouvel équipement" className="h-fit">
          <ActionForm action={saveFeature} className="space-y-4" resetOnSuccess>
            <TextField name="name" label="Nom" required placeholder="Ex. Prise USB-C" />
            <SelectField name="group" label="Famille" options={groups} defaultValue="confort" />
            <SelectField name="icon" label="Icône" options={FEATURE_ICON_OPTIONS} placeholder="Coche" />
            <TextField name="sortOrder" type="number" label="Ordre" defaultValue={(rows.at(-1)?.f.sortOrder ?? 0) + 1} />
            <SubmitButton className="w-full">Ajouter</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
