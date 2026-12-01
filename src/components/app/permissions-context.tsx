"use client";

import { createContext, useContext } from "react";
import type { Permission } from "@/lib/permissions";

const PermissionsContext = createContext<readonly Permission[]>([]);

/** Droits de l'utilisateur connecté, pour n'afficher que les raccourcis qu'il peut utiliser. */
export function PermissionsProvider({ perms, children }: { perms: readonly Permission[]; children: React.ReactNode }) {
  return <PermissionsContext.Provider value={perms}>{children}</PermissionsContext.Provider>;
}

export const useCan = () => {
  const perms = useContext(PermissionsContext);
  return (p: Permission) => perms.includes(p);
};
