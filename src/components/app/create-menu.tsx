"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { QUICK_GROUPS, type QuickAction } from "./quick-actions";
import { quickIcon } from "./quick-icons";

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
      <DropdownMenuContent align="end" className="max-h-[70svh] w-72">
        {QUICK_GROUPS.map((g) => ({
          g,
          items: actions.filter((a) => (a.group ?? "Créer") === g),
        }))
          .filter((x) => x.items.length)
          .map(({ g, items }, i) => (
            <DropdownMenuGroup key={g}>
              {i > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel>{g}</DropdownMenuLabel>
              {items.map((a) => {
                const Icon = quickIcon(a.icon);
                return (
                  <DropdownMenuItem
                    key={a.href}
                    onClick={() => router.push(a.href)}
                    className="items-start gap-2.5 py-1.5"
                  >
                    <Icon className="mt-0.5 text-gold" />
                    <span className="flex flex-col">
                      <span className="font-medium">{a.label}</span>
                      {a.hint && (
                        <span className="text-xs text-muted-foreground">
                          {a.hint}
                        </span>
                      )}
                    </span>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
