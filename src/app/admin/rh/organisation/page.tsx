import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { Card, PageHeader } from "@/components/app/ui";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { PersonAvatar } from "@/components/app/person-avatar";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { deleteDepartment, saveDepartment } from "@/server/actions/admin-hr";
import { employeeOptions } from "@/server/queries/hr";
import { employeePositionLabel } from "@/lib/domain";

export const metadata = { title: "Organisation" };

type Node = { id: string; fullName: string; position: string; jobTitle: string | null; photoFileId: string | null; managerId: string | null };

function Tree({ nodes, parent, depth = 0 }: { nodes: Node[]; parent: string | null; depth?: number }) {
  const children = nodes.filter((n) => n.managerId === parent);
  if (!children.length || depth > 8) return null;
  return (
    <ul className={depth ? "ml-5 border-l border-border pl-4" : ""}>
      {children.map((n) => (
        <li key={n.id} className="py-1.5">
          <Link href={`/admin/rh/${n.id}`} className="inline-flex items-center gap-2 rounded-lg px-1 py-0.5 hover:bg-accent/50">
            <PersonAvatar name={n.fullName} fileId={n.photoFileId} size="sm" />
            <span>
              <span className="block text-sm font-medium">{n.fullName}</span>
              <span className="block text-xs text-muted-foreground">{n.jobTitle ?? employeePositionLabel(n.position)}</span>
            </span>
          </Link>
          <Tree nodes={nodes} parent={n.id} depth={depth + 1} />
        </li>
      ))}
    </ul>
  );
}

export default async function OrganisationPage() {
  await requirePermission("hr.manage");
  const db = await getDb();
  const [departments, people, options] = await Promise.all([
    db
      .select({ d: schema.departments, head: schema.employees.fullName })
      .from(schema.departments)
      .leftJoin(schema.employees, eq(schema.employees.id, schema.departments.headEmployeeId))
      .orderBy(asc(schema.departments.name)),
    db
      .select({
        id: schema.employees.id,
        fullName: schema.employees.fullName,
        position: schema.employees.position,
        jobTitle: schema.employees.jobTitle,
        photoFileId: schema.employees.photoFileId,
        managerId: schema.employees.managerId,
        departmentId: schema.employees.departmentId,
        status: schema.employees.status,
      })
      .from(schema.employees)
      .orderBy(asc(schema.employees.fullName)),
    employeeOptions(),
  ]);
  const active = people.filter((p) => p.status !== "sorti");
  const ids = new Set(active.map((p) => p.id));
  const nodes = active.map((p) => ({ ...p, managerId: p.managerId && ids.has(p.managerId) ? p.managerId : null }));

  return (
    <>
      <PageHeader
        back={{ href: "/admin/rh", label: "Personnel" }}
        title="Organisation"
        description="Départements, responsables et lignes hiérarchiques. Le manager direct (N+1) de chaque personne valide ses demandes ; à défaut, le responsable du département, puis la direction."
      />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card title="Organigramme">
          {nodes.length === 0 ? <p className="text-sm text-muted-foreground">Aucun dossier du personnel pour l&apos;instant.</p> : <Tree nodes={nodes} parent={null} />}
        </Card>
        <div className="space-y-6">
          <Card title={`Départements (${departments.length})`}>
            {departments.length === 0 && <p className="text-sm text-muted-foreground">Aucun département. Exemples : Direction, Exploitation, Commercial, Flotte et atelier, Finances et RH.</p>}
            <ul className="space-y-3">
              {departments.map(({ d, head }) => (
                <li key={d.id}>
                  <details className="rounded-xl border border-border">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 text-sm">
                      <span>
                        <span className="block font-medium">
                          {d.name} {d.code && <span className="text-xs text-muted-foreground">· {d.code}</span>}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          Responsable : {head ?? "non défini"} · {active.filter((p) => p.departmentId === d.id).length} personne(s)
                        </span>
                      </span>
                    </summary>
                    <div className="space-y-3 border-t border-border p-3">
                      <ActionForm action={saveDepartment} className="space-y-3">
                        <input type="hidden" name="id" value={d.id} />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <TextField name="name" label="Nom" required defaultValue={d.name} />
                          <TextField name="code" label="Code" defaultValue={d.code} />
                        </div>
                        <SelectField name="headEmployeeId" label="Responsable" options={options} placeholder="Aucun" defaultValue={d.headEmployeeId} />
                        <TextField name="description" label="Mission du département" defaultValue={d.description} />
                        <SubmitButton size="sm" className="w-full">
                          Enregistrer
                        </SubmitButton>
                      </ActionForm>
                      <ConfirmActionButton action={deleteDepartment} fields={{ id: d.id }} confirm={`Supprimer le département « ${d.name} » ?`} size="sm" variant="ghost" className="w-full text-destructive">
                        Supprimer
                      </ConfirmActionButton>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Nouveau département">
            <ActionForm action={saveDepartment} className="space-y-3" resetOnSuccess>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField name="name" label="Nom" required placeholder="Ex. Exploitation" />
                <TextField name="code" label="Code" placeholder="EXP" />
              </div>
              <SelectField name="headEmployeeId" label="Responsable" options={options} placeholder="Aucun" />
              <TextField name="description" label="Mission du département" />
              <SubmitButton className="w-full">Créer</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      </div>
    </>
  );
}
