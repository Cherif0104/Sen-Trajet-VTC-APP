"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CheckCircle2, FileUp, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/app/ui";
import { dedupeContacts, parseContactsFile, type ImportedContact } from "@/lib/contacts";
import { importContacts, previewContacts, type ContactMatch } from "@/server/actions/contacts-import";

const BATCH = 400;
const MAX_CONTACTS = 10_000;

type Row = ImportedContact & { match: ContactMatch; selected: boolean };
type Filter = "tous" | "nouveaux" | "existants";

function decode(buf: ArrayBuffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

const chunks = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

export function ContactImport() {
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [merged, setMerged] = useState(0);
  const [busy, setBusy] = useState<"lecture" | "import" | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("tous");
  const [done, setDone] = useState<{ created: number; completed: number; unchanged: number; skipped: number } | null>(null);

  const stats = useMemo(() => {
    const r = rows ?? [];
    return { total: r.length, fresh: r.filter((x) => !x.match).length, existing: r.filter((x) => x.match).length, selected: r.filter((x) => x.selected).length };
  }, [rows]);
  const visible = (rows ?? []).map((r, i) => ({ r, i })).filter(({ r }) => filter === "tous" || (filter === "nouveaux" ? !r.match : !!r.match));

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setDone(null);
    setRows(null);
    setFileName(file.name);
    if (file.size > 15 * 1024 * 1024) return setError("Fichier trop volumineux (15 Mo maximum).");
    setBusy("lecture");
    setProgress(0);
    try {
      const parsed = parseContactsFile(file.name, decode(await file.arrayBuffer()));
      if (!parsed.length) throw new Error("Aucun contact trouvé dans ce fichier. Exportez vos contacts au format vCard (.vcf) ou CSV Google.");
      if (parsed.length > MAX_CONTACTS) throw new Error(`Le fichier contient ${parsed.length} contacts : importez-le en plusieurs fois (${MAX_CONTACTS} maximum).`);
      const { contacts, merged: m } = dedupeContacts(parsed);
      const matches: ContactMatch[] = [];
      const parts = chunks(contacts, BATCH);
      for (const [n, part] of parts.entries()) {
        const res = await previewContacts(part);
        if (!res.ok) throw new Error(res.message);
        matches.push(...res.matches);
        setProgress(Math.round(((n + 1) / parts.length) * 100));
      }
      setMerged(m);
      setRows(contacts.map((c, i) => ({ ...c, match: matches[i], selected: true })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lecture du fichier impossible.");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function run() {
    if (!rows) return;
    const chosen = rows.filter((r) => r.selected).map(({ match, selected, ...c }) => (void match, void selected, c));
    if (!chosen.length) return toast.error("Sélectionnez au moins un contact.");
    setBusy("import");
    setProgress(0);
    const total = { created: 0, completed: 0, unchanged: 0, skipped: 0 };
    const parts = chunks(chosen, BATCH);
    try {
      for (const [n, part] of parts.entries()) {
        const res = await importContacts(part, fileName);
        if (!res.ok) throw new Error(res.message);
        total.created += res.created;
        total.completed += res.completed;
        total.unchanged += res.unchanged;
        total.skipped += res.skipped;
        setProgress(Math.round(((n + 1) / parts.length) * 100));
      }
      setDone(total);
      setRows(null);
      toast.success(`${total.created} contact(s) ajouté(s) au carnet, ${total.completed} fiche(s) complétée(s).`);
    } catch (e) {
      setDone(total.created + total.completed + total.unchanged ? total : null);
      toast.error(e instanceof Error ? e.message : "Import interrompu.");
    } finally {
      setBusy(null);
    }
  }

  const toggleAll = (value: boolean) => setRows((l) => l && l.map((r, i) => (visible.some((v) => v.i === i) ? { ...r, selected: value } : r)));

  return (
    <div className="space-y-5">
      {!rows && (
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-mist/40 px-6 py-10 text-center hover:border-gold/60">
          {busy === "lecture" ? <Loader2 className="size-7 animate-spin text-gold" /> : <FileUp className="size-7 text-gold" />}
          <span className="font-semibold">{busy === "lecture" ? `Lecture et rapprochement… ${progress} %` : "Choisir le fichier de contacts"}</span>
          <span className="text-sm text-muted-foreground">vCard (.vcf) ou CSV exporté de Google Contacts, de l&apos;iPhone, d&apos;Android ou d&apos;un tableur</span>
          <input ref={input} type="file" accept=".vcf,.vcard,.csv,text/vcard,text/x-vcard,text/csv" className="sr-only" disabled={!!busy} onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
      )}

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {done && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-emerald-800">
            <CheckCircle2 className="size-5" /> Import terminé
          </p>
          <ul className="mt-2 space-y-0.5">
            <li>{done.created} nouveau(x) contact(s) ajouté(s) au carnet en prospects</li>
            <li>{done.completed} fiche(s) existante(s) complétée(s) (champs vides seulement)</li>
            <li>{done.unchanged} déjà à jour</li>
            {done.skipped > 0 && <li>{done.skipped} ignoré(s) : ni téléphone ni e-mail</li>}
          </ul>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link href="/admin/clients?status=prospect" className="font-semibold text-gold hover:underline">
              Voir le carnet de prospects
            </Link>
            <button type="button" onClick={() => setDone(null)} className="text-muted-foreground hover:text-ink">
              Importer un autre fichier
            </button>
          </div>
        </div>
      )}

      {rows && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-4">
            <Stat label="Contacts lus" value={stats.total} />
            <Stat label="Nouveaux" value={stats.fresh} tone="gold" />
            <Stat label="Déjà dans la base" value={stats.existing} />
            <Stat label="Doublons du fichier fusionnés" value={merged} />
          </div>
          <p className="text-sm text-muted-foreground">
            Les nouveaux contacts arrivent en <strong>prospects</strong>, visibles par toute l&apos;équipe. Une personne déjà connue (même téléphone, quel que soit le format, ou même e-mail) n&apos;est pas recréée : sa fiche est seulement complétée sur les champs vides. Aucun compte ni message n&apos;est envoyé.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 rounded-full bg-mist p-1 text-sm">
              {(["tous", "nouveaux", "existants"] as Filter[]).map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 ${filter === f ? "bg-white font-semibold shadow-sm" : "text-muted-foreground"}`}>
                  {f === "tous" ? `Tous (${stats.total})` : f === "nouveaux" ? `Nouveaux (${stats.fresh})` : `Déjà connus (${stats.existing})`}
                </button>
              ))}
            </div>
            <div className="flex gap-3 text-sm">
              <button type="button" className="text-gold hover:underline" onClick={() => toggleAll(true)}>
                Tout cocher
              </button>
              <button type="button" className="text-muted-foreground hover:text-ink" onClick={() => toggleAll(false)}>
                Tout décocher
              </button>
            </div>
          </div>
          <div className="max-h-[60vh] overflow-auto rounded-2xl border border-border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-mist text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-10 p-2" />
                  <th className="p-2">Contact</th>
                  <th className="p-2">Téléphone</th>
                  <th className="hidden p-2 md:table-cell">E-mail</th>
                  <th className="p-2">Dans la base</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visible.slice(0, 1000).map(({ r, i }) => (
                  <tr key={i} className={r.selected ? "" : "opacity-50"}>
                    <td className="p-2">
                      <input type="checkbox" aria-label={`Importer ${r.fullName}`} checked={r.selected} onChange={(e) => setRows((l) => l && l.map((x, j) => (j === i ? { ...x, selected: e.target.checked } : x)))} className="size-4 accent-[#c9a227]" />
                    </td>
                    <td className="p-2">
                      <span className="font-medium">{r.fullName}</span>
                      {r.companyName && r.companyName !== r.fullName && <span className="block text-xs text-muted-foreground">{r.companyName}</span>}
                      <span className="block text-xs text-muted-foreground md:hidden">{r.email}</span>
                    </td>
                    <td className="whitespace-nowrap p-2">
                      {r.phone ?? "—"}
                      {r.otherPhones.length > 0 && <span className="block text-xs text-muted-foreground">+{r.otherPhones.length} autre(s)</span>}
                    </td>
                    <td className="hidden p-2 md:table-cell">{r.email ?? "—"}</td>
                    <td className="p-2">
                      {r.match ? (
                        <Link href={`/admin/clients/${r.match.customerId}`} target="_blank" className="text-xs hover:text-gold">
                          <Badge>{r.match.status === "client" ? "Client" : "Prospect"}</Badge> <span className="ml-1">{r.match.name}</span>
                        </Link>
                      ) : (
                        <Badge tone="gold">Nouveau</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length > 1000 && <p className="p-3 text-center text-xs text-muted-foreground">Aperçu limité aux 1 000 premiers ; l&apos;import porte sur toute la sélection.</p>}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setRows(null)}>
              <RotateCcw className="size-4" /> Changer de fichier
            </Button>
            <Button type="button" disabled={!!busy || !stats.selected} onClick={run}>
              {busy === "import" ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Import… {progress} %
                </>
              ) : (
                `Importer ${stats.selected} contact(s)`
              )}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "gold" }) {
  return (
    <div className={`rounded-xl p-3 ${tone === "gold" ? "bg-gold/10" : "bg-mist"}`}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );
}
