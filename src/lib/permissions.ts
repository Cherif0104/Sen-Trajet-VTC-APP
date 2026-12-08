import type { Role } from "./domain";

export const PERMISSIONS = [
  "dashboard.view",
  "self.service",
  "requests.manage",
  "quotes.manage",
  "missions.manage",
  "customers.manage",
  "vehicles.manage",
  "catalog.manage",
  "vehicles.publish",
  "reviews.manage",
  "catalog.stats",
  "owners.manage",
  "drivers.manage",
  "contracts.manage",
  "invoices.manage",
  "finance.manage",
  "suppliers.manage",
  "accounting.manage",
  "hr.manage",
  "payroll.manage",
  "reports.view",
  "maintenance.manage",
  "content.manage",
  "messages.manage",
  "users.manage",
  "settings.manage",
  "audit.view",
  "data.correct",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: ALL,
  admin: ALL.filter((p) => p !== "data.correct"),
  commercial: [
    "dashboard.view",
    "self.service",
    "requests.manage",
    "quotes.manage",
    "missions.manage",
    "customers.manage",
    "contracts.manage",
    "content.manage",
    "messages.manage",
    "reviews.manage",
    "catalog.stats",
  ],
  flotte: [
    "dashboard.view",
    "self.service",
    "vehicles.manage",
    "catalog.manage",
    "catalog.stats",
    "owners.manage",
    "drivers.manage",
    "missions.manage",
    "maintenance.manage",
    "suppliers.manage",
    "contracts.manage",
  ],
  financier: [
    "dashboard.view",
    "self.service",
    "invoices.manage",
    "finance.manage",
    "suppliers.manage",
    "accounting.manage",
    "payroll.manage",
    "reports.view",
    "contracts.manage",
    "quotes.manage",
  ],
  rh: ["dashboard.view", "self.service", "hr.manage", "payroll.manage", "drivers.manage", "contracts.manage"],
  mecanicien: ["dashboard.view", "self.service", "maintenance.manage"],
  employe: ["dashboard.view", "self.service"],
  client: [],
  proprietaire: [],
  chauffeur: ["self.service"],
};

export function can(role: string | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (ROLE_PERMISSIONS[role as Role] ?? []).includes(permission);
}

export function isStaff(role: string | null | undefined): boolean {
  return !!role && can(role, "dashboard.view");
}

export function homeFor(role: string): string {
  if (isStaff(role)) return "/admin";
  if (role === "proprietaire") return "/proprietaire";
  if (role === "chauffeur") return "/chauffeur";
  return "/espace";
}

export const PERMISSION_LABELS: Record<Permission, string> = {
  "dashboard.view": "Tableau de bord",
  "self.service": "Mon dossier : congés, avances, notes de frais, bulletins",
  "requests.manage": "Demandes et réservations",
  "quotes.manage": "Devis",
  "missions.manage": "Missions",
  "customers.manage": "Clients (CRM)",
  "vehicles.manage": "Véhicules",
  "catalog.manage": "Catégories et équipements",
  "vehicles.publish": "Valider la publication d'un véhicule sur le site",
  "reviews.manage": "Modérer les avis clients",
  "catalog.stats": "Statistiques du catalogue",
  "owners.manage": "Propriétaires partenaires",
  "drivers.manage": "Chauffeurs",
  "contracts.manage": "Contrats",
  "invoices.manage": "Facturation",
  "finance.manage": "Finances",
  "suppliers.manage": "Fournisseurs",
  "accounting.manage": "Comptabilité (journal, pièces, exports)",
  "hr.manage": "Ressources humaines (dossiers du personnel)",
  "payroll.manage": "Paie (bulletins et versements)",
  "reports.view": "Rapports et exports",
  "maintenance.manage": "Maintenance",
  "content.manage": "Contenus, partenaires, témoignages",
  "messages.manage": "Messages",
  "users.manage": "Utilisateurs et rôles",
  "settings.manage": "Paramètres",
  "audit.view": "Journal d'audit",
  "data.correct": "Corrections : modifier, dupliquer ou supprimer toute saisie (super administrateur)",
};
