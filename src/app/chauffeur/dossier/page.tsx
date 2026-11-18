import { MyFile } from "@/components/app/my-file";
import { requireRole } from "@/server/auth";

export const metadata = { title: "Mon dossier" };

export default async function DriverFilePage() {
  const user = await requireRole("chauffeur");
  return <MyFile user={user} />;
}
