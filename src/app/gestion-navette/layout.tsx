import { AppShell, type NavItem } from "@/components/app/app-shell";
import { TestBanner } from "@/components/navette/brand";
import { requirePermission } from "@/server/auth";
import { logout } from "@/server/actions/public";
import { getSettings } from "@/server/settings";
import { testEnvironmentNotice } from "@/server/navette/common";
import { roleLabel } from "@/lib/domain";
import { can, isStaff, type Permission } from "@/lib/permissions";

export const metadata = { title: { default: "Back-office navette", template: "%s · Navette SEN TRAJET" }, robots: { index: false } };

export default async function NavetteBackOfficeLayout({ children }: LayoutProps<"/gestion-navette">) {
  const user = await requirePermission("navette.view");
  const settings = await getSettings();
  const items: (NavItem & { perm: Permission })[] = [
    { href: "/gestion-navette", label: "Aujourd'hui", icon: "dashboard", exact: true, perm: "navette.view" },
    { href: "/gestion-navette/departs", label: "Départs", icon: "missions", perm: "navette.view" },
    { href: "/gestion-navette/reservations", label: "Réservations et paiements", icon: "payments", perm: "navette.view" },
    { href: "/gestion-navette/lignes", label: "Ligne et arrêts", icon: "destinations", perm: "navette.view" },
    { href: "/gestion-navette/horaires", label: "Horaires", icon: "leaves", perm: "navette.view" },
    { href: "/gestion-navette/vehicules", label: "Véhicules et capacité", icon: "car", perm: "navette.view" },
    { href: "/gestion-navette/parametres", label: "Paramètres", icon: "settings", perm: "navette.settings" },
  ];
  const visible = items.filter((i) => can(user.role, i.perm)).map((i) => ({ href: i.href, label: i.label, icon: i.icon }));
  return (
    <>
      <TestBanner text={testEnvironmentNotice()} />
      <AppShell
        spaceLabel="Navette Dakar–Thiès"
        logoUrl={settings.branding.logoUrl}
        logoutAction={logout}
        notificationsHref="/gestion-navette"
        unread={0}
        user={{ name: user.fullName, subtitle: roleLabel(user.role) }}
        mobileNav={[
          { href: "/gestion-navette", label: "Jour", icon: "dashboard", exact: true },
          { href: "/gestion-navette/departs", label: "Départs", icon: "missions" },
          { href: "/gestion-navette/reservations", label: "Paiements", icon: "payments", primary: true },
          { href: "/gestion-navette/lignes", label: "Ligne", icon: "destinations" },
        ]}
        sections={[
          { items: visible },
          ...(isStaff(user.role) ? [{ title: "SEN TRAJET", items: [{ href: "/admin", label: "Back-office principal", icon: "dashboard" as const }] }] : []),
        ]}
      >
        {children}
      </AppShell>
    </>
  );
}
