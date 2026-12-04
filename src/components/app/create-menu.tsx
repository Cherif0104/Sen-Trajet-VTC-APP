"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { QuickAction } from "./app-shell";

export function CreateMenu({ actions }: { actions: QuickAction[] }) {
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="inline-flex size-10 items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-medium text-gold-light hover:bg-ink/90 md:h-10 md:w-auto md:rounded-lg md:px-3"
        aria-label="Créer"
      >
        <Plus className="size-5 md:size-4" />
        <span className="hidden md:inline">Créer</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Créer</DropdownMenuLabel>
          {actions.map((a) => (
            <DropdownMenuItem key={a.href} onClick={() => router.push(a.href)} className="flex-col items-start gap-0 py-1.5">
              <span className="font-medium">{a.label}</span>
              {a.hint && <span className="text-xs text-muted-foreground">{a.hint}</span>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
