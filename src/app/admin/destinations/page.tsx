import Link from "next/link";
import { asc } from "drizzle-orm";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { Badge, Card, PageHeader } from "@/components/app/ui";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { deleteDestination, saveDestination } from "@/server/actions/admin-publications";
import { DESTINATION_KINDS, destinationKindLabel } from "@/lib/domain";

export const metadata = { title: "Destinations" };

type Destination = typeof schema.destinations.$inferSelect;

function DestinationFields({ d }: { d?: Destination }) {
  return (
    <>
      {d && <input type="hidden" name="id" value={d.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="name" label="Nom" required defaultValue={d?.name} />
        {!d && <TextField name="slug" label="Adresse de la page" placeholder="ex. kaffrine" hint="Après /destinations/. Laissez vide pour la déduire du nom." />}
        <TextField name="region" label="Région" defaultValue={d?.region} />
        <SelectField name="kind" label="Type" options={DESTINATION_KINDS} defaultValue={d?.kind ?? "ville"} />
        <TextField name="sortOrder" type="number" label="Ordre" defaultValue={d?.sortOrder ?? 0} />
      </div>
      <TextField name="headline" label="Titre de la page (H1)" required defaultValue={d?.headline} placeholder="Location de véhicule avec chauffeur à …" />
      <TextAreaField name="intro" label="Introduction" required rows={3} defaultValue={d?.intro} />
      <TextAreaField name="body" label="Texte" hint="Faits vérifiables uniquement. Séparez les paragraphes par une ligne vide." rows={6} defaultValue={d?.body} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextAreaField name="useCases" label="Usages (un par ligne)" rows={4} defaultValue={d?.useCases.join("\n")} />
        <TextAreaField name="nearby" label="Destinations liées (adresses, une par ligne)" rows={4} defaultValue={d?.nearby.join("\n")} />
      </div>
      <TextField name="seoTitle" label="Titre Google (60 caractères conseillés)" defaultValue={d?.seoTitle} />
      <TextAreaField name="seoDescription" label="Description Google (155 caractères conseillés)" rows={2} defaultValue={d?.seoDescription} />
      <CheckboxField name="isPublished" label="Page en ligne" defaultChecked={d?.isPublished ?? true} />
    </>
  );
}

export default async function DestinationsAdminPage() {
  await requirePermission("content.manage");
  const db = await getDb();
  const rows = await db.select().from(schema.destinations).orderBy(asc(schema.destinations.sortOrder), asc(schema.destinations.name));
  return (
    <>
      <PageHeader
        title="Destinations"
        description="Pages locales référencées sur Google : villes, localités de l'Est et trajets transfrontaliers. Chaque page renvoie vers la demande de devis."
      />
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-3">
          {rows.length === 0 && <p className="rounded-2xl border border-dashed border-border bg-white p-8 text-center text-sm text-muted-foreground">Aucune destination.</p>}
          {rows.map((d) => (
            <details key={d.id} className="rounded-2xl border border-border bg-white">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-4">
                <span className="flex-1">
                  <span className="block font-medium">{d.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {destinationKindLabel(d.kind)} · /destinations/{d.slug}
                  </span>
                </span>
                {d.isPublished ? <Badge tone="success">En ligne</Badge> : <Badge>Masquée</Badge>}
              </summary>
              <div className="space-y-4 border-t border-border p-4">
                {d.isPublished && (
                  <Link href={`/destinations/${d.slug}`} target="_blank" className="text-sm font-medium text-gold hover:underline">
                    Voir la page
                  </Link>
                )}
                <ActionForm action={saveDestination} className="space-y-4">
                  <DestinationFields d={d} />
                  <div className="flex justify-between">
                    <ConfirmActionButton action={deleteDestination} fields={{ id: d.id }} confirm={`Supprimer la page « ${d.name} » ?`} variant="ghost" className="text-destructive">
                      Supprimer
                    </ConfirmActionButton>
                    <SubmitButton>Enregistrer</SubmitButton>
                  </div>
                </ActionForm>
              </div>
            </details>
          ))}
        </div>
        <Card title="Ajouter une destination" className="h-fit">
          <ActionForm action={saveDestination} className="space-y-4" resetOnSuccess>
            <DestinationFields />
            <SubmitButton className="w-full">Ajouter</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
