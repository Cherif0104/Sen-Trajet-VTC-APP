import { MyFile } from "@/components/app/my-file";
import { requirePermission } from "@/server/auth";

export const metadata = { title: "Mon dossier" };

export default async function MyFilePage() {
  const user = await requirePermission("self.service");
  return <MyFile user={user} validationsHref="/admin/validations" />;
}
