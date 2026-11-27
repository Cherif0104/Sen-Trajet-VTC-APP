import Link from "next/link";
import { AlertTriangle, CheckCircle2, Info, TrendingDown } from "lucide-react";
import { OpeningForm } from "@/components/app/accounting-forms";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { PeriodFilter } from "@/components/app/period-filter";
import { Card, PageHeader, StatCard } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { accountingOverview, type Insight } from "@/server/accounting";
import { closeMonth, deleteOpening, reopenMonth } from "@/server/actions/accounting";
import { getDb, schema } from "@/server/db";
import { periodOf } from "@/server/queries/finance";
import { entryTotals, ledger, trialBalance, type Entry } from "@/lib/accounting";
import { ACCOUNTS, JOURNALS, POSTING_RULES, accountLabel } from "@/lib/syscohada";
import { fcfa, fdate } from "@/lib/format";
import { PiecesView } from "./pieces-view";

export const metadata = { title: "Comptabilité" };

const VIEWS = [
  { value: "synthese", label: "Synthèse et analyse" },
  { value: "journal", label: "Journaux" },
  { value: "grand-livre", label: "Grand livre" },
  { value: "balance", label: "Balance" },
  { value: "bilan", label: "Bilan" },
  { value: "resultat", label: "Compte de résultat" },
  { value: "flux", label: "Emplois et ressources" },
  { value: "pieces", label: "Pièces justificatives" },
  { value: "cloture", label: "Clôture et ouverture" },
  { value: "plan", label: "Plan comptable" },
] as const;
type View = (typeof VIEWS)[number]["value"];

const amount = (n: number) => (n ? fcfa(n) : "");
const sp1 = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function AccountingPage({ searchParams }: PageProps<"/admin/comptabilite">) {
  await requirePermission("accounting.manage");
  const sp = await searchParams;
  const view: View = VIEWS.some((v) => v.value === sp.vue) ? (sp.vue as View) : "synthese";
  const { from, to } = periodOf(sp);
  const qs = `from=${from}&to=${to}`;

  return (
    <>
      <PageHeader
        title="Comptabilité"
        description="Tenue automatique selon le plan SYSCOHADA révisé : chaque dépense, recette, facture, paie ou échéance saisie produit son écriture en partie double, sans ressaisie."
        actions={
          <ButtonLink href={`/api/export/ecritures?${qs}`} variant="outline">
            Exporter les écritures (CSV)
          </ButtonLink>
        }
      />
      <nav className="-mx-1 mb-4 flex gap-1 overflow-x-auto pb-1" aria-label="Vues comptables">
        {VIEWS.map((v) => (
          <Link
            key={v.value}
            href={`/admin/comptabilite?vue=${v.value}&${qs}`}
            aria-current={view === v.value ? "page" : undefined}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${view === v.value ? "border-ink bg-ink text-gold-light" : "border-border bg-white hover:border-gold"}`}
          >
            {v.label}
          </Link>
        ))}
      </nav>
      {view !== "plan" && view !== "cloture" && <PeriodFilter action="/admin/comptabilite" from={from} to={to} params={{ vue: view }} />}
      {view === "pieces" ? <PiecesView sp={sp} /> : view === "plan" ? <PlanView /> : <LedgerViews view={view} from={from} to={to} sp={sp} />}
    </>
  );
}

async function LedgerViews({ view, from, to, sp }: { view: View; from: string; to: string; sp: Record<string, string | string[] | undefined> }) {
  const o = await accountingOverview(from, to);
  switch (view) {
    case "journal":
      return <JournalView entries={o.inPeriod} journal={sp1(sp.j)} from={from} to={to} />;
    case "grand-livre":
      return <LedgerView all={o.all} from={from} to={to} account={sp1(sp.compte)} />;
    case "balance":
      return <BalanceView all={o.all} inPeriod={o.inPeriod} to={to} />;
    case "bilan":
      return <SheetView sheet={o.sheet} to={to} />;
    case "resultat":
      return <IncomeView o={o} />;
    case "flux":
      return <FlowView flow={o.flow} from={from} to={to} />;
    case "cloture":
      return <ClosingView all={o.all} />;
    default:
      return <Synthesis o={o} from={from} to={to} />;
  }
}

type Overview = Awaited<ReturnType<typeof accountingOverview>>;

const TONE = {
  good: { icon: CheckCircle2, cls: "border-emerald-200 bg-emerald-50 text-emerald-900" },
  info: { icon: Info, cls: "border-border bg-white" },
  warning: { icon: AlertTriangle, cls: "border-amber-200 bg-amber-50 text-amber-900" },
  danger: { icon: TrendingDown, cls: "border-red-200 bg-red-50 text-red-900" },
} as const;

function InsightCard({ i }: { i: Insight }) {
  const t = TONE[i.tone];
  return (
    <li className={`flex gap-3 rounded-2xl border p-4 text-sm ${t.cls}`}>
      <t.icon className="mt-0.5 size-4 shrink-0" />
      <span>
        <span className="font-semibold">{i.title}</span>
        <span className="mt-1 block opacity-90">{i.text}</span>
      </span>
    </li>
  );
}

function Synthesis({ o, from, to }: { o: Overview; from: string; to: string }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard label="Chiffre d'affaires" value={fcfa(o.income.totalProducts)} hint="Comptes 70" />
        <StatCard label="Charges" value={fcfa(o.income.totalCharges)} hint="Comptes 60 à 66" />
        <StatCard label="Résultat de la période" value={<span className={o.income.result < 0 ? "text-red-600" : ""}>{fcfa(o.income.result)}</span>} />
        <StatCard label={`Trésorerie au ${fdate(to)}`} value={<span className={o.sheet.cash < 0 ? "text-red-600" : ""}>{fcfa(o.sheet.cash)}</span>} hint="Caisse, banque et mobile money" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card title={`Lecture de la période du ${fdate(from)} au ${fdate(to)}`}>
          <ul className="space-y-3">
            {o.insights.map((i) => (
              <InsightCard key={i.title} i={i} />
            ))}
          </ul>
        </Card>
        <div className="space-y-6">
          <Card title="Contrôles automatiques">
            <ul className="space-y-2 text-sm">
              <li className="flex justify-between gap-2">
                <span>Total débit</span>
                <span className="font-medium">{fcfa(o.check.debit)}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span>Total crédit</span>
                <span className="font-medium">{fcfa(o.check.credit)}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span>Équilibre du bilan</span>
                <span className={`font-medium ${o.sheet.balanced ? "text-emerald-700" : "text-red-600"}`}>{o.sheet.balanced ? "Actif = Passif" : `Écart ${fcfa(o.sheet.totalAssets - o.sheet.totalLiabilities)}`}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span>Écritures de la période</span>
                <span className="font-medium">{o.inPeriod.length}</span>
              </li>
            </ul>
          </Card>
          <Card title="Cadre">
            <p className="text-sm text-muted-foreground">
              Les écritures suivent le plan SYSCOHADA révisé (OHADA), applicable au Sénégal. Le logiciel les génère et les contrôle à partir de vos saisies ; la table d&apos;imputation est consultable dans l&apos;onglet{" "}
              <Link href="/admin/comptabilite?vue=plan" className="underline">
                Plan comptable
              </Link>
              . Les états financiers annuels et la déclaration fiscale (DSF) restent à faire viser par un expert-comptable inscrit à l&apos;ONECCA lorsque la loi l&apos;exige.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

function EntryTable({ entries }: { entries: Entry[] }) {
  if (!entries.length) return <p className="text-sm text-muted-foreground">Aucune écriture sur la période.</p>;
  const total = entries.reduce((s, e) => s + entryTotals(e).debit, 0);
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-mist/70 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">Date · pièce</th>
            <th className="px-4 py-2 font-medium">Compte</th>
            <th className="px-4 py-2 font-medium">Libellé</th>
            <th className="px-4 py-2 text-right font-medium">Débit</th>
            <th className="px-4 py-2 text-right font-medium">Crédit</th>
          </tr>
        </thead>
        {entries.map((e) => (
          <tbody key={e.key} className="border-t border-border">
            {e.lines.map((l, i) => (
              <tr key={i} className={e.unjustified ? "bg-amber-50/60" : undefined}>
                <td className="px-4 py-1.5 align-top whitespace-nowrap">
                  {i === 0 && (
                    <>
                      {fdate(e.date)}
                      <span className="block font-mono text-[11px] text-muted-foreground">{e.number}</span>
                    </>
                  )}
                </td>
                <td className={`px-4 py-1.5 font-mono text-xs ${l.credit ? "pl-8" : ""}`}>
                  {l.account} <span className="font-sans text-muted-foreground">{accountLabel(l.account)}</span>
                </td>
                <td className="px-4 py-1.5">
                  {i === 0 &&
                    (e.href ? (
                      <Link href={e.href} className="hover:text-gold">
                        {e.label}
                      </Link>
                    ) : (
                      e.label
                    ))}
                  {i === 0 && e.unjustified && <span className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 text-[11px] text-amber-900">Sans justificatif</span>}
                </td>
                <td className="px-4 py-1.5 text-right whitespace-nowrap">{amount(l.debit)}</td>
                <td className="px-4 py-1.5 text-right whitespace-nowrap">{amount(l.credit)}</td>
              </tr>
            ))}
          </tbody>
        ))}
        <tfoot className="border-t-2 border-ink font-semibold">
          <tr>
            <td className="px-4 py-2" colSpan={3}>
              Total ({entries.length} écritures)
            </td>
            <td className="px-4 py-2 text-right">{fcfa(total)}</td>
            <td className="px-4 py-2 text-right">{fcfa(entries.reduce((s, e) => s + entryTotals(e).credit, 0))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function JournalView({ entries, journal, from, to }: { entries: Entry[]; journal: string; from: string; to: string }) {
  const list = journal ? entries.filter((e) => e.journal === journal) : entries;
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href={`/admin/comptabilite?vue=journal&from=${from}&to=${to}`} className={`rounded-lg border px-3 py-1.5 text-sm ${!journal ? "border-gold bg-gold/10" : "border-border bg-white"}`}>
          Journal général
        </Link>
        {JOURNALS.map((j) => {
          const n = entries.filter((e) => e.journal === j.value).length;
          return (
            <Link key={j.value} href={`/admin/comptabilite?vue=journal&j=${j.value}&from=${from}&to=${to}`} className={`rounded-lg border px-3 py-1.5 text-sm ${journal === j.value ? "border-gold bg-gold/10" : "border-border bg-white"}`}>
              {j.value} · {j.label} <span className="text-muted-foreground">({n})</span>
            </Link>
          );
        })}
      </div>
      <Card title={journal ? JOURNALS.find((j) => j.value === journal)?.label : "Journal général (toutes les écritures, au jour le jour)"}>
        <EntryTable entries={list} />
      </Card>
    </>
  );
}

function LedgerView({ all, from, to, account }: { all: Entry[]; from: string; to: string; account: string }) {
  const bal = trialBalance(all.filter((e) => e.date <= to));
  if (!account)
    return (
      <Card title="Choisissez un compte">
        {bal.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun compte mouvementé.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {bal.map((r) => (
              <li key={r.account}>
                <Link href={`/admin/comptabilite?vue=grand-livre&compte=${r.account}&from=${from}&to=${to}`} className="flex justify-between gap-2 rounded-xl border border-border bg-white p-3 text-sm hover:border-gold">
                  <span>
                    <span className="font-mono text-xs">{r.account}</span> {r.label}
                  </span>
                  <span className="font-medium whitespace-nowrap">{fcfa(r.solde)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  const before = ledger(all.filter((e) => e.date < from), account).at(-1)?.balance ?? 0;
  const rows = ledger(all.filter((e) => e.date >= from && e.date <= to), account).map((r) => ({ ...r, balance: r.balance + before }));
  return (
    <Card
      title={`Compte ${account} — ${accountLabel(account)}`}
      actions={
        <ButtonLink href={`/admin/comptabilite?vue=grand-livre&from=${from}&to=${to}`} variant="outline" size="sm">
          Tous les comptes
        </ButtonLink>
      }
    >
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-mist/70 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Date · pièce</th>
              <th className="px-4 py-2 font-medium">Libellé</th>
              <th className="px-4 py-2 text-right font-medium">Débit</th>
              <th className="px-4 py-2 text-right font-medium">Crédit</th>
              <th className="px-4 py-2 text-right font-medium">Solde</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            <tr className="bg-mist/40">
              <td className="px-4 py-2" colSpan={4}>
                Solde au {fdate(from)} (report)
              </td>
              <td className="px-4 py-2 text-right font-medium">{fcfa(before)}</td>
            </tr>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="px-4 py-2 whitespace-nowrap">
                  {fdate(r.date)}
                  <span className="block font-mono text-[11px] text-muted-foreground">{r.number}</span>
                </td>
                <td className="px-4 py-2">
                  {r.href ? (
                    <Link href={r.href} className="hover:text-gold">
                      {r.label}
                    </Link>
                  ) : (
                    r.label
                  )}
                </td>
                <td className="px-4 py-2 text-right">{amount(r.debit)}</td>
                <td className="px-4 py-2 text-right">{amount(r.credit)}</td>
                <td className="px-4 py-2 text-right font-medium">{fcfa(r.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function BalanceView({ all, inPeriod, to }: { all: Entry[]; inPeriod: Entry[]; to: string }) {
  const end = trialBalance(all.filter((e) => e.date <= to));
  const moves = new Map(trialBalance(inPeriod).map((r) => [r.account, r]));
  const t = end.reduce(
    (s, r) => ({ d: s.d + (moves.get(r.account)?.debit ?? 0), c: s.c + (moves.get(r.account)?.credit ?? 0), sd: s.sd + Math.max(r.solde, 0), sc: s.sc + Math.max(-r.solde, 0) }),
    { d: 0, c: 0, sd: 0, sc: 0 },
  );
  return (
    <Card title={`Balance générale au ${fdate(to)}`}>
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-mist/70 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Compte</th>
              <th className="px-4 py-2 text-right font-medium">Mouvements débit</th>
              <th className="px-4 py-2 text-right font-medium">Mouvements crédit</th>
              <th className="px-4 py-2 text-right font-medium">Solde débiteur</th>
              <th className="px-4 py-2 text-right font-medium">Solde créditeur</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {end.map((r) => (
              <tr key={r.account}>
                <td className="px-4 py-2">
                  <span className="font-mono text-xs">{r.account}</span> {r.label}
                </td>
                <td className="px-4 py-2 text-right">{amount(moves.get(r.account)?.debit ?? 0)}</td>
                <td className="px-4 py-2 text-right">{amount(moves.get(r.account)?.credit ?? 0)}</td>
                <td className="px-4 py-2 text-right">{amount(Math.max(r.solde, 0))}</td>
                <td className="px-4 py-2 text-right">{amount(Math.max(-r.solde, 0))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-ink font-semibold">
            <tr>
              <td className="px-4 py-2">Totaux</td>
              <td className="px-4 py-2 text-right">{fcfa(t.d)}</td>
              <td className="px-4 py-2 text-right">{fcfa(t.c)}</td>
              <td className="px-4 py-2 text-right">{fcfa(t.sd)}</td>
              <td className="px-4 py-2 text-right">{fcfa(t.sc)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Mouvements sur la période choisie ; soldes cumulés depuis l&apos;ouverture jusqu&apos;au {fdate(to)}.</p>
    </Card>
  );
}

function Section({ title, rows }: { title: string; rows: { account: string; label: string; amount: number }[] }) {
  return (
    <div className="mb-4">
      <p className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Néant</p>
      ) : (
        <ul className="divide-y divide-border text-sm">
          {rows.map((r) => (
            <li key={r.account + r.label} className="flex justify-between gap-3 py-1.5">
              <span>
                <span className="font-mono text-xs">{r.account}</span> {r.label}
              </span>
              <span className={`whitespace-nowrap ${r.amount < 0 ? "text-red-600" : ""}`}>{fcfa(r.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SheetView({ sheet, to }: { sheet: Overview["sheet"]; to: string }) {
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`Actif au ${fdate(to)}`}>
          <Section title="Actif immobilisé" rows={sheet.assets.fixed} />
          <Section title="Actif circulant (créances)" rows={sheet.assets.receivables} />
          <Section title="Trésorerie actif" rows={sheet.assets.cash} />
          <p className="flex justify-between border-t-2 border-ink pt-2 font-semibold">
            <span>Total actif</span>
            <span>{fcfa(sheet.totalAssets)}</span>
          </p>
        </Card>
        <Card title={`Passif au ${fdate(to)}`}>
          <Section title="Capitaux propres et résultat" rows={sheet.liabilities.equity} />
          <Section title="Dettes" rows={sheet.liabilities.debts} />
          <Section title="Trésorerie passif (découverts)" rows={sheet.liabilities.cash} />
          <p className="flex justify-between border-t-2 border-ink pt-2 font-semibold">
            <span>Total passif</span>
            <span>{fcfa(sheet.totalLiabilities)}</span>
          </p>
        </Card>
      </div>
      <p className={`mt-4 text-sm ${sheet.balanced ? "text-emerald-700" : "text-red-600"}`}>
        {sheet.balanced ? "Bilan équilibré." : "Bilan déséquilibré : vérifiez les soldes d'ouverture (onglet Clôture et ouverture)."} Sans soldes d&apos;ouverture saisis, le bilan ne reflète que les opérations enregistrées dans l&apos;application.
      </p>
    </>
  );
}

function IncomeView({ o }: { o: Overview }) {
  const prev = new Map([...o.previous.charges, ...o.previous.products].map((r) => [r.account, r.amount]));
  const rows = (list: { account: string; label: string; amount: number }[]) =>
    list.map((r) => (
      <tr key={r.account}>
        <td className="px-4 py-2">
          <span className="font-mono text-xs">{r.account}</span> {r.label}
        </td>
        <td className="px-4 py-2 text-right">{fcfa(r.amount)}</td>
        <td className="px-4 py-2 text-right text-muted-foreground">{amount(prev.get(r.account) ?? 0)}</td>
      </tr>
    ));
  return (
    <Card title="Compte de résultat">
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-mist/70 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Poste</th>
              <th className="px-4 py-2 text-right font-medium">Période</th>
              <th className="px-4 py-2 text-right font-medium">
                Période précédente ({fdate(o.prev.from)} – {fdate(o.prev.to)})
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            <tr className="bg-mist/40 font-semibold">
              <td className="px-4 py-2" colSpan={3}>
                Produits
              </td>
            </tr>
            {rows(o.income.products)}
            <tr className="font-semibold">
              <td className="px-4 py-2">Total produits</td>
              <td className="px-4 py-2 text-right">{fcfa(o.income.totalProducts)}</td>
              <td className="px-4 py-2 text-right text-muted-foreground">{fcfa(o.previous.totalProducts)}</td>
            </tr>
            <tr className="bg-mist/40 font-semibold">
              <td className="px-4 py-2" colSpan={3}>
                Charges
              </td>
            </tr>
            {rows(o.income.charges)}
            <tr className="font-semibold">
              <td className="px-4 py-2">Total charges</td>
              <td className="px-4 py-2 text-right">{fcfa(o.income.totalCharges)}</td>
              <td className="px-4 py-2 text-right text-muted-foreground">{fcfa(o.previous.totalCharges)}</td>
            </tr>
          </tbody>
          <tfoot className="border-t-2 border-ink text-base font-semibold">
            <tr>
              <td className="px-4 py-2">Résultat net</td>
              <td className={`px-4 py-2 text-right ${o.income.result < 0 ? "text-red-600" : "text-emerald-700"}`}>{fcfa(o.income.result)}</td>
              <td className="px-4 py-2 text-right text-muted-foreground">{fcfa(o.previous.result)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {o.income.unjustified > 0 && <p className="mt-3 text-sm text-amber-800">Dont {fcfa(o.income.unjustified)} de charges sans justificatif, à régulariser pour leur déductibilité fiscale.</p>}
    </Card>
  );
}

const SECTION_LABEL = { exploitation: "Activité (exploitation)", investissement: "Investissement et cautions", financement: "Financement (capital, emprunts)" };

function FlowList({ rows, field }: { rows: Overview["flow"]["uses"]; field: "inflow" | "outflow" }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Néant</p>;
  return (
    <ul className="divide-y divide-border text-sm">
      {rows.map((r) => (
        <li key={r.account} className="flex justify-between gap-3 py-1.5">
          <span>
            <span className="font-mono text-xs">{r.account}</span> {r.label}
          </span>
          <span className="whitespace-nowrap">{fcfa(r[field])}</span>
        </li>
      ))}
    </ul>
  );
}

function FlowView({ flow, from, to }: { flow: Overview["flow"]; from: string; to: string }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <StatCard label={`Trésorerie au ${fdate(from)}`} value={fcfa(flow.opening)} />
        <StatCard label="Ressources (entrées)" value={fcfa(flow.inflow)} />
        <StatCard label="Emplois (sorties)" value={fcfa(flow.outflow)} />
        <StatCard label={`Trésorerie au ${fdate(to)}`} value={<span className={flow.closing < 0 ? "text-red-600" : ""}>{fcfa(flow.closing)}</span>} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Ressources : d'où vient l'argent">
          <FlowList rows={flow.resources} field="inflow" />
        </Card>
        <Card title="Emplois : où est parti l'argent">
          <FlowList rows={flow.uses} field="outflow" />
        </Card>
      </div>
      <div className="mt-6">
        <Card title="Flux nets par nature">
          <ul className="grid gap-3 sm:grid-cols-3">
            {flow.bySection.map((s) => (
              <li key={s.section} className="rounded-xl border border-border p-3 text-sm">
                <p className="text-muted-foreground">{SECTION_LABEL[s.section]}</p>
                <p className={`mt-1 text-lg font-semibold ${s.net < 0 ? "text-red-600" : ""}`}>{fcfa(s.net)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

async function ClosingView({ all }: { all: Entry[] }) {
  const db = await getDb();
  const [closures, openings] = await Promise.all([db.select().from(schema.accountingClosures), db.select().from(schema.accountingOpenings).orderBy(schema.accountingOpenings.entryDate)]);
  const closed = new Map(closures.map((c) => [c.period, c]));
  const current = new Date().toISOString().slice(0, 7);
  const months = [...new Set([...all.map((e) => e.date.slice(0, 7)), ...closed.keys()])].filter((m) => m < current).sort().reverse();
  const od = openings.reduce((s, o) => ({ d: s.d + o.debit, c: s.c + o.credit }), { d: 0, c: 0 });
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="Clôtures mensuelles">
        <p className="mb-4 text-sm text-muted-foreground">Clôturer un mois fige ses écritures et interdit toute nouvelle opération datée de ce mois. Une réouverture reste possible et elle est tracée.</p>
        {months.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun mois terminé avec des écritures.</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {months.map((m) => {
              const c = closed.get(m);
              const n = all.filter((e) => e.date.startsWith(m)).length;
              return (
                <li key={m} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{m}</span> <span className="text-muted-foreground">· {n} écritures</span>
                    {c && <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800">Clôturé le {fdate(c.closedAt.toISOString().slice(0, 10))}</span>}
                  </span>
                  {c ? (
                    <ConfirmActionButton action={reopenMonth} fields={{ period: m }} confirm={`Rouvrir ${m} ? Les opérations de ce mois redeviendront modifiables.`} variant="outline" size="sm">
                      Rouvrir
                    </ConfirmActionButton>
                  ) : (
                    <ConfirmActionButton action={closeMonth} fields={{ period: m }} confirm={`Clôturer ${m} ? Les écritures seront figées.`} size="sm">
                      Clôturer
                    </ConfirmActionButton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Card title="Soldes d'ouverture (à-nouveaux)">
        <p className="mb-4 text-sm text-muted-foreground">
          À saisir une seule fois au démarrage : argent en caisse et en banque, capital, dettes et créances existantes. Le total débit doit égaler le total crédit (utilisez 101 Capital ou 12 Report à nouveau pour équilibrer).
        </p>
        {openings.length > 0 && (
          <>
            <ul className="mb-3 divide-y divide-border text-sm">
              {openings.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-mono text-xs">{o.accountCode}</span> {o.label}
                    <span className="block text-xs text-muted-foreground">{fdate(o.entryDate)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="whitespace-nowrap">{o.debit ? `D ${fcfa(o.debit)}` : `C ${fcfa(o.credit)}`}</span>
                    <ConfirmActionButton action={deleteOpening} fields={{ id: o.id }} confirm="Supprimer ce solde d'ouverture ?" variant="ghost" size="sm">
                      Supprimer
                    </ConfirmActionButton>
                  </span>
                </li>
              ))}
            </ul>
            <p className={`mb-4 text-sm font-medium ${od.d === od.c ? "text-emerald-700" : "text-red-600"}`}>
              Débit {fcfa(od.d)} · Crédit {fcfa(od.c)} {od.d === od.c ? "· équilibré" : `· écart ${fcfa(od.d - od.c)}`}
            </p>
          </>
        )}
        <OpeningForm defaultDate={`${new Date().getUTCFullYear()}-01-01`} />
      </Card>
    </div>
  );
}

function PlanView() {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="Règles d'imputation automatiques">
        <ul className="divide-y divide-border text-sm">
          {POSTING_RULES.map((r) => (
            <li key={r.operation} className="py-2">
              <p className="font-medium">{r.operation}</p>
              <p className="text-muted-foreground">
                Débit : {r.debit} · Crédit : {r.credit}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">Une dépense déclarée sans reçu est comptabilisée (l&apos;argent est bien sorti) et signalée « sans justificatif ». Les dépenses en attente ou refusées ne sont pas comptabilisées.</p>
      </Card>
      <Card title="Comptes utilisés (SYSCOHADA révisé)">
        <ul className="divide-y divide-border text-sm">
          {Object.entries(ACCOUNTS).map(([code, label]) => (
            <li key={code} className="flex gap-3 py-1.5">
              <span className="w-12 shrink-0 font-mono text-xs">{code}</span>
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
