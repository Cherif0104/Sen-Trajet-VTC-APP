import { PageHeader } from "@/components/app/ui";
import { QuickEntry } from "@/components/app/quick-entry";
import { requirePermission } from "@/server/auth";
import { can } from "@/lib/permissions";

export const metadata = { title: "Saisie rapide" };

export default async function QuickEntryPage({ searchParams }: PageProps<"/admin/saisie">) {
  const user = await requirePermission("self.service");
  const sp = await searchParams;
  const manager = can(user.role, "missions.manage");
  return (
    <>
      <PageHeader title="Saisie rapide" description="Sur le terrain : une recette, une dépense ou un colis en quelques secondes." />
      {manager ? (
        <QuickEntry
          base="/admin/saisie"
          sp={sp}
          finance={can(user.role, "finance.manage")}
          links={[
            { href: "/admin/missions/nouvelle?type=voyage_commercial", label: "Nouveau départ", hint: "Voyage commercial", icon: "route" },
            { href: "/admin/moi", label: "Congé ou avance", hint: "Mon dossier", icon: "leave" },
          ]}
        />
      ) : (
        <QuickEntry base="/admin/saisie" sp={{ t: "depense" }} links={[{ href: "/admin/moi", label: "Congé ou avance", hint: "Mon dossier", icon: "leave" }]} />
      )}
    </>
  );
}
