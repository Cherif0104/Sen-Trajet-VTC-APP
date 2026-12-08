import { desc } from "drizzle-orm";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { ConfirmActionButton } from "@/components/app/confirm-action";
import { Badge, Card, PageHeader } from "@/components/app/ui";
import { ActionForm, SubmitButton, TextAreaField, TextField } from "@/components/forms";
import { requirePermission } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { retryEmail, saveContentSection } from "@/server/actions/admin-content";
import { getSettings } from "@/server/settings";
import { getAccessSettings, missingAccessCounts } from "@/server/access";
import { createMissingAccesses, saveAccessSettings } from "@/server/actions/access";
import { fdatetime } from "@/lib/format";
import { ROLE_PERMISSIONS, PERMISSION_LABELS } from "@/lib/permissions";
import { roleLabel } from "@/lib/domain";
import { PAYOUT_OPERATIONS } from "@/lib/site-content";

export const metadata = { title: "Paramètres" };

const EMAIL_TONES = { envoye: "success", simule: "info", echec: "danger", en_attente: "warning" } as const;
const EMAIL_LABELS = { envoye: "Envoyé", simule: "Simulé (Resend non configuré)", echec: "Échec", en_attente: "En attente" } as const;

export default async function SettingsPage() {
  await requirePermission("settings.manage");
  const db = await getDb();
  const [s, access, missing, emails] = await Promise.all([getSettings(), getAccessSettings(), missingAccessCounts(), db.select().from(schema.emailOutbox).orderBy(desc(schema.emailOutbox.createdAt)).limit(30)]);
  const checks: [string, boolean, string][] = [
    ["Base de données Postgres (production)", Boolean(process.env.DATABASE_URL), "Sans DATABASE_URL, une base locale PGlite est utilisée."],
    ["Envoi d'e-mails (Resend)", Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM), "Renseignez RESEND_API_KEY et EMAIL_FROM. En attendant, les e-mails sont journalisés ici sans être envoyés."],
    ["Adresse de notification interne", Boolean(process.env.ADMIN_NOTIFICATION_EMAIL), "ADMIN_NOTIFICATION_EMAIL ; à défaut, les administrateurs sont notifiés."],
    ["URL publique du site", Boolean(process.env.NEXT_PUBLIC_SITE_URL), "NEXT_PUBLIC_SITE_URL, utilisée pour les liens des e-mails et le SEO."],
    ["Logo officiel", Boolean(s.branding.logoUrl), "À téléverser dans Contenus du site."],
    ["Coordonnées légales (NINEA, RCCM, adresse)", Boolean(s.company.ninea && s.company.rccm && s.company.address), "À compléter dans Contenus du site."],
    ["Textes légaux", Boolean(s.legal.mentions && s.legal.confidentialite && s.legal.cgv), "Mentions, confidentialité et CGV validées juridiquement."],
  ];

  return (
    <>
      <PageHeader title="Paramètres" />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Configuration">
          <ul className="space-y-3">
            {checks.map(([label, ok, hint]) => (
              <li key={label} className="flex gap-3">
                {ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" /> : <CircleAlert className="mt-0.5 size-5 shrink-0 text-amber-600" />}
                <span className="text-sm">
                  <span className="font-medium">{label}</span>
                  {!ok && <span className="block text-xs text-muted-foreground">{hint}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Facturation">
          <ActionForm action={saveContentSection} className="space-y-4">
            <input type="hidden" name="section" value="finance" />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField name="taxRate" type="number" label="Taux de TVA par défaut (%)" defaultValue={s.finance.taxRate} hint="Taux appliqué aux nouveaux devis et factures." />
              <TextField name="quoteValidityDays" type="number" label="Validité des devis (jours)" defaultValue={s.finance.quoteValidityDays} />
            </div>
            <TextAreaField name="paymentTerms" label="Conditions de paiement par défaut" rows={3} defaultValue={s.finance.paymentTerms} hint="Pré-remplies sur les devis et factures. À valider par la direction." />
            <TextField name="waveLink" type="url" label="Lien de paiement Wave (marchand)" defaultValue={s.finance.waveLink} hint="Joint aux demandes d'acompte et de paiement envoyées par WhatsApp. Laisser vide pour ne pas le proposer." />
            <div className="flex justify-end">
              <SubmitButton>Enregistrer</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </div>

      <Card title="Paiements aux partenaires : TVA et retenue" className="mt-6">
        <p className="mb-4 text-sm text-muted-foreground">
          Taux appliqués par défaut aux paiements versés aux propriétaires partenaires et aux loueurs, selon la nature du paiement. À 0 %, aucune TVA n&apos;est ajoutée et rien n&apos;est retenu. Un taux propre à un partenaire se règle sur sa fiche et l&apos;emporte. Les cautions ne sont jamais taxées.
        </p>
        <ActionForm action={saveContentSection} className="space-y-4">
          <input type="hidden" name="section" value="payouts" />
          <div className="divide-y divide-border rounded-xl border border-border">
            {PAYOUT_OPERATIONS.map((o) => (
              <div key={o.value} className="grid gap-3 p-3 sm:grid-cols-[1fr_9rem_9rem] sm:items-end">
                <p className="text-sm font-medium sm:pb-3">{o.label}</p>
                <TextField name={`${o.value}_vat`} type="number" min={0} max={100} label="TVA (%)" defaultValue={s.payouts[o.value].vatRate} />
                <TextField name={`${o.value}_wh`} type="number" min={0} max={100} label="Retenue (%)" defaultValue={s.payouts[o.value].withholdingPct} />
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Retenue : part déduite du paiement et reversée à l&apos;administration fiscale lorsque la loi l&apos;impose. Faites valider les taux par votre comptable.</p>
          <div className="flex justify-end">
            <SubmitButton>Enregistrer les taux</SubmitButton>
          </div>
        </ActionForm>
      </Card>

      <Card title="Accès aux espaces client, propriétaire et chauffeur" className="mt-6">
        <ActionForm action={saveAccessSettings} className="grid gap-4 md:grid-cols-2">
          <TextField name="domain" label="Domaine des identifiants" defaultValue={access.domain} hint="Identifiants proposés sous la forme prenom.nom@domaine. Ils servent à se connecter ; aucune boîte mail n'est créée." />
          <TextField
            name="defaultPassword"
            label="Mot de passe initial"
            type="password"
            autoComplete="new-password"
            placeholder={access.defaultPassword ? "Défini : laisser vide pour le conserver" : "Non défini"}
            hint="Dès qu'il est défini, chaque nouvelle fiche client, propriétaire ou chauffeur reçoit son accès automatiquement, et un client sans accès le reçoit au premier devis ou à la première facture envoyés. À remplacer à la première connexion. Conservé en base, hors du code."
          />
          <div className="flex justify-end md:col-span-2">
            <SubmitButton>Enregistrer</SubmitButton>
          </div>
        </ActionForm>
        {access.defaultPassword && missing.client + missing.proprietaire + missing.chauffeur > 0 && (
          <ActionForm action={createMissingAccesses} className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Fiches sans accès : {missing.client} client{missing.client > 1 ? "s" : ""}, {missing.proprietaire} propriétaire{missing.proprietaire > 1 ? "s" : ""}, {missing.chauffeur} chauffeur{missing.chauffeur > 1 ? "s" : ""}.
            </p>
            <SubmitButton variant="outline" pendingLabel="Création…">
              Créer les accès manquants
            </SubmitButton>
          </ActionForm>
        )}
      </Card>

      <Card title="Rôles et permissions" className="mt-6">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Module</th>
                {(["super_admin", "admin", "commercial", "flotte", "financier"] as const).map((r) => (
                  <th key={r} className="px-2 py-2 text-center font-medium">
                    {roleLabel(r)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {Object.entries(PERMISSION_LABELS).map(([perm, label]) => (
                <tr key={perm}>
                  <td className="py-2 pr-3">{label}</td>
                  {(["super_admin", "admin", "commercial", "flotte", "financier"] as const).map((r) => (
                    <td key={r} className="px-2 py-2 text-center">
                      {(ROLE_PERMISSIONS[r] as readonly string[]).includes(perm) ? <CheckCircle2 className="mx-auto size-4 text-emerald-600" /> : <span className="text-neutral-300">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Clients, propriétaires et chauffeurs n’ont accès qu’à leur propre espace et à leurs propres données.</p>
      </Card>

      <Card title="Derniers e-mails" className="mt-6">
        {emails.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun e-mail émis.</p>
        ) : (
          <ul className="-my-2 divide-y divide-border text-sm">
            {emails.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{e.subject}</span>
                  <span className="text-xs text-muted-foreground">
                    {e.to} · {fdatetime(e.createdAt)}
                    {e.error ? ` · ${e.error.slice(0, 120)}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={EMAIL_TONES[e.status as keyof typeof EMAIL_TONES] ?? "muted"}>{EMAIL_LABELS[e.status as keyof typeof EMAIL_LABELS] ?? e.status}</Badge>
                  {e.status !== "envoye" && (
                    <ConfirmActionButton action={retryEmail} fields={{ id: e.id }} size="xs" variant="outline">
                      Renvoyer
                    </ConfirmActionButton>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
