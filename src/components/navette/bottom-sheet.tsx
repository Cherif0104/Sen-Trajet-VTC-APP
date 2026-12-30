"use client";

import { X } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/** Feuille qui monte du bas de l'écran, avec poignée, pour les choix et les détails. */
export function BottomSheet({
  trigger,
  title,
  description,
  children,
  open,
  onOpenChange,
  className,
}: {
  trigger?: React.ReactElement;
  title: string;
  description?: string;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger && <SheetTrigger render={trigger} />}
      <SheetContent side="bottom" showCloseButton={false} className={cn("max-h-[88dvh] gap-0 rounded-t-3xl border-0 bg-white pb-safe", className)}>
        <SheetClose className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-ivory text-ink" aria-label="Fermer">
          <X className="size-4" />
        </SheetClose>
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-black/10" aria-hidden />
        <SheetHeader className="px-5 pt-3 pr-14 pb-2">
          <SheetTitle className="text-lg font-bold text-ink">{title}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        <div className="overflow-y-auto px-5 pb-6">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
