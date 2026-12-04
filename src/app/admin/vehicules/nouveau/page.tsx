import { VehicleForm } from "@/components/app/vehicle-form";
import { PageHeader } from "@/components/app/ui";
import { requirePermission } from "@/server/auth";
import { can } from "@/lib/permissions";
import { ownerOptions, supplierOptions } from "@/server/queries/admin";
import { vehicleFormOptions } from "@/server/queries/catalog-admin";

export const metadata = { title: "Nouveau véhicule" };

export default async function NewVehicle() {
  const user = await requirePermission("vehicles.manage");
  const [{ categories, features }, owners, suppliers] = await Promise.all([
    vehicleFormOptions(),
    ownerOptions(),
    supplierOptions(),
  ]);
  const canPublish = can(user.role, "vehicles.publish");
  return (
    <>
      <PageHeader back={{ href: "/admin/vehicules", label: "Véhicules" }} title="Nouveau véhicule" description="Le véhicule reste en brouillon tant que vous ne le publiez pas." />
      <VehicleForm categories={categories} features={features} owners={owners} suppliers={suppliers} canPublish={canPublish} />
    </>
  );
}
