import { DataTable, EmptyState, PageHeader, StatCard } from "@/components/app/ui";
import { requireRole } from "@/server/auth";
import { getOwnerForUser, ownerPayments, ownerUpcomingPayables } from "@/server/queries/owner";
import { paymentCategoryLabel, paymentMethodLabel } from "@/lib/domain";
import { FileLink } from "@/components/app/file-actions";
import { fcfa, fdate } from "@/lib/format";

export const metadata = { title: "Mes paiements" };

export default async function OwnerPaymentsPage() {
  const user = await requireRole("proprietaire");
  const owner = await getOwnerForUser(user.id);
  if (!owner) return <EmptyState title="Profil propriétaire introuvable" />;
  const [rows, upcoming] = await Promise.all([ownerPayments(owner.id), ownerUpcomingPayables(owner.id)]);
  const total = rows.reduce((s, r) => s + r.payment.amount, 0);
  const advances = rows.filter((r) => r.payment.category === "avance").reduce((s, r) => s + r.payment.amount, 0);
  const year = new Date().getFullYear();
  const thisYear = rows.filter((r) => r.payment.paidAt.startsWith(String(year))).reduce((s, r) => s + r.payment.amount, 0);
  return (
    <>
      <PageHeader title="Mes paiements" description="Reversements, avances et cautions versés par SENTRAJET PREMIUM selon vos contrats, avec leur justificatif." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        <StatCard label="Total reçu" value={fcfa(total)} />
        <StatCard label={`Reçu en ${year}`} value={fcfa(thisYear)} />
        <StatCard label="Dont avances" value={fcfa(advances)} />
      </div>
      <DataTable
        columns={[
          { key: "date", label: "Date" },
          { key: "nature", label: "Nature" },
          { key: "amount", label: "Montant" },
          { key: "method", label: "Moyen" },
          { key: "contract", label: "Contrat" },
          { key: "ref", label: "Référence" },
        ]}
        rows={rows.map(({ payment: p, contractNumber }) => ({
          key: p.id,
          cells: {
            date: fdate(p.paidAt),
            nature: paymentCategoryLabel(p.category) || "Reversement",
            amount: (
              <span>
                <span className="font-semibold">{fcfa(p.amount)}</span>
                {(p.taxAmount > 0 || p.withholdingAmount > 0) && (
                  <span className="block text-xs text-muted-foreground">
                    Convenu {fcfa(p.baseAmount ?? p.amount)}
                    {p.taxAmount ? ` + TVA ${fcfa(p.taxAmount)}` : ""}
                    {p.withholdingAmount ? ` - retenue ${fcfa(p.withholdingAmount)}` : ""}
                  </span>
                )}
              </span>
            ),
            method: paymentMethodLabel(p.method),
            contract: contractNumber ? <span className="whitespace-nowrap font-mono text-xs">{contractNumber}</span> : "—",
            ref: (
              <span className="flex flex-wrap items-center gap-2">
                {p.reference ?? "—"}
                {p.proofFileId && (
                  <FileLink src={`/api/files/${p.proofFileId}`} title="Justificatif" className="text-xs text-gold hover:underline">
                    Justificatif
                  </FileLink>
                )}
              </span>
            ),
          },
        }))}
        empty={<EmptyState title="Aucun paiement" text="Les reversements apparaîtront ici dès qu'ils seront enregistrés par notre équipe." />}
      />
      {upcoming.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-1 text-base font-semibold">Prochains forfaits prévus</h2>
          <p className="mb-3 text-sm text-muted-foreground">Selon l&apos;échéancier de votre contrat, avant TVA et retenue éventuelles.</p>
          <DataTable
            columns={[
              { key: "date", label: "Échéance" },
              { key: "label", label: "Libellé" },
              { key: "amount", label: "Montant" },
              { key: "contract", label: "Contrat" },
            ]}
            rows={upcoming.map((u) => ({
              key: u.id,
              cells: { date: fdate(u.dueDate), label: u.label, amount: fcfa(u.amount), contract: <span className="whitespace-nowrap font-mono text-xs">{u.contractNumber}</span> },
            }))}
          />
        </section>
      )}
    </>
  );
}
