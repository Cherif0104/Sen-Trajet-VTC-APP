import Link from "next/link";
import { desc } from "drizzle-orm";
import { Card, PageHeader, StatusBadge } from "@/components/app/ui";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { ShareLinkActions } from "@/components/app/share-link-actions";
import { FileInput } from "@/components/file-input";
import { ActionForm, CheckboxField, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { getSettings } from "@/server/settings";
import { companyShareUrl } from "@/server/company-file";
import { createCompanyShareLink, deleteCompanyFile, revokeCompanyShareLink, saveCompanyFileSettings, toggleCompanyFile, uploadCompanyFile } from "@/server/actions/company-file";
import {
  BANK_FIELDS,
  COMPANY_FILE_CATEGORIES,
  SHARE_DURATIONS,
  SHARE_LINK_STATES,
  companyContactRows,
  companyFileCategoryLabel,
  companyIdentityRows,
  hasBank,
  missingCompanyInfo,
  shareLinkState,
} from "@/lib/company-file";
import { fdate, fdatetime } from "@/lib/format";

export const metadata = { title: "Dossier entreprise" };

export default async function CompanyFilePage() {
  await requirePermission("settings.manage");
  const db = await getDb();
  const [s, files, links] = await Promise.all([
    getSettings(),
    db.select().from(schema.companyFiles).orderBy(schema.companyFiles.category, desc(schema.companyFiles.createdAt)),
    db.select().from(schema.companyShareLinks).orderBy(desc(schema.companyShareLinks.createdAt)).limit(100),
  ]);
  const missing = missingCompanyInfo(s, files);
  const cf = s.companyFile;
  const identity = [...companyIdentityRows(s), ...companyContactRows(s)];

  return (
    <>
      <PageHeader
        title="Dossier entreprise"
        description="Informations officielles, fiche de présentation et justificatifs à partager aux partenaires, clients et institutions par un lien sécurisé, à durée limitée et révocable."
        actions={
          <ButtonLink href="/api/company/fiche" variant="outline">
            Aperçu de la fiche PDF
          </ButtonLink>
        }
      />

      {missing.length > 0 && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">À compléter pour un dossier complet</p>
          <ul className="mt-1 list-disc pl-5">
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs">Une information absente n&apos;apparaît simplement pas sur le dossier : rien n&apos;est inventé.</p>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Liens de partage">
          <ActionForm action={createCompanyShareLink} className="mb-5 grid gap-3 sm:grid-cols-2" resetOnSuccess>
            <TextField name="recipient" label="Destinataire" required placeholder="Ex. TNDF, direction des achats" className="sm:col-span-2" />
            <SelectField name="days" label="Validité" options={SHARE_DURATIONS} defaultValue="30" />
            <div className="flex items-end">
              <CheckboxField name="includeBank" label="Inclure les coordonnées bancaires" hint={hasBank(cf.bank) ? undefined : "Aucune coordonnée bancaire saisie pour l'instant."} />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton>Créer le lien</SubmitButton>
            </div>
          </ActionForm>
          {links.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Aucun lien créé pour l&apos;instant.</p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {links.map((l) => {
                const state = shareLinkState(l);
                const url = companyShareUrl(l.token);
                return (
                  <li key={l.id} className="space-y-2 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{l.recipient}</span>
                      <StatusBadge list={SHARE_LINK_STATES} value={state} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Créé le {fdate(l.createdAt)} · {state === "revoque" ? `révoqué le ${fdate(l.revokedAt)}` : `${state === "actif" ? "valable jusqu'au" : "expiré le"} ${fdate(l.expiresAt)}`}
                      {l.includeBank ? " · avec coordonnées bancaires" : ""} · {l.viewCount} consultation{l.viewCount > 1 ? "s" : ""}
                      {l.lastViewedAt ? `, dernière le ${fdatetime(l.lastViewedAt)}` : ""}
                    </p>
                    {state === "actif" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <ShareLinkActions url={url} message={`Bonjour, voici le dossier entreprise de SENTRAJET PREMIUM (${s.company.legalName}) : informations légales, fiche de présentation et justificatifs.`} />
                        <Link href={url} target="_blank" className="text-xs text-gold hover:underline">
                          Ouvrir
                        </Link>
                        <ConfirmActionButton action={revokeCompanyShareLink} fields={{ id: l.id }} confirm={`Révoquer le lien de ${l.recipient} ? Il ne donnera plus accès au dossier.`} size="sm" variant="ghost" className="text-destructive">
                          Révoquer
                        </ConfirmActionButton>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Informations légales">
          <dl className="divide-y divide-border rounded-xl border border-border text-sm">
            {identity.map((r) => (
              <div key={r.label} className="grid gap-1 px-3 py-2 sm:grid-cols-[170px_1fr]">
                <dt className="text-muted-foreground">{r.label}</dt>
                <dd className="font-medium">{r.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Raison sociale, RCCM, NINEA, siège et contacts se modifient dans{" "}
            <Link href="/admin/contenu" className="text-gold hover:underline">
              Contenu, rubrique Entreprise
            </Link>{" "}
            : ils sont repris partout (site, factures, documents officiels, dossier).
          </p>
        </Card>
      </div>

      <Card title="Fiche de présentation et coordonnées bancaires" className="mt-6">
        <ActionForm action={saveCompanyFileSettings} className="space-y-4">
          <TextAreaField name="presentation" label="Présentation de l'entreprise" rows={4} defaultValue={cf.presentation} hint="Vide : le texte de présentation du site est utilisé." />
          <TextAreaField name="activities" label="Activités et services" rows={5} defaultValue={cf.activities} placeholder="Une activité par ligne, précédée d'un tiret." />
          <TextField name="foundedOn" label="Date de création" defaultValue={cf.foundedOn} placeholder="Ex. mars 2025" className="max-w-xs" />
          <div>
            <p className="mb-2 text-sm font-semibold">Coordonnées bancaires</p>
            <p className="mb-3 text-xs text-muted-foreground">Affichées seulement sur les liens créés avec « Inclure les coordonnées bancaires ». Recopiez-les exactement depuis le RIB de la banque.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {BANK_FIELDS.map((f) => (
                <TextField key={f.key} name={f.key} label={f.label} defaultValue={cf.bank[f.key]} />
              ))}
            </div>
          </div>
          <SubmitButton>Enregistrer</SubmitButton>
        </ActionForm>
      </Card>

      <Card title="Justificatifs partagés" className="mt-6">
        <ActionForm action={uploadCompanyFile} className="mb-5 grid gap-3 sm:grid-cols-2" resetOnSuccess>
          <SelectField name="category" label="Type de document" options={COMPANY_FILE_CATEGORIES} defaultValue="rccm" />
          <TextField name="label" label="Intitulé (facultatif)" placeholder="Ex. Registre de commerce 2025" />
          <div className="sm:col-span-2">
            <FileInput name="file" label="Fichier" required hint="PDF, JPG, PNG ou WebP, 3,5 Mo maximum" />
          </div>
          <CheckboxField name="isShared" label="Visible sur les liens de partage" defaultChecked />
          <div className="sm:col-span-2">
            <SubmitButton pendingLabel="Envoi…">Ajouter au dossier</SubmitButton>
          </div>
        </ActionForm>
        {files.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Aucun justificatif pour l&apos;instant. Ajoutez le registre de commerce et l&apos;attestation NINEA.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span>
                  <a href={`/api/files/${f.fileId}`} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-gold">
                    {f.label}
                  </a>
                  <span className="block text-xs text-muted-foreground">
                    {companyFileCategoryLabel(f.category)} · {f.isShared ? "visible sur les liens" : "interne"}
                    {f.category === "rib" ? " · seulement sur les liens avec coordonnées bancaires" : ""}
                  </span>
                </span>
                <span className="flex gap-2">
                  <ConfirmActionButton action={toggleCompanyFile} fields={{ id: f.id }} size="sm" variant="outline">
                    {f.isShared ? "Masquer" : "Partager"}
                  </ConfirmActionButton>
                  <ConfirmActionButton action={deleteCompanyFile} fields={{ id: f.id }} confirm={`Supprimer « ${f.label} » ?`} size="sm" variant="ghost" className="text-destructive">
                    Supprimer
                  </ConfirmActionButton>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
