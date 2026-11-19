import Link from "next/link";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { deleteRecord, duplicateRecord, invoiceBackToDraft, reopenMission } from "@/server/actions/corrections";
import type { CorrectionType } from "@/lib/corrections";

/** Raccourcis du super administrateur sur une fiche : rouvrir, dupliquer, supprimer. */
export function SuperAdminBar({ type, id, what, reopen, backToDraft }: { type: CorrectionType; id: string; what: string; reopen?: boolean; backToDraft?: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <span className="font-medium">Super administrateur</span>
      {reopen && (
        <ConfirmActionButton action={reopenMission} fields={{ id }} confirm="Rouvrir cette mission ? Ses recettes, dépenses et informations redeviennent modifiables." variant="outline" size="sm">
          Rouvrir
        </ConfirmActionButton>
      )}
      {backToDraft && (
        <ConfirmActionButton action={invoiceBackToDraft} fields={{ id }} confirm="Repasser cette facture en brouillon ? Ses paiements doivent avoir été supprimés." variant="outline" size="sm">
          Repasser en brouillon
        </ConfirmActionButton>
      )}
      <ConfirmActionButton action={duplicateRecord} fields={{ type, id }} confirm="Créer une copie ?" variant="outline" size="sm">
        Dupliquer
      </ConfirmActionButton>
      <ConfirmActionButton action={deleteRecord} fields={{ type, id, next: type === "mission" ? "/admin/missions" : "/admin/factures" }} confirm={`Supprimer définitivement ${what} ? Le contenu reste consultable dans le journal d'audit.`} variant="destructive" size="sm">
        Supprimer
      </ConfirmActionButton>
      <Link href={`/admin/corrections?type=${type === "mission" ? "revenue" : "payment"}`} className="ml-auto text-xs underline">
        {type === "mission" ? "Corriger une recette" : "Corriger un paiement"}
      </Link>
    </div>
  );
}
