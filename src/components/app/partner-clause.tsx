"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Handshake } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { saveCircuitDefaults } from "@/server/actions/circuit";

/** Clause « véhicule d'un partenaire » ajoutée aux conditions du devis quand la case est cochée. */
export function PartnerClause({ defaultText, defaultChecked = false, canSave, className }: { defaultText: string; defaultChecked?: boolean; canSave: boolean; className?: string }) {
  const [checked, setChecked] = useState(defaultChecked);
  const [text, setText] = useState(defaultText);
  const [saving, startSaving] = useTransition();
  return (
    <div className={className}>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="size-4" />
        <Handshake className="size-4 text-gold" /> Véhicule fourni par un partenaire : ajouter la clause au devis
      </label>
      {checked && (
        <div className="mt-2 space-y-1">
          <Textarea name="partnerClause" value={text} onChange={(e) => setText(e.target.value)} aria-label="Clause véhicule partenaire" className="min-h-24 rounded-lg bg-white text-base md:text-sm" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Imprimée dans les conditions du devis. Relisez-la avant l&apos;envoi.</p>
            {canSave && text.trim() !== defaultText.trim() && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                disabled={saving || !text.trim()}
                onClick={() =>
                  startSaving(async () => {
                    const fd = new FormData();
                    fd.set("partnerClause", text);
                    const r = await saveCircuitDefaults(fd);
                    if (r.ok) toast.success(r.message ?? "Enregistré.");
                    else toast.error(r.message ?? "Erreur.");
                  })
                }
              >
                Garder ce texte par défaut
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
