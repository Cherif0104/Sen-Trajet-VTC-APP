import { Card, PageHeader } from "@/components/app/ui";
import { ContactImport } from "@/components/app/contact-import";
import { requirePermission } from "@/server/auth";

export const metadata = { title: "Importer des contacts" };

export default async function ImportContactsPage() {
  await requirePermission("customers.manage");
  return (
    <>
      <PageHeader
        back={{ href: "/admin/clients", label: "Clients" }}
        title="Importer des contacts"
        description="Versez le répertoire du téléphone ou du compte Google dans le carnet partagé : une personne = une seule fiche."
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card>
          <ContactImport />
        </Card>
        <div className="space-y-6">
          <Card title="Exporter depuis Google Contacts">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm">
              <li>
                Ouvrez{" "}
                <a href="https://contacts.google.com" target="_blank" rel="noreferrer" className="text-gold hover:underline">
                  contacts.google.com
                </a>{" "}
                avec le compte de l&apos;entreprise.
              </li>
              <li>Sélectionnez les contacts (ou aucun pour tout exporter), puis « Exporter ».</li>
              <li>Choisissez « vCard » ou « CSV Google », puis déposez le fichier ici.</li>
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">Les contacts synchronisés entre le téléphone et Google sont tous dans cet export.</p>
          </Card>
          <Card title="Depuis le téléphone">
            <ul className="space-y-1.5 text-sm">
              <li>
                <strong>Android</strong> : application Contacts › Paramètres › Exporter (fichier .vcf).
              </li>
              <li>
                <strong>iPhone</strong> : sur icloud.com/contacts, tout sélectionner puis « Exporter une vCard ».
              </li>
            </ul>
          </Card>
          <Card title="Ce que fait l'import">
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Reconnaît une personne déjà connue par son e-mail ou son téléphone, quel que soit le format (+221, 00221, espaces…).</li>
              <li>Ne remplace jamais une information existante : il complète seulement les champs vides.</li>
              <li>Range les nouveaux contacts en prospects ; ils deviennent clients dès qu&apos;un devis est accepté.</li>
              <li>Ne crée aucun compte et n&apos;envoie aucun message aux contacts.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
