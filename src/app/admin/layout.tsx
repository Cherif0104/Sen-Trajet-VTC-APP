import { and, eq, gt, lt, or } from "drizzle-orm";
import { AppShell, type NavSection, type QuickAction } from "@/components/app/app-shell";
import { PermissionsProvider } from "@/components/app/permissions-context";
import { requirePermission } from "@/server/auth";
import { logout } from "@/server/actions/public";
import { getDb, schema } from "@/server/db";
import { unreadCount } from "@/server/queries/client";
import { pendingApprovalCount } from "@/server/approvals";
import { getSettings } from "@/server/settings";
import { nextStepsCount } from "@/server/queries/workflow";
import { roleLabel } from "@/lib/domain";
import { isoDayFromNow } from "@/lib/format";
import { ROLE_PERMISSIONS, can, type Permission } from "@/lib/permissions";

export const metadata = { title: { default: "Back-office", template: "%s · Back-office SENTRAJET" }, robots: { index: false } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requirePermission("dashboard.view");
  const db = await getDb();
  const [settings, unread, requests, messages, submissions, testimonials, overduePayables, approvals, todo, reviews] = await Promise.all([
    getSettings(),
    unreadCount(user.id),
    db.$count(schema.requests, eq(schema.requests.status, "nouvelle")),
    db.$count(schema.messages, eq(schema.messages.status, "nouveau")),
    db.$count(schema.ownerSubmissions, eq(schema.ownerSubmissions.status, "soumis")),
    db.$count(schema.testimonials, eq(schema.testimonials.status, "en_attente")),
    db.$count(schema.payables, and(eq(schema.payables.status, "a_payer"), lt(schema.payables.dueDate, isoDayFromNow(0)))),
    pendingApprovalCount(user),
    nextStepsCount(user),
    db.$count(schema.vehicleReviews, or(eq(schema.vehicleReviews.status, "en_attente"), gt(schema.vehicleReviews.reportCount, 0))),
  ]);
  const c = { requests, messages, submissions, testimonials, overduePayables, approvals, todo, reviews };

  type Item = NavSection["items"][number] & { perm: Permission | Permission[] };
  const allowed = (perm: Permission | Permission[]) => (Array.isArray(perm) ? perm : [perm]).some((p) => can(user.role, p));
  const sections: { title?: string; items: Item[] }[] = [
    {
      items: [
        { href: "/admin", label: "Tableau de bord", icon: "dashboard", exact: true, perm: "dashboard.view" },
        { href: "/admin/a-traiter", label: "À traiter", icon: "todo", badge: c.todo, perm: "dashboard.view" },
        { href: "/admin/saisie", label: "Saisie rapide", icon: "quick", perm: "self.service" },
        { href: "/admin/validations", label: "Validations", icon: "approvals", badge: c.approvals, perm: "dashboard.view" },
        { href: "/admin/moi", label: "Mon dossier", icon: "user", perm: "self.service" },
      ],
    },
    {
      title: "Commercial",
      items: [
        { href: "/admin/demandes", label: "Demandes & réservations", icon: "requests", badge: c?.requests, perm: "requests.manage" },
        { href: "/admin/devis", label: "Devis", icon: "quotes", perm: "quotes.manage" },
        { href: "/admin/devis/express", label: "Devis express", icon: "quick", perm: "quotes.manage" },
        { href: "/admin/devis/simulateur", label: "Simulateur de devis", icon: "profit", perm: "quotes.manage" },
        { href: "/admin/devis/circuit", label: "Circuits et groupes", icon: "destinations", perm: "quotes.manage" },
        { href: "/admin/devis/marche", label: "Prix du marché", icon: "reports", perm: "quotes.manage" },
        { href: "/admin/devis/tarifs", label: "Paramètres tarifaires", icon: "settings", perm: "quotes.manage" },
        { href: "/admin/missions", label: "Missions et trajets", icon: "missions", perm: "missions.manage" },
        { href: "/gestion-navette", label: "Navette Dakar–Thiès", icon: "navette", perm: "navette.view" },
        { href: "/admin/colis", label: "Colis", icon: "parcels", perm: "missions.manage" },
        { href: "/admin/rentabilite", label: "Rentabilité", icon: "profit", perm: ["missions.manage", "reports.view"] },
        { href: "/admin/clients", label: "Clients (CRM)", icon: "customers", perm: "customers.manage" },
        { href: "/admin/messages", label: "Messages", icon: "inbox", badge: c?.messages, perm: "messages.manage" },
      ],
    },
    {
      title: "Flotte",
      items: [
        { href: "/admin/vehicules", label: "Véhicules", icon: "car", perm: "vehicles.manage" },
        { href: "/admin/categories", label: "Catégories", icon: "tags", perm: "catalog.manage" },
        { href: "/admin/equipements", label: "Équipements", icon: "features", perm: "catalog.manage" },
        { href: "/admin/avis", label: "Avis clients", icon: "testimonials", badge: c.reviews, perm: "reviews.manage" },
        { href: "/admin/catalogue", label: "Statistiques catalogue", icon: "reports", perm: "catalog.stats" },
        { href: "/admin/maintenance", label: "Maintenance", icon: "maintenance", perm: "maintenance.manage" },
        { href: "/admin/chauffeurs", label: "Chauffeurs", icon: "drivers", perm: "drivers.manage" },
        { href: "/admin/proprietaires", label: "Propriétaires", icon: "owners", badge: c?.submissions, perm: "owners.manage" },
      ],
    },
    {
      title: "Gestion",
      items: [
        { href: "/admin/contrats", label: "Contrats", icon: "contracts", perm: "contracts.manage" },
        { href: "/admin/documents", label: "Documents officiels", icon: "documents", perm: "contracts.manage" },
        { href: "/admin/entreprise", label: "Dossier entreprise", icon: "documents", perm: "settings.manage" },
        { href: "/admin/fournisseurs", label: "Fournisseurs", icon: "suppliers", badge: c?.overduePayables, perm: "suppliers.manage" },
        { href: "/admin/factures", label: "Facturation", icon: "invoices", perm: "invoices.manage" },
        { href: "/admin/finances", label: "Finances", icon: "finance", perm: "finance.manage" },
        { href: "/admin/comptabilite", label: "Comptabilité", icon: "accounting", perm: "accounting.manage" },
        { href: "/admin/rapports", label: "Rapports & exports", icon: "reports", perm: "reports.view" },
      ],
    },
    {
      title: "Ressources humaines",
      items: [
        { href: "/admin/rh", label: "Personnel", icon: "staff", perm: "hr.manage" },
        { href: "/admin/rh/organisation", label: "Organisation", icon: "org", perm: "hr.manage" },
        { href: "/admin/rh/conges", label: "Congés & absences", icon: "leaves", perm: "hr.manage" },
        { href: "/admin/rh/paie", label: "Paie", icon: "payroll", perm: "payroll.manage" },
      ],
    },
    {
      title: "Contenus",
      items: [
        { href: "/admin/contenu", label: "Contenus du site", icon: "content", perm: "content.manage" },
        { href: "/admin/actualites", label: "Actualités & annonces", icon: "news", perm: "content.manage" },
        { href: "/admin/destinations", label: "Destinations (SEO)", icon: "destinations", perm: "content.manage" },
        { href: "/admin/partenaires", label: "Logos partenaires (site)", icon: "partners", perm: "content.manage" },
        { href: "/admin/temoignages", label: "Témoignages", icon: "testimonials", badge: c?.testimonials, perm: "content.manage" },
      ],
    },
    {
      title: "Administration",
      items: [
        { href: "/admin/utilisateurs", label: "Utilisateurs & rôles", icon: "users", perm: "users.manage" },
        { href: "/admin/parametres", label: "Paramètres", icon: "settings", perm: "settings.manage" },
        { href: "/admin/journal", label: "Journal d'audit", icon: "audit", perm: "audit.view" },
        { href: "/admin/corrections", label: "Corrections", icon: "corrections", perm: "data.correct" },
      ],
    },
  ];

  const visible: NavSection[] = sections
    .map((s) => ({ title: s.title, items: s.items.filter((i) => allowed(i.perm)).map((i) => ({ href: i.href, label: i.label, icon: i.icon, badge: i.badge, exact: i.exact })) }))
    .filter((s) => s.items.length > 0);

  const mobile = [
    { href: "/admin", label: "Accueil", icon: "dashboard" as const, exact: true, perm: "dashboard.view" as Permission },
    { href: "/admin/missions", label: "Trajets", icon: "missions" as const, perm: "missions.manage" as Permission },
    { href: "/admin/saisie", label: "Rapide", icon: "quick" as const, primary: true, perm: "self.service" as Permission },
    can(user.role, "missions.manage")
      ? { href: "/admin/colis", label: "Colis", icon: "parcels" as const, perm: "missions.manage" as Permission }
      : { href: "/admin/moi", label: "Mon dossier", icon: "user" as const, perm: "self.service" as Permission },
    { href: "/admin/a-traiter", label: "À traiter", icon: "todo" as const, badge: c.todo, perm: "dashboard.view" as Permission },
  ]
    .filter((i) => can(user.role, i.perm))
    .map((i) => ({ href: i.href, label: i.label, icon: i.icon, exact: i.exact, primary: i.primary, badge: i.badge }));

  const field = can(user.role, "missions.manage");
  const quick: (QuickAction & { perm: Permission })[] = [
    { href: "/admin/saisie?t=recette", label: "Recette de trajet", icon: "revenue", group: "Saisir", perm: "missions.manage" },
    { href: "/admin/saisie?t=depense-trajet", label: "Dépense de trajet", icon: "fuel", group: "Saisir", perm: "missions.manage" },
    { href: "/admin/saisie?t=colis", label: "Colis", icon: "parcel", group: "Saisir", perm: "missions.manage" },
    { href: "/admin/saisie?t=depense", label: "Dépense", hint: "Hors trajet, avec preuve", icon: "expense", group: "Saisir", perm: field ? "missions.manage" : "self.service" },
    { href: "/admin/devis/express", label: "Devis express", hint: "Trajet simple en une minute", icon: "express", perm: "quotes.manage" },
    { href: "/admin/devis/nouveau", label: "Devis", hint: "Devis détaillé", icon: "quote", perm: "quotes.manage" },
    { href: "/admin/factures/nouvelle", label: "Facture", hint: "Créée en brouillon", icon: "invoice", perm: "invoices.manage" },
    { href: "/admin/missions/nouvelle", label: "Mission", hint: "Trajet, location, mise à disposition", icon: "mission", perm: "missions.manage" },
    { href: "/admin/clients/nouveau", label: "Client", hint: "Son accès à l'espace est créé avec", icon: "customer", perm: "customers.manage" },
    { href: "/admin/vehicules/nouveau", label: "Véhicule", icon: "car", perm: "vehicles.manage" },
    { href: "/admin/chauffeurs/nouveau", label: "Chauffeur", icon: "driver", perm: "drivers.manage" },
    { href: "/admin/proprietaires/nouveau", label: "Propriétaire", icon: "owner", perm: "owners.manage" },
    { href: "/admin/contrats/nouveau", label: "Contrat", icon: "contract", perm: "contracts.manage" },
    { href: "/admin/a-traiter", label: "À traiter", icon: "todo", group: "Suivre", badge: c.todo, perm: "dashboard.view" },
    { href: "/admin/validations", label: "Validations", icon: "approvals", group: "Suivre", badge: c.approvals, perm: "dashboard.view" },
    { href: "/admin/moi", label: "Congé ou avance", icon: "leave", group: "Suivre", perm: "self.service" },
  ];
  const quickActions = quick.filter((a) => can(user.role, a.perm)).map(({ perm: _perm, ...a }) => a);

  return (
    <AppShell
      quickActions={quickActions}
      mobileNav={mobile}
      search
      spaceLabel="Back-office"
      logoUrl={settings.branding.logoUrl}
      logoutAction={logout}
      notificationsHref="/admin/notifications"
      unread={unread}
      user={{ name: user.fullName, subtitle: roleLabel(user.role) }}
      sections={visible}
    >
      <PermissionsProvider perms={ROLE_PERMISSIONS[user.role] ?? []}>{children}</PermissionsProvider>
    </AppShell>
  );
}
