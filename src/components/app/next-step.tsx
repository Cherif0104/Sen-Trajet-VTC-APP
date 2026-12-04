import { ArrowRight, Footprints } from "lucide-react";
import { ButtonLink } from "@/components/ui/button-link";
import type { CurrentUser } from "@/server/auth";
import { nextSteps } from "@/server/queries/workflow";
import { cn } from "@/lib/utils";

/** Rappel, en tête de fiche, de l'étape suivante du dossier (celle de la page « À traiter »). */
export async function NextStep({ user, id, self }: { user: CurrentUser; id: string; self?: string }) {
  const steps = (await nextSteps(user)).filter((s) => s.key.endsWith(`:${id}`));
  if (!steps.length) return null;
  return (
    <div className="mb-6 space-y-2">
      {steps.map((s) => (
        <div key={s.key} className={cn("flex flex-col gap-3 rounded-2xl border px-4 py-3 sm:flex-row sm:items-center", s.late ? "border-red-200 bg-red-50" : "border-gold/40 bg-gold/5")}>
          <Footprints className="hidden size-5 shrink-0 text-gold sm:block" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">Prochaine étape : {s.cta.toLowerCase()}</p>
            <p className="text-muted-foreground">{s.detail}</p>
          </div>
          {s.href !== self && (
            <ButtonLink href={s.href} size="sm" className="self-start sm:self-auto">
              {s.cta}
              <ArrowRight className="size-3.5" />
            </ButtonLink>
          )}
        </div>
      ))}
    </div>
  );
}
