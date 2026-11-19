import { PageHeader } from "@/components/app/ui";
import { QuickEntry } from "@/components/app/quick-entry";
import { requireRole } from "@/server/auth";

export const metadata = { title: "Saisie rapide" };

export default async function DriverQuickEntry({ searchParams }: PageProps<"/chauffeur/saisie">) {
  const user = await requireRole("chauffeur");
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="Saisie rapide" description="Recettes, dépenses et colis de vos départs." />
      <QuickEntry base="/chauffeur/saisie" sp={sp} driverUserId={user.id} links={[{ href: "/chauffeur/dossier", label: "Congé ou avance", hint: "Mon dossier RH", icon: "leave" }]} />
    </>
  );
}
