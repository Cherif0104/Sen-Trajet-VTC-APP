import { Card, PageHeader } from "@/components/app/ui";
import { EmployeeForm } from "@/components/app/employee-form";
import { requirePermission } from "@/server/auth";
import { departmentOptions, employeeOptions } from "@/server/queries/hr";

export const metadata = { title: "Nouveau dossier du personnel" };

export default async function NewEmployeePage() {
  await requirePermission("hr.manage");
  const [departments, managers] = await Promise.all([departmentOptions(), employeeOptions()]);
  return (
    <>
      <PageHeader back={{ href: "/admin/rh", label: "Personnel" }} title="Nouveau dossier" description="Le matricule est attribué automatiquement. Les pièces (CNI, permis, contrat…) s'ajoutent ensuite dans le dossier." />
      <Card className="max-w-4xl">
        <EmployeeForm departments={departments} managers={managers} />
      </Card>
    </>
  );
}
