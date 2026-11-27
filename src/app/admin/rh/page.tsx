import { Badge, DataTable, EmptyState, FilterBar, FilterSelect, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { PersonAvatar } from "@/components/app/person-avatar";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { qOf } from "@/server/queries/admin";
import { departmentOptions, listEmployees } from "@/server/queries/hr";
import { EMPLOYEE_POSITIONS, EMPLOYEE_STATUSES, employeePositionLabel, employmentTypeLabel } from "@/lib/domain";
import { fcfa } from "@/lib/format";

export const metadata = { title: "Personnel" };

export default async function StaffPage({ searchParams }: PageProps<"/admin/rh">) {
  await requirePermission("hr.manage");
  const sp = await searchParams;
  const f = { q: qOf(sp), departmentId: qOf(sp, "departement"), position: qOf(sp, "poste"), status: qOf(sp, "statut") };
  const [rows, departments] = await Promise.all([listEmployees(f), departmentOptions()]);
  const payroll = rows.filter((r) => r.e.validationStatus === "valide").reduce((s, r) => s + (r.e.baseSalary ?? 0) + (r.e.allowances ?? 0), 0);
  const pending = rows.filter((r) => r.e.validationStatus === "en_attente").length;
  return (
    <>
      <PageHeader
        title="Personnel"
        description="Dossiers du personnel salarié : chauffeurs, commerciaux, gestionnaires de flotte, mécaniciens, administratifs."
        actions={
          <>
            <ButtonLink href="/admin/rh/organisation" variant="outline">
              Organisation
            </ButtonLink>
            <ButtonLink href="/admin/rh/nouveau">Nouveau dossier</ButtonLink>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard label="Effectif affiché" value={rows.length} />
        <StatCard label="Chauffeurs" value={rows.filter((r) => r.e.position === "chauffeur").length} />
        <StatCard label="Masse salariale mensuelle" value={fcfa(payroll)} hint="Base + indemnités des dossiers validés" />
        <StatCard label="Dossiers à valider" value={pending} href="/admin/validations" />
      </div>
      <FilterBar action="/admin/rh" q={f.q} placeholder="Nom, matricule, téléphone…">
        <FilterSelect name="departement" value={f.departmentId} options={departments} placeholder="Tous les départements" />
        <FilterSelect name="poste" value={f.position} options={EMPLOYEE_POSITIONS} placeholder="Tous les postes" />
        <FilterSelect name="statut" value={f.status} options={EMPLOYEE_STATUSES} placeholder="Effectif présent" />
      </FilterBar>
      <DataTable
        columns={[
          { key: "n", label: "Personne" },
          { key: "p", label: "Poste" },
          { key: "r", label: "Rattachement" },
          { key: "s", label: "Statut" },
        ]}
        rows={rows.map(({ e, department, manager }) => ({
          key: e.id,
          href: `/admin/rh/${e.id}`,
          cells: {
            n: (
              <span className="flex items-center gap-3">
                <PersonAvatar name={e.fullName} fileId={e.photoFileId} />
                <span>
                  <span className="block font-medium">{e.fullName}</span>
                  <span className="text-xs text-muted-foreground">
                    {e.matricule}
                    {e.phone ? ` · ${e.phone}` : ""}
                  </span>
                </span>
              </span>
            ),
            p: (
              <span>
                <span className="block">{e.jobTitle ?? employeePositionLabel(e.position)}</span>
                <span className="text-xs text-muted-foreground">{employmentTypeLabel(e.employmentType)}</span>
              </span>
            ),
            r: (
              <span className="text-sm">
                <span className="block">{department ?? "—"}</span>
                <span className="text-xs text-muted-foreground">{manager ? `N+1 : ${manager}` : "Direction"}</span>
              </span>
            ),
            s: (
              <span className="flex flex-col items-start gap-1">
                <StatusBadge list={EMPLOYEE_STATUSES} value={e.status} />
                {e.validationStatus === "en_attente" && <Badge tone="warning">À valider</Badge>}
                {e.validationStatus === "rejete" && <Badge tone="danger">Refusé</Badge>}
              </span>
            ),
          },
        }))}
        empty={<EmptyState title="Aucun dossier" text="Créez le premier dossier du personnel." action={<ButtonLink href="/admin/rh/nouveau">Nouveau dossier</ButtonLink>} />}
      />
    </>
  );
}
