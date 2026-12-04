import { Banknote, Building2, CalendarDays, CarFront, ClipboardCheck, FilePlus2, FileSignature, Fuel, Gauge, ListTodo, Package, Receipt, Route, Stamp, UserPlus, Wallet, Zap, type LucideIcon } from "lucide-react";
import type { QuickIcon } from "./quick-actions";

const ICONS: Record<QuickIcon, LucideIcon> = {
  revenue: Wallet,
  fuel: Fuel,
  parcel: Package,
  expense: Banknote,
  quote: FilePlus2,
  express: Zap,
  invoice: Receipt,
  mission: Route,
  customer: UserPlus,
  car: CarFront,
  driver: Gauge,
  owner: Building2,
  contract: FileSignature,
  todo: ListTodo,
  approvals: Stamp,
  leave: CalendarDays,
};

export const quickIcon = (name?: QuickIcon): LucideIcon => (name ? ICONS[name] : ClipboardCheck);
