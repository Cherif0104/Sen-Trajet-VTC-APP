import Link from "next/link";
import { Paperclip } from "lucide-react";
import { PeriodFilter } from "@/components/app/period-filter";
import { Card, FilterSelect, PageHeader, StatCard, StatusBadge } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { CHANNELS, journal, periodOf } from "@/server/queries/finance";
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES, expenseCategoryLabel, paymentMethodLabel } from "@/lib/domain";
import { fcfa, fdate } from "@/lib/format";

export const metadata = { title: "Comptabilité" };

const catLabel = (c: string) => (EXPENSE_CATEGORIES.some((x) => x.value === c) ? expenseCategoryLabel(c) : c);

export default async function AccountingPage({ searchParams }: PageProps<"/admin/comptabilite">) {
  await requirePermission("accounting.manage");
  const sp = await searchParams;
  const period = periodOf(sp);
  const channel = typeof sp.canal === "string" ? sp.canal : "";
  const j = await journal(period);
  const entries = (channel ? j.entries.filter((e) => e.channel === channel) : j.entries).reduce<(typeof j.entries[number] & { balance: number })[]>((acc, e) => {
    acc.push({ ...e, balance: (acc.at(-1)?.balance ?? 0) + e.inflow - e.outflow });
    return acc;
  }, []);
  const byChannel = CHANNELS.map((c) => {
    const rows = j.entries.filter((e) => e.channel === c.value);
    return { ...c, inflow: rows.reduce((s, e) => s + e.inflow, 0), outflow: rows.reduce((s, e) => s + e.outflow, 0), count: rows.length };
  }).filter((c) => c.count > 0);
  const missingProof = entries.filter((e) => !e.proof.fileId && !e.proof.url && !e.proof.reference).length;
  const qs = new URLSearchParams({ from: period.from, to: period.to }).toString();

  return (
    <>
      <PageHeader
        title="Comptabilité"
        description="Journal de trésorerie avec les pièces justificatives : chaque écriture renvoie à sa preuve (facture, reçu, référence ou lien de transaction)."
        actions={
          <>
            <ButtonLink href={`/api/export/journal?${qs}`} variant="outline">
              Exporter le journal (CSV)
            </ButtonLink>
            <ButtonLink href={`/api/export/depenses?${qs}`} variant="outline">
              Exporter les dépenses
            </ButtonLink>
          </>
        }
      />
      <PeriodFilter action="/admin/comptabilite" from={period.from} to={period.to} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Recettes" value={fcfa(j.totals.cashIn + j.totals.tripIn)} hint={j.totals.tripIn ? `dont ${fcfa(j.totals.tripIn)} encaissés pendant les trajets` : undefined} />
        <StatCard label="Dépenses et reversements" value={fcfa(j.totals.payouts + j.totals.expTtc)} />
        <StatCard label="Solde de la période" value={<span className={j.totals.net < 0 ? "text-red-600" : ""}>{fcfa(j.totals.net)}</span>} />
        <StatCard label="Pièces à régulariser" value={j.pending.length} hint={missingProof ? `${missingProof} écriture(s) sans pièce dans le journal` : "Toutes les écritures ont leur preuve"} />
      </div>

      {byChannel.length > 0 && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {byChannel.map((c) => (
            <Link key={c.value} href={`/admin/comptabilite?${qs}&canal=${c.value}`} className={`rounded-2xl border bg-white p-4 text-sm hover:border-gold ${channel === c.value ? "border-gold" : "border-border"}`}>
              <p className="font-medium">{c.label}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                + {fcfa(c.inflow)} · − {fcfa(c.outflow)}
              </p>
              <p className={`mt-1 text-base font-semibold ${c.inflow - c.outflow < 0 ? "text-red-600" : ""}`}>{fcfa(c.inflow - c.outflow)}</p>
            </Link>
          ))}
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card
          title={`Journal${channel ? ` — ${CHANNELS.find((c) => c.value === channel)?.label}` : ""} (${entries.length} écritures)`}
          actions={
            <form action="/admin/comptabilite" className="flex items-center gap-2">
              <input type="hidden" name="from" value={period.from} />
              <input type="hidden" name="to" value={period.to} />
              <FilterSelect name="canal" value={channel} options={CHANNELS} placeholder="Tous les canaux" />
              <button type="submit" className="h-10 rounded-lg bg-ink px-3 text-sm font-semibold text-gold-light hover:bg-graphite">
                Filtrer
              </button>
            </form>
          }
        >
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune écriture sur la période.</p>
          ) : (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-mist/70 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Date</th>
                    <th className="px-4 py-2 font-medium">Pièce · libellé</th>
                    <th className="px-4 py-2 text-right font-medium">Recette</th>
                    <th className="px-4 py-2 text-right font-medium">Dépense</th>
                    <th className="px-4 py-2 text-right font-medium">Solde</th>
                    <th className="px-4 py-2 font-medium">Preuve</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {entries.map((e) => {
                    return (
                      <tr key={e.id}>
                        <td className="px-4 py-2 whitespace-nowrap">{fdate(e.date)}</td>
                        <td className="px-4 py-2">
                          {e.href ? (
                            <Link href={e.href} className="font-medium hover:text-gold">
                              {e.label}
                            </Link>
                          ) : (
                            <span className="font-medium">{e.label}</span>
                          )}
                          <span className="block text-xs text-muted-foreground">
                            {e.piece} · {catLabel(e.category)}
                            {e.method ? ` · ${paymentMethodLabel(e.method)}` : ""}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-right whitespace-nowrap text-emerald-700">{e.inflow ? fcfa(e.inflow) : ""}</td>
                        <td className="px-4 py-2 text-right whitespace-nowrap text-red-600">{e.outflow ? fcfa(e.outflow) : ""}</td>
                        <td className="px-4 py-2 text-right whitespace-nowrap font-medium">{fcfa(e.balance)}</td>
                        <td className="px-4 py-2 text-xs">
                          {e.proof.fileId ? (
                            <a href={`/api/files/${e.proof.fileId}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gold hover:underline">
                              <Paperclip className="size-3.5" /> Pièce
                            </a>
                          ) : e.proof.url ? (
                            <a href={e.proof.url} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
                              Lien
                            </a>
                          ) : e.proof.reference ? (
                            <span className="text-muted-foreground">Réf. {e.proof.reference}</span>
                          ) : (
                            <span className="font-medium text-destructive">Manquante</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Pièces à régulariser">
          {j.pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune dépense en attente sur la période.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {j.pending.map(({ e }) => (
                <li key={e.id}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium">{e.label}</span>
                    <span className="font-semibold">{fcfa(e.amountTtc)}</span>
                  </span>
                  <span className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    {fdate(e.spentAt)} · {expenseCategoryLabel(e.category)}
                    <StatusBadge list={EXPENSE_STATUSES} value={e.status} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            Les dépenses à valider passent par <Link href="/admin/validations" className="underline">Validations</Link> ; les pièces manquantes se joignent depuis{" "}
            <Link href="/admin/finances" className="underline">Finances</Link>.
          </p>
        </Card>
      </div>
    </>
  );
}
