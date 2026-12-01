import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, KeyValues, PageHeader, StatusBadge } from "@/components/app/ui";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { EmployeeForm } from "@/components/app/employee-form";
import { EntityDocuments } from "@/components/app/entity-documents";
import { AdvanceRequestForm, LeaveRequestForm, PayWithProofForm } from "@/components/app/hr-forms";
import { PersonAvatar } from "@/components/app/person-avatar";
import { PhotoUploadForm } from "@/components/app/photo-upload-form";
import { ActionForm, SelectField, SubmitButton } from "@/components/forms";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { cancelLeave, linkEmployeeUser, payAdvance } from "@/server/actions/admin-hr";
import { departmentOptions, employeeOptions, getDossier, linkableUsers } from "@/server/queries/hr";
import {
  CONTRACT_STATUSES,
  DOC_TYPES,
  EMPLOYEE_STATUSES,
  PAYSLIP_STATUSES,
  REQUEST_STATUSES_HR,
  VALIDATION_STATUSES,
  approvalKindLabel,
  employeePositionLabel,
  employmentTypeLabel,
  leaveTypeLabel,
  paymentMethodLabel,
  roleLabel,
} from "@/lib/domain";
import { fcfa, fdate, fdatetime } from "@/lib/format";
import { periodLabel } from "@/lib/hr";
import { can } from "@/lib/permissions";
import { FileLink } from "@/components/app/file-actions";

const HR_DOCS = DOC_TYPES.filter((d) => ["piece_identite", "permis", "contrat_travail", "cv", "diplome", "casier", "certificat_medical", "attestation", "rib", "photo", "autre"].includes(d.value));

export default async function EmployeeDossier({ params }: PageProps<"/admin/rh/[id]">) {
  const user = await requirePermission("hr.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await getDossier(id);
  if (!d) notFound();
  const [departments, managers, users] = await Promise.all([departmentOptions(), employeeOptions(), linkableUsers(d.e.userId)]);
  const e = d.e;
  const pendingChange = d.approvals.find((a) => a.a.kind === "employee_change" && a.a.status === "en_attente");
  const canPay = can(user.role, "payroll.manage");

  return (
    <>
      <PageHeader
        back={{ href: "/admin/rh", label: "Personnel" }}
        title={e.fullName}
        description={`${e.matricule} · ${e.jobTitle ?? employeePositionLabel(e.position)} · ${employmentTypeLabel(e.employmentType)}`}
        actions={
          <ButtonLink href={`/admin/contrats/nouveau?type=travail&employe=${e.id}`} variant="outline">
            Contrat de travail
          </ButtonLink>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_2fr]">
        <div className="space-y-6">
          <Card>
            <div className="flex flex-col items-center gap-3 text-center">
              <PersonAvatar name={e.fullName} fileId={e.photoFileId} size="xl" />
              <div>
                <p className="text-lg font-semibold">{e.fullName}</p>
                <p className="text-sm text-muted-foreground">{e.jobTitle ?? employeePositionLabel(e.position)}</p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <StatusBadge list={EMPLOYEE_STATUSES} value={e.status} />
                <StatusBadge list={VALIDATION_STATUSES} value={e.validationStatus} />
              </div>
            </div>
            <KeyValues
              className="mt-5"
              items={[
                ["Département", d.department ?? "—"],
                ["Manager (N+1)", d.managerId ? <Link href={`/admin/rh/${d.managerId}`} className="hover:text-gold">{d.manager}</Link> : "Direction"],
                ["Embauche", e.hireDate ? fdate(e.hireDate) : "—"],
                ["Fin d'essai", e.trialEndDate ? fdate(e.trialEndDate) : null],
                ["Fin de contrat", e.endDate ? fdate(e.endDate) : null],
                ["Rémunération", e.baseSalary ? `${fcfa(e.baseSalary)}${e.allowances ? ` + ${fcfa(e.allowances)} d'indemnités` : ""}` : "Non renseignée"],
                ["Téléphone", e.phone],
                ["E-mail", e.email],
              ]}
            />
            <div className="mt-5 border-t border-border pt-4">
              <PhotoUploadForm target="employee" id={e.id} />
            </div>
          </Card>

          <Card title="Compte d'accès">
            {d.account ? (
              <p className="mb-3 text-sm">
                {d.account.email} · <Badge tone="gold">{roleLabel(d.account.role)}</Badge>
                {d.account.status !== "actif" && <Badge tone="danger">Suspendu</Badge>}
              </p>
            ) : (
              <p className="mb-3 text-sm text-muted-foreground">Aucun compte rattaché : la personne ne peut ni se connecter, ni faire ses demandes, ni valider celles de son équipe.</p>
            )}
            <ActionForm action={linkEmployeeUser} className="space-y-3">
              <input type="hidden" name="id" value={e.id} />
              <SelectField name="userId" label="Compte utilisateur" options={users} placeholder="Aucun" defaultValue={e.userId} hint="Les comptes se créent dans Utilisateurs & rôles." />
              <SubmitButton size="sm" variant="outline" className="w-full">
                Enregistrer le rattachement
              </SubmitButton>
            </ActionForm>
            {d.driver && (
              <p className="mt-3 text-xs text-muted-foreground">
                Fiche chauffeur liée pour l&apos;affectation des missions :{" "}
                <Link href={`/admin/chauffeurs/${d.driver.id}`} className="font-medium text-ink hover:text-gold">
                  ouvrir
                </Link>
              </p>
            )}
          </Card>

          <Card title={`Équipe directe (${d.reports.length})`}>
            {d.reports.length === 0 ? (
              <p className="text-sm text-muted-foreground">Personne ne rapporte directement à {e.fullName}.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {d.reports.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/rh/${r.id}`} className="hover:text-gold">
                      {r.fullName} <span className="text-xs text-muted-foreground">· {employeePositionLabel(r.position)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Historique des validations">
            {d.approvals.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune validation enregistrée.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {d.approvals.map(({ a, requester }) => (
                  <li key={a.id}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">{approvalKindLabel(a.kind)}</span>
                      <StatusBadge list={[...REQUEST_STATUSES_HR]} value={a.status} />
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {a.title} · demandé par {requester ?? "—"} le {fdatetime(a.createdAt)} · valideur : {a.approverLabel}
                      {a.comment ? ` · « ${a.comment} »` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          {pendingChange && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Modification en attente de validation par {pendingChange.a.approverLabel} : {pendingChange.a.title}.
            </div>
          )}
          <Card title="Dossier">
            <EmployeeForm employee={e} departments={departments} managers={managers} />
          </Card>

          <EntityDocuments entityType="employee" entityId={e.id} docs={d.documents} docTypes={HR_DOCS} canEdit title="Pièces du dossier" />

          <Card title="Contrats de travail">
            {d.contracts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun contrat enregistré. Ajoutez le contrat signé pour suivre ses échéances (fin de CDD, période d&apos;essai, préavis).</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {d.contracts.map((c) => (
                  <li key={c.id}>
                    <Link href={`/admin/contrats/${c.id}`} className="flex items-center justify-between gap-2 hover:text-gold">
                      <span>
                        {c.title}
                        <span className="block text-xs text-muted-foreground">
                          {c.number} · {c.startDate ? fdate(c.startDate) : "?"} → {c.endDate ? fdate(c.endDate) : "durée indéterminée"}
                        </span>
                      </span>
                      <StatusBadge list={CONTRACT_STATUSES} value={c.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Congés et absences">
              {d.leaves.length > 0 && (
                <ul className="mb-4 space-y-2 text-sm">
                  {d.leaves.map((l) => (
                    <li key={l.id} className="flex items-start justify-between gap-2">
                      <span>
                        {leaveTypeLabel(l.type)} · {l.days} j
                        <span className="block text-xs text-muted-foreground">
                          du {fdate(l.startDate)} au {fdate(l.endDate)}
                          {l.fileId && (
                            <>
                              {" · "}
                              <FileLink src={`/api/files/${l.fileId}`} title={"Justificatif"} className="underline">
                                justificatif
                              </FileLink>
                            </>
                          )}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <StatusBadge list={REQUEST_STATUSES_HR} value={l.status} />
                        {l.status === "en_attente" && (
                          <ConfirmActionButton action={cancelLeave} fields={{ id: l.id }} confirm="Annuler cette demande ?" size="xs" variant="ghost">
                            Annuler
                          </ConfirmActionButton>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <LeaveRequestForm employeeId={e.id} />
            </Card>

            <Card title="Avances sur salaire">
              {d.advances.length > 0 && (
                <ul className="mb-4 space-y-3 text-sm">
                  {d.advances.map((a) => (
                    <li key={a.id}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-medium">{fcfa(a.amount)}</span>
                        <StatusBadge list={REQUEST_STATUSES_HR} value={a.status} />
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {a.reason ?? "Sans motif"} · {fdate(a.createdAt)}
                        {a.paidAt ? ` · versée le ${fdate(a.paidAt)} (${paymentMethodLabel(a.method ?? "")})` : ""}
                      </span>
                      {a.status === "approuve" && canPay && (
                        <div className="mt-2">
                          <PayWithProofForm action={payAdvance} id={a.id} label="Verser l'avance" defaultMethod={e.salaryPaymentMethod} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <AdvanceRequestForm employeeId={e.id} />
            </Card>
          </div>

          <Card title="Bulletins de paie" actions={<ButtonLink href="/admin/rh/paie" size="sm" variant="outline">Paie</ButtonLink>}>
            {d.payslips.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun bulletin. Les bulletins se préparent chaque mois depuis la page Paie.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {d.payslips.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="capitalize">{periodLabel(p.period)}</span>
                    <span className="flex items-center gap-2">
                      <span className="font-medium">{fcfa(p.netPay)}</span>
                      <StatusBadge list={PAYSLIP_STATUSES} value={p.status} />
                    </span>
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
