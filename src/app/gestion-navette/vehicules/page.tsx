import { asc } from "drizzle-orm";
import { Card, PageHeader } from "@/components/app/ui";
import { ActionForm, SubmitButton, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { setVehicleCapacity } from "@/server/actions/navette";
import { can } from "@/lib/permissions";

export const metadata = { title: "Véhicules et capacité" };

export default async function VehiclesPage() {
  const user = await requirePermission("navette.view");
  const edit = can(user.role, "navette.departures");
  const db = await getDb();
  const vehicles = await db.select().from(schema.vehicles).orderBy(asc(schema.vehicles.brand));
  const eligible = vehicles.filter((v) => (v.seats ?? 0) >= 8 || v.authorizedCapacity);
  return (
    <>
      <PageHeader
        title="Véhicules et capacité"
        description="Un départ ne s'ouvre qu'avec un véhicule dont la capacité autorisée est renseignée d'après ses documents officiels (carte grise, homologation). Le nombre de places annoncé commercialement ne suffit pas."
      />
      <div className="space-y-4">
        {eligible.map((v) => (
          <Card key={v.id} title={`${v.brand} ${v.model}${v.plate ? ` · ${v.plate}` : ""}`}>
            <div className="space-y-3 p-4 md:p-5">
              <p className="text-sm text-muted-foreground">
                Places annoncées : {v.seats ?? "—"} · Capacité autorisée : <strong className="text-ink">{v.authorizedCapacity ?? "non renseignée"}</strong>
                {v.capacitySource && <span className="block text-xs">Justificatif : {v.capacitySource}</span>}
              </p>
              {edit && (
                <ActionForm action={setVehicleCapacity} className="grid gap-3 sm:grid-cols-[160px_1fr_auto] sm:items-end">
                  <input type="hidden" name="vehicleId" value={v.id} />
                  <TextField label="Capacité autorisée" name="authorizedCapacity" type="number" min={1} max={80} defaultValue={v.authorizedCapacity ?? ""} hint="Passagers, conducteur exclu" />
                  <TextField label="Document justificatif" name="capacitySource" defaultValue={v.capacitySource ?? ""} placeholder="Carte grise n°…, PV d'homologation…" />
                  <SubmitButton>Enregistrer</SubmitButton>
                </ActionForm>
              )}
            </div>
          </Card>
        ))}
        {eligible.length === 0 && <p className="text-sm text-muted-foreground">Aucun véhicule de 8 places ou plus dans la flotte.</p>}
      </div>
    </>
  );
}
