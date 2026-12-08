"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { ActionForm, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveOfficialDocument } from "@/server/actions/official-documents";
import { tierBreakdown, VAT_MODES, type OfficialContent, type OfficialRecipient, type OfficialSection, type VatMode } from "@/lib/official-documents";
import { fcfa } from "@/lib/format";

type Props = {
  id: string;
  content: OfficialContent;
  recipient: OfficialRecipient;
  documentDate: string;
  place: string | null;
  notes: string | null;
  readOnly?: boolean;
};

const SECTION_TYPES: { value: OfficialSection["type"]; label: string }[] = [
  { value: "text", label: "Texte" },
  { value: "table", label: "Tableau" },
  { value: "pricing", label: "Grille de prix" },
];

function move<T>(list: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-medium">{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function RowButtons({ onUp, onDown, onDelete, label }: { onUp: () => void; onDown: () => void; onDelete: () => void; label: string }) {
  return (
    <div className="flex shrink-0 gap-1">
      <Button type="button" variant="ghost" size="icon" aria-label={`Monter ${label}`} onClick={onUp}>
        <ArrowUp className="size-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" aria-label={`Descendre ${label}`} onClick={onDown}>
        <ArrowDown className="size-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" aria-label={`Supprimer ${label}`} onClick={onDelete}>
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

export function OfficialDocumentEditor({ id, content: initial, recipient, documentDate, place, notes, readOnly }: Props) {
  const [c, setC] = useState<OfficialContent>(initial);
  const set = <K extends keyof OfficialContent>(k: K, v: OfficialContent[K]) => setC((p) => ({ ...p, [k]: v }));
  const setSection = (i: number, patch: Partial<OfficialSection>) => set("sections", c.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const p = c.pricing;
  const setPricing = (patch: Partial<typeof p>) => set("pricing", { ...p, ...patch });
  const hasPricing = c.sections.some((s) => s.type === "pricing");

  return (
    <ActionForm action={saveOfficialDocument} className="space-y-6">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="content" value={JSON.stringify(c)} />
      <fieldset disabled={readOnly} className="space-y-6 disabled:opacity-80">
        <section className="space-y-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Destinataire</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField name="recipientName" label="Interlocuteur" required defaultValue={recipient.name} />
            <TextField name="recipientCompany" label="Société" defaultValue={recipient.company} />
            <TextField name="recipientAddress" label="Adresse" defaultValue={recipient.address} className="sm:col-span-2" />
            <TextField name="recipientRccm" label="RCCM" defaultValue={recipient.rccm} />
            <TextField name="recipientNinea" label="NINEA" defaultValue={recipient.ninea} />
            <TextField name="recipientPhone" label="Téléphone (WhatsApp)" defaultValue={recipient.phone} />
            <TextField name="recipientEmail" label="E-mail" type="email" defaultValue={recipient.email} />
            <TextField name="place" label="Lieu d'émission" defaultValue={place ?? ""} placeholder="Ex. Thiès" />
            <TextField name="documentDate" label="Date du document" type="date" required defaultValue={documentDate} />
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">En-tête du courrier</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Titre">
              <Input value={c.title} onChange={(e) => set("title", e.target.value)} className="h-11 bg-white" />
            </Field>
            <Field label="Sous-titre">
              <Input value={c.subtitle} onChange={(e) => set("subtitle", e.target.value)} className="h-11 bg-white" />
            </Field>
          </div>
          <Field label="Objet">
            <Textarea value={c.object} onChange={(e) => set("object", e.target.value)} rows={2} className="bg-white" />
          </Field>
          <Field label="Formule d'appel">
            <Input value={c.salutation} onChange={(e) => set("salutation", e.target.value)} className="h-11 bg-white" placeholder="Monsieur," />
          </Field>
          <Field label="Introduction" hint="Un paragraphe par ligne.">
            <Textarea value={c.intro} onChange={(e) => set("intro", e.target.value)} rows={5} className="bg-white" />
          </Field>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Clauses et sections</h3>
            <p className="text-xs text-muted-foreground">Une ligne commençant par « • » ou « - » devient une puce dans le PDF.</p>
          </div>
          {c.sections.map((s, i) => (
            <div key={i} className="space-y-3 rounded-xl border border-border bg-white p-3 sm:p-4">
              <div className="flex items-start gap-2">
                <span className="mt-2.5 text-sm font-semibold text-gold">{s.title ? c.sections.slice(0, i + 1).filter((x) => x.title).length : "·"}</span>
                <div className="grid flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
                  <Input value={s.title} onChange={(e) => setSection(i, { title: e.target.value })} placeholder="Titre de la section (vide : paragraphe sans titre)" aria-label="Titre de la section" className="h-10" />
                  <select
                    value={s.type}
                    onChange={(e) => setSection(i, { type: e.target.value as OfficialSection["type"], rows: e.target.value === "table" ? (s.rows ?? [{ label: "", value: "" }]) : s.rows })}
                    aria-label="Type de section"
                    className="h-10 rounded-lg border border-input bg-white px-2 text-sm"
                  >
                    {SECTION_TYPES.map((t) => (
                      <option key={t.value} value={t.value} disabled={t.value === "pricing" && hasPricing && s.type !== "pricing"}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <RowButtons label="la section" onUp={() => set("sections", move(c.sections, i, -1))} onDown={() => set("sections", move(c.sections, i, 1))} onDelete={() => set("sections", c.sections.filter((_, j) => j !== i))} />
              </div>
              {s.type === "pricing" && <PricingEditor pricing={p} onChange={setPricing} />}
              <Textarea value={s.body} onChange={(e) => setSection(i, { body: e.target.value })} rows={Math.min(14, Math.max(3, s.body.split("\n").length + 1))} aria-label="Texte de la section" placeholder={s.type === "pricing" ? "Texte affiché sous la grille (charges prises en charge, justification…)" : "Texte de la section"} />
              {s.type === "table" && (
                <div className="space-y-2">
                  {(s.rows ?? []).map((r, k) => (
                    <div key={k} className="flex items-start gap-2">
                      <div className="grid flex-1 gap-2 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                        <Input value={r.label} onChange={(e) => setSection(i, { rows: (s.rows ?? []).map((x, m) => (m === k ? { ...x, label: e.target.value } : x)) })} placeholder="Libellé" aria-label="Libellé" className="h-10" />
                        <Input value={r.value} onChange={(e) => setSection(i, { rows: (s.rows ?? []).map((x, m) => (m === k ? { ...x, value: e.target.value } : x)) })} placeholder="Valeur" aria-label="Valeur" className="h-10" />
                      </div>
                      <RowButtons label="la ligne" onUp={() => setSection(i, { rows: move(s.rows ?? [], k, -1) })} onDown={() => setSection(i, { rows: move(s.rows ?? [], k, 1) })} onDelete={() => setSection(i, { rows: (s.rows ?? []).filter((_, m) => m !== k) })} />
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" onClick={() => setSection(i, { rows: [...(s.rows ?? []), { label: "", value: "" }] })}>
                    <Plus className="size-4" /> Ajouter une ligne
                  </Button>
                </div>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => set("sections", [...c.sections, { type: "text", title: "", body: "" }])}>
              <Plus className="size-4" /> Section de texte
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => set("sections", [...c.sections, { type: "table", title: "", body: "", rows: [{ label: "", value: "" }] }])}>
              <Plus className="size-4" /> Tableau
            </Button>
            {!hasPricing && (
              <Button type="button" variant="outline" size="sm" onClick={() => set("sections", [...c.sections, { type: "pricing", title: "Proposition financière", body: "" }])}>
                <Plus className="size-4" /> Grille de prix
              </Button>
            )}
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Formule de politesse et signatures</h3>
          <Field label="Formule de politesse">
            <Textarea value={c.closing} onChange={(e) => set("closing", e.target.value)} rows={2} className="bg-white" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Qualité du signataire (émetteur)">
              <Input value={c.signature.issuerMention} onChange={(e) => set("signature", { ...c.signature, issuerMention: e.target.value })} className="h-11 bg-white" />
            </Field>
            <Field label="Cadre du destinataire" hint="Vide : pas de cadre de signature.">
              <Input value={c.signature.recipientLabel} onChange={(e) => set("signature", { ...c.signature, recipientLabel: e.target.value })} className="h-11 bg-white" placeholder="Pour TRANSPORT NDONGO FALL" />
            </Field>
            <Field label="Mention du destinataire">
              <Input value={c.signature.recipientMention} onChange={(e) => set("signature", { ...c.signature, recipientMention: e.target.value })} className="h-11 bg-white" placeholder="Pour accord de principe" />
            </Field>
          </div>
          <Field label="Mention de bas de document">
            <Input value={c.disclaimer} onChange={(e) => set("disclaimer", e.target.value)} className="h-11 bg-white" />
          </Field>
          <TextAreaField name="notes" label="Note interne (non imprimée)" rows={2} defaultValue={notes ?? ""} />
        </section>
      </fieldset>
      {!readOnly && (
        <div className="sticky bottom-20 z-10 flex justify-end lg:bottom-4">
          <SubmitButton className="shadow-lg">Enregistrer le document</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

function PricingEditor({ pricing: p, onChange }: { pricing: OfficialContent["pricing"]; onChange: (patch: Partial<OfficialContent["pricing"]>) => void }) {
  const taxed = p.vatMode !== "sans_tva" && p.vatRate > 0;
  const setTier = (k: number, patch: Partial<(typeof p.tiers)[number]>) => onChange({ tiers: p.tiers.map((t, m) => (m === k ? { ...t, ...patch } : t)) });
  return (
    <div className="space-y-3 rounded-lg bg-mist p-3">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem_6rem]">
        <Field label="Intitulé de la grille">
          <Input value={p.heading} onChange={(e) => onChange({ heading: e.target.value })} className="h-10 bg-white" />
        </Field>
        <Field label="TVA">
          <select value={p.vatMode} onChange={(e) => onChange({ vatMode: e.target.value as VatMode })} className="h-10 w-full rounded-lg border border-input bg-white px-2 text-sm" aria-label="Mode de TVA">
            {(Object.keys(VAT_MODES) as VatMode[]).map((m) => (
              <option key={m} value={m}>
                {VAT_MODES[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Taux (%)">
          <Input type="number" min={0} max={100} value={p.vatRate} disabled={p.vatMode === "sans_tva"} onChange={(e) => onChange({ vatRate: Number(e.target.value) || 0 })} className="h-10 bg-white" />
        </Field>
      </div>
      <div className="space-y-2">
        {p.tiers.map((t, k) => {
          const b = tierBreakdown(t.amount, p.vatMode, p.vatRate);
          return (
            <div key={k} className="space-y-2 rounded-lg border border-border bg-white p-2">
              <div className="flex items-start gap-2">
                <div className="grid flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_9rem]">
                  <Input value={t.label} onChange={(e) => setTier(k, { label: e.target.value })} placeholder="Période (ex. Mois 2 et 3)" aria-label="Période" className="h-10" />
                  <Input value={t.unit} onChange={(e) => setTier(k, { unit: e.target.value })} placeholder="par véhicule et par mois" aria-label="Modalité" className="h-10" />
                  <Input type="number" min={0} step={1000} value={t.amount || ""} onChange={(e) => setTier(k, { amount: Math.max(0, Math.round(Number(e.target.value) || 0)) })} placeholder="Montant (FCFA)" aria-label="Montant" className="h-10" />
                </div>
                <RowButtons label="le palier" onUp={() => onChange({ tiers: move(p.tiers, k, -1) })} onDown={() => onChange({ tiers: move(p.tiers, k, 1) })} onDelete={() => onChange({ tiers: p.tiers.filter((_, m) => m !== k) })} />
              </div>
              <Input value={t.note ?? ""} onChange={(e) => setTier(k, { note: e.target.value })} placeholder="Précision (facultatif)" aria-label="Précision du palier" className="h-9 text-sm" />
              {taxed && t.amount > 0 && (
                <p className="text-xs text-muted-foreground">
                  HT {fcfa(b.ht)} · TVA {fcfa(b.vat)} · TTC {fcfa(b.ttc)}
                </p>
              )}
            </div>
          );
        })}
        <Button type="button" variant="outline" size="sm" onClick={() => onChange({ tiers: [...p.tiers, { label: "", unit: "par véhicule et par mois", amount: 0 }] })}>
          <Plus className="size-4" /> Ajouter un palier
        </Button>
        <p className="text-xs text-muted-foreground">Montant laissé vide : « À convenir » dans le PDF (ou « — » pour une période sans forfait).</p>
      </div>
      <Field label="Précision sous la grille">
        <Textarea value={p.note} onChange={(e) => onChange({ note: e.target.value })} rows={2} className="bg-white" />
      </Field>
    </div>
  );
}
