import type { Permission } from "@/lib/permissions";

export type QuickKind = "client" | "vehicule" | "chauffeur" | "fournisseur" | "proprietaire";

export const QUICK_KINDS: Record<QuickKind, { permission: Permission; title: string; button: string }> = {
  client: { permission: "customers.manage", title: "Nouveau client ou prospect", button: "Nouveau client" },
  vehicule: { permission: "vehicles.manage", title: "Nouveau véhicule", button: "Nouveau véhicule" },
  chauffeur: { permission: "drivers.manage", title: "Nouveau chauffeur", button: "Nouveau chauffeur" },
  fournisseur: { permission: "suppliers.manage", title: "Nouveau fournisseur", button: "Nouveau fournisseur" },
  proprietaire: { permission: "owners.manage", title: "Nouveau propriétaire", button: "Nouveau propriétaire" },
};
