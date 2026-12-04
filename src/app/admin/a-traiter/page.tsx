import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { ButtonLink } from "@/components/ui/button-link";
import { requirePermission } from "@/server/auth";
import { STEP_GROUPS, nextSteps, type Step } from "@/server/queries/workflow";

export const metadata = { title: "À traiter" };

const HINTS: Record<(typeof STEP_GROUPS)[number], string> = {
  Validations: "Ce que l'on attend de vous pour avancer.",
  Demandes: "Nouvelles demandes : préparer un devis dans la journée.",
  Devis: "Brouillons à envoyer, devis sans réponse ou proches de l'expiration.",
  Acomptes: "Acomptes prévus au devis et pas encore reçus.",
  Facturation: "Devis acceptés, missions terminées et brouillons à transformer en facture.",
  Encaissements: "Factures à envoyer ou échues : relance avec le lien de paiement Wave.",
  Catalogue: "Véhicules à valider avant mise en ligne, avis clients à modérer ou signalés.",
};

export default async function TodoPage() {
  const user = await requirePermission("dashboard.view");
  const steps = await nextSteps(user);
  const groups = STEP_GROUPS.map((g) => ({ g, items: steps.filter((s) => s.group === g) })).filter((x) => x.items.length);

  return (
    <>
      <PageHeader
        title="À traiter"
        description="Les prochaines étapes de chaque dossier, de la demande à l'encaissement. Chaque ligne ouvre l'écran où l'étape se fait."
      />
      {groups.length === 0 ? (
        <EmptyState title="Tout est à jour" text="Aucune demande, aucun devis ni aucune facture n'attend d'action de votre part." />
      ) : (
        <>
          <nav aria-label="Rubriques" className="mb-5 flex flex-wrap gap-2">
            {groups.map(({ g, items }) => (
              <a key={g} href={`#${g}`} className="inline-flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1.5 text-sm hover:border-gold">
                {g}
                <span className="rounded-full bg-ink px-1.5 text-xs font-semibold text-gold-light">{items.length}</span>
              </a>
            ))}
          </nav>
          <div className="space-y-5">
            {groups.map(({ g, items }) => (
              <div key={g} id={g} className="scroll-mt-20">
                <Card title={`${g} (${items.length})`}>
                  <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground md:px-5">{HINTS[g]}</p>
                  <ul className="divide-y divide-border">
                    {items.map((s) => (
                      <StepRow key={s.key} s={s} />
                    ))}
                  </ul>
                </Card>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function StepRow({ s }: { s: Step }) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center md:px-5">
      <div className="min-w-0 flex-1">
        <Link href={s.href} className="font-medium hover:text-gold">
          {s.title}
        </Link>
        <p className="text-sm text-muted-foreground">
          {s.late && <Badge tone="danger" className="mr-2">En retard</Badge>}
          {s.detail}
        </p>
      </div>
      <ButtonLink href={s.href} size="sm" variant={s.late ? "default" : "outline"} className="self-start sm:self-auto">
        {s.cta}
        <ArrowRight className="size-3.5" />
      </ButtonLink>
    </li>
  );
}
