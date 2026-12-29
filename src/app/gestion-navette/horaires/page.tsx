import { asc } from "drizzle-orm";
import { Card, PageHeader } from "@/components/app/ui";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { getNavetteSettings } from "@/server/navette/common";
import { saveSchedule } from "@/server/actions/navette";
import { DIRECTIONS, directionLabel } from "@/lib/navette";
import { fcfa } from "@/lib/format";
import { can } from "@/lib/permissions";

export const metadata = { title: "Horaires" };

const DAYS = [
  ["1", "Lun"],
  ["2", "Mar"],
  ["3", "Mer"],
  ["4", "Jeu"],
  ["5", "Ven"],
  ["6", "Sam"],
  ["7", "Dim"],
] as const;

function Days({ value }: { value: string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {DAYS.map(([d, l]) => (
        <label key={d} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs ring-1 ring-border has-[:checked]:bg-accent has-[:checked]:ring-gold">
          <input type="checkbox" name={`day_${d}`} defaultChecked={value.includes(d)} className="accent-[#C99A32]" /> {l}
        </label>
      ))}
    </div>
  );
}

export default async function SchedulesPage() {
  const user = await requirePermission("navette.view");
  const edit = can(user.role, "navette.settings");
  const db = await getDb();
  const [schedules, [line], settings] = await Promise.all([
    db.select().from(schema.navSchedules).orderBy(asc(schema.navSchedules.direction), asc(schema.navSchedules.departureTime)),
    db.select().from(schema.navLines).limit(1),
    getNavetteSettings(),
  ]);
  return (
    <>
      <PageHeader title="Horaires" description="Horaires récurrents : ils servent à générer les départs. Les heures de référence (§13.1) restent à valider opérationnellement." />
      <div className="space-y-4">
        {schedules.map((s) => (
          <Card key={s.id} title={`${s.departureTime} · ${directionLabel(s.direction)}${s.active ? "" : " (inactif)"}`}>
            {edit ? (
              <ActionForm action={saveSchedule} className="grid gap-3 p-4 sm:grid-cols-[120px_140px_1fr_auto] sm:items-end md:p-5">
                <input type="hidden" name="id" value={s.id} />
                <TextField label="Heure" name="departureTime" type="time" defaultValue={s.departureTime} required />
                <TextField label="Tarif (FCFA)" name="price" type="number" min={0} defaultValue={s.price} required />
                <div>
                  <p className="mb-1.5 text-sm font-medium">Jours de service</p>
                  <Days value={s.weekdays} />
                  <label className="mt-2 flex items-center gap-1.5 text-xs">
                    <input type="checkbox" name="active" defaultChecked={s.active} className="accent-[#C99A32]" /> Actif
                  </label>
                </div>
                <SubmitButton>Enregistrer</SubmitButton>
              </ActionForm>
            ) : (
              <p className="p-4 text-sm md:p-5">
                {fcfa(s.price)} · jours {s.weekdays}
              </p>
            )}
          </Card>
        ))}
        {edit && line && (
          <Card title="Nouvel horaire">
            <ActionForm action={saveSchedule} resetOnSuccess className="grid gap-3 p-4 sm:grid-cols-2 md:p-5">
              <input type="hidden" name="lineId" value={line.id} />
              <input type="hidden" name="active" value="on" />
              <SelectField label="Sens" name="direction" options={DIRECTIONS} />
              <TextField label="Heure" name="departureTime" type="time" required />
              <TextField label="Tarif (FCFA)" name="price" type="number" min={0} defaultValue={settings.defaultPrice} required />
              <div>
                <p className="mb-1.5 text-sm font-medium">Jours de service</p>
                <Days value="1234567" />
              </div>
              <SubmitButton>Ajouter l&apos;horaire</SubmitButton>
            </ActionForm>
          </Card>
        )}
      </div>
    </>
  );
}
