import { asc } from "drizzle-orm";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Card, PageHeader } from "@/components/app/ui";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { routeStops } from "@/server/navette/queries";
import { addStopToLine, createStop, moveLineStop, saveLine, updateLineStop } from "@/server/actions/navette";
import { DIRECTIONS } from "@/lib/navette";
import { can } from "@/lib/permissions";

export const metadata = { title: "Ligne et arrêts" };

export default async function LinesPage() {
  const user = await requirePermission("navette.view");
  const edit = can(user.role, "navette.settings");
  const db = await getDb();
  const [lines, allStops] = await Promise.all([db.select().from(schema.navLines).orderBy(asc(schema.navLines.code)), db.select().from(schema.navStops).orderBy(asc(schema.navStops.name))]);
  const line = lines[0];
  const routes = line ? await Promise.all(DIRECTIONS.map(async (d) => ({ ...d, stops: await routeStops(line.id, d.value) }))) : [];

  return (
    <>
      <PageHeader title="Ligne et arrêts" description="L'ordre des arrêts est propre à chaque sens. Une montée n'est possible qu'à un arrêt situé avant la descente." />
      {!line ? (
        <Card title="Créer la ligne">
          <ActionForm action={saveLine} className="grid gap-3 p-4 sm:grid-cols-2 md:p-5">
            <TextField label="Code" name="code" defaultValue="THIES-DAKAR" required />
            <TextField label="Nom" name="name" defaultValue="Navette Thiès ↔ Dakar" required />
            <TextField label="Libellé aller" name="outboundLabel" defaultValue="Thiès → Dakar" required />
            <TextField label="Libellé retour" name="returnLabel" defaultValue="Dakar → Thiès" required />
            <SubmitButton>Créer</SubmitButton>
          </ActionForm>
        </Card>
      ) : (
        <div className="space-y-6">
          {edit && (
            <Card title={`Ligne ${line.code}`}>
              <ActionForm action={saveLine} className="grid gap-3 p-4 sm:grid-cols-3 sm:items-end md:p-5">
                <input type="hidden" name="id" value={line.id} />
                <TextField label="Nom" name="name" defaultValue={line.name} required />
                <TextField label="Libellé aller" name="outboundLabel" defaultValue={line.outboundLabel} required />
                <TextField label="Libellé retour" name="returnLabel" defaultValue={line.returnLabel} required />
                <SubmitButton>Enregistrer</SubmitButton>
              </ActionForm>
            </Card>
          )}
          <div className="grid gap-6 xl:grid-cols-2">
            {routes.map((r) => (
              <Card key={r.value} title={`${r.label} · ${r.stops.length} arrêts`}>
                <ol className="divide-y divide-border">
                  {r.stops.map((s, i) => (
                    <li key={s.lineStopId} className="space-y-2 px-4 py-3 md:px-5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium">
                          <span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-mist text-xs">{i + 1}</span>
                          {s.name}
                        </p>
                        {edit && (
                          <div className="flex gap-1">
                            {(["up", "down"] as const).map((dir) => (
                              <ActionForm key={dir} action={moveLineStop} toastOnSuccess={false}>
                                <input type="hidden" name="id" value={s.lineStopId} />
                                <input type="hidden" name="dir" value={dir} />
                                <button
                                  className="grid size-8 place-items-center rounded-lg ring-1 ring-border hover:ring-gold disabled:opacity-30"
                                  disabled={dir === "up" ? i === 0 : i === r.stops.length - 1}
                                  aria-label={dir === "up" ? "Monter" : "Descendre"}
                                >
                                  {dir === "up" ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
                                </button>
                              </ActionForm>
                            ))}
                          </div>
                        )}
                      </div>
                      {edit ? (
                        <ActionForm action={updateLineStop} className="flex flex-wrap items-center gap-3 text-xs">
                          <input type="hidden" name="id" value={s.lineStopId} />
                          <label className="flex items-center gap-1.5">
                            <input type="checkbox" name="pickup" defaultChecked={s.pickup} className="accent-[#C99A32]" /> Montée
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input type="checkbox" name="dropoff" defaultChecked={s.dropoff} className="accent-[#C99A32]" /> Descente
                          </label>
                          <label className="flex items-center gap-1.5">
                            + min
                            <input name="offsetMinutes" type="number" min={0} defaultValue={s.offsetMinutes ?? ""} placeholder="?" className="h-8 w-16 rounded-md border border-input px-2" />
                          </label>
                          <button className="rounded-md bg-ink px-2.5 py-1.5 font-semibold text-white">Enregistrer</button>
                          <button name="remove" value="1" className="rounded-md px-2.5 py-1.5 text-red-700 ring-1 ring-red-200">
                            Retirer
                          </button>
                        </ActionForm>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {[s.pickup && "Montée", s.dropoff && "Descente"].filter(Boolean).join(" · ")}
                          {s.offsetMinutes !== null && ` · +${s.offsetMinutes} min`}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
                {edit && (
                  <ActionForm action={addStopToLine} resetOnSuccess className="flex flex-wrap items-end gap-3 border-t border-border p-4 md:px-5">
                    <input type="hidden" name="lineId" value={line.id} />
                    <input type="hidden" name="direction" value={r.value} />
                    <SelectField
                      label="Ajouter un arrêt en fin de parcours"
                      name="stopId"
                      className="min-w-56 flex-1"
                      options={allStops.filter((a) => !r.stops.some((s) => s.id === a.id)).map((a) => ({ value: a.id, label: a.name }))}
                    />
                    <SubmitButton>Ajouter</SubmitButton>
                  </ActionForm>
                )}
              </Card>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">« + min » : minutes après l&apos;heure de départ. Laissez vide tant que l&apos;heure de passage n&apos;est pas validée sur le terrain.</p>
          {edit && (
            <Card title="Nouvel arrêt">
              <ActionForm action={createStop} resetOnSuccess className="grid gap-3 p-4 sm:grid-cols-2 md:p-5">
                <TextField label="Nom" name="name" required />
                <TextField label="Zone" name="zone" placeholder="Thiès, Dakar…" />
                <TextField label="Consignes (repère, point exact)" name="instructions" />
                <SelectField
                  label="Type"
                  name="kind"
                  options={[
                    { value: "regulier", label: "Arrêt régulier" },
                    { value: "appoint", label: "Arrêt d'appoint (à réserver à l'avance)" },
                  ]}
                />
                <SubmitButton>Créer l&apos;arrêt</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
