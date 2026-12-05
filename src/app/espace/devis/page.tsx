import Link from "next/link";
import { QuoteActions } from "@/components/app/quote-actions";
import { DataTable, EmptyState, PageHeader, StatusBadge } from "@/components/app/ui";
import { requireRole } from "@/server/auth";
import { myQuotes } from "@/server/queries/client";
import { QUOTE_STATUSES } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";
import { FileActions } from "@/components/app/file-actions";

export const metadata = { title: "Mes devis" };

export default async function MyQuotesPage() {
  const user = await requireRole("client");
  const rows = await myQuotes(user);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Mes devis" description="Consultez, téléchargez et validez les devis qui vous sont adressés." />
      <DataTable
        columns={[
          { key: "number", label: "Devis" },
          { key: "ref", label: "Demande" },
          { key: "total", label: "Montant TTC" },
          { key: "valid", label: "Validité" },
          { key: "status", label: "Statut" },
          { key: "actions", label: "", className: "text-right" },
        ]}
        rows={rows.map(({ quote: q, reference }) => ({
          key: q.id,
          cells: {
            number: (
              <Link href={`/espace/devis/${q.id}`} className="whitespace-nowrap font-mono text-xs font-medium hover:text-gold">
                {q.number}
              </Link>
            ),
            ref: q.requestId ? (
              <Link href={`/espace/demandes/${q.requestId}`} className="whitespace-nowrap font-mono text-xs hover:text-gold">
                {reference}
              </Link>
            ) : (
              "—"
            ),
            total: <span className="font-medium">{fcfa(q.total)}</span>,
            valid: fdate(q.validUntil),
            status: <StatusBadge list={QUOTE_STATUSES} value={q.status} />,
            actions: (
              <div className="flex justify-end gap-2">
                <FileActions src={`/api/pdf/devis/${q.id}`} title={`Devis ${q.number}`} size="sm" />
                <Link href={`/espace/devis/${q.id}`} className="self-center text-xs font-semibold text-gold hover:underline">
                  {q.status === "accepte" ? "Paiement" : q.status === "envoye" ? "Négocier" : "Ouvrir"}
                </Link>
                {q.status === "envoye" && (q.validUntil && q.validUntil < today ? <span className="self-center text-xs text-muted-foreground">Validité dépassée : contactez-nous pour une offre à jour.</span> : <QuoteActions quoteId={q.id} />)}
              </div>
            ),
          },
        }))}
        empty={<EmptyState title="Aucun devis" text="Les devis préparés par notre équipe apparaîtront ici." />}
      />
    </>
  );
}
