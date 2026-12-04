"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { ActionForm, SubmitButton, TextAreaField, useFormState } from "@/components/forms";
import { submitReview } from "@/server/actions/reviews";
import { REVIEW_CRITERIA } from "@/lib/catalog";
import { cn } from "@/lib/utils";

function StarField({ name, label }: { name: string; label: string }) {
  const state = useFormState();
  const [value, setValue] = useState(Number(state?.values?.[name]) || 0);
  const [hover, setHover] = useState(0);
  const error = state?.errors?.[name];
  return (
    <fieldset className="flex flex-wrap items-center justify-between gap-2 py-1.5">
      <legend className="float-left text-sm">{label}</legend>
      <span className="flex" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer p-0.5" onMouseEnter={() => setHover(n)}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => setValue(n)} className="peer sr-only" />
            <Star className={cn("size-6 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-gold", n <= (hover || value) ? "fill-gold text-gold" : "text-border")} aria-hidden />
            <span className="sr-only">
              {n} étoile{n > 1 ? "s" : ""}
            </span>
          </label>
        ))}
      </span>
      {error && <span className="w-full text-right text-xs text-destructive">{error}</span>}
    </fieldset>
  );
}

export function ReviewForm({ missionId, hasDriver }: { missionId: string; hasDriver: boolean }) {
  return (
    <ActionForm action={submitReview} className="space-y-4">
      <input type="hidden" name="missionId" value={missionId} />
      <div className="divide-y divide-border rounded-xl border border-border px-4">
        <p className="py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Le véhicule</p>
        {REVIEW_CRITERIA.map((c) => (
          <StarField key={c.value} name={`r_${c.value}`} label={c.label} />
        ))}
      </div>
      <div className="divide-y divide-border rounded-xl border border-border px-4">
        <p className="py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">La prestation</p>
        <StarField name="serviceRating" label="Qualité du service (ponctualité, accueil, organisation)" />
        {hasDriver && <StarField name="driverRating" label="Le chauffeur" />}
      </div>
      <TextAreaField name="comment" label="Votre commentaire (facultatif)" rows={4} maxLength={1500} hint="Publié avec votre prénom et l'initiale de votre nom, après vérification par notre équipe." />
      <SubmitButton pendingLabel="Envoi…">Publier mon avis</SubmitButton>
    </ActionForm>
  );
}
