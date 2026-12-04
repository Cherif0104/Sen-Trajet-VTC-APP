export const QUICK_GROUPS = ["Saisir", "Créer", "Suivre"] as const;
export type QuickGroup = (typeof QUICK_GROUPS)[number];
export type QuickIcon =
  | "revenue"
  | "fuel"
  | "parcel"
  | "expense"
  | "quote"
  | "express"
  | "invoice"
  | "mission"
  | "customer"
  | "car"
  | "driver"
  | "owner"
  | "contract"
  | "todo"
  | "approvals"
  | "leave";
export type QuickAction = { href: string; label: string; hint?: string; icon?: QuickIcon; group?: QuickGroup; badge?: number };
