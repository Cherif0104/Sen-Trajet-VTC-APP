import type { Metadata } from "next";
import Image from "next/image";
import { Download, FileText, Landmark, ShieldCheck } from "lucide-react";
import { getSettings } from "@/server/settings";
import { activeShareLink, recordShareView, sharedCompanyFiles } from "@/server/company-file";
import { bankRows, companyContactRows, companyFileCategoryLabel, companyIdentityRows, hasBank } from "@/lib/company-file";
import { fdate } from "@/lib/format";

export const metadata: Metadata = { title: "Dossier entreprise", robots: { index: false, follow: false } };

const sizeLabel = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

export default async function CompanyDossierPage({ params }: PageProps<"/dossier/[token]">) {
  const { token } = await params;
  const [{ link, reason }, s] = await Promise.all([activeShareLink(token), getSettings()]);

  if (!link) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-mist p-6">
        <div className="max-w-md rounded-2xl border border-border bg-white p-8 text-center shadow-sm">
          <Image src="/brand/logo-document.png" alt="SENTRAJET PREMIUM" width={180} height={72} className="mx-auto mb-6 h-14 w-auto" />
          <h1 className="text-lg font-semibold">{reason === "introuvable" ? "Lien invalide" : "Ce lien n'est plus valable"}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {reason === "introuvable" ? "Vérifiez l'adresse reçue." : "Il a expiré ou a été désactivé."} Pour obtenir le dossier entreprise, contactez-nous
            {s.company.phone ? ` au ${s.company.phone}` : ""}
            {s.company.email ? ` ou à ${s.company.email}` : ""}.
          </p>
        </div>
      </main>
    );
  }

  await recordShareView(link.id);
  const files = (await sharedCompanyFiles()).filter((f) => f.category !== "rib" || link.includeBank);
  const cf = s.companyFile;
  const showBank = link.includeBank && hasBank(cf.bank);
  const presentation = cf.presentation.trim() || s.about.intro;

  return (
    <main className="min-h-screen bg-mist">
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-5 py-6">
          <Image src="/brand/logo-sentrajet-fond-sombre.png" alt="SENTRAJET PREMIUM" width={200} height={64} className="h-12 w-auto" priority />
          <div className="text-right text-sm">
            <p className="font-semibold text-gold">Dossier entreprise</p>
            <p className="text-white/70">Préparé pour {link.recipient}</p>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-6 px-5 py-8">
        <section className="rounded-2xl border border-border bg-white p-6">
          <h1 className="text-xl font-semibold">{s.company.legalName}</h1>
          <p className="text-sm text-gold">SENTRAJET PREMIUM, Executive Chauffeur &amp; Mobility Services</p>
          {presentation && <p className="mt-4 leading-relaxed whitespace-pre-line text-graphite/90">{presentation}</p>}
        </section>

        <section className="rounded-2xl border border-border bg-white p-6">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <Download className="size-4 text-gold" /> Documents à télécharger
          </h2>
          <ul className="divide-y divide-border rounded-xl border border-border">
            <DocRow href={`/dossier/${token}/fiche`} label="Fiche de présentation de l'entreprise" meta="PDF officiel avec cachet" />
            {files.map((f) => (
              <DocRow key={f.id} href={`/dossier/${token}/fichier/${f.id}`} label={f.label} meta={`${companyFileCategoryLabel(f.category)} · ${f.mime === "application/pdf" ? "PDF" : "Image"} · ${sizeLabel(f.size)}`} />
            ))}
          </ul>
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <InfoCard title="Informations légales" icon={<ShieldCheck className="size-4 text-gold" />} rows={companyIdentityRows(s)} />
          <InfoCard title="Coordonnées" icon={<FileText className="size-4 text-gold" />} rows={companyContactRows(s)} />
        </div>

        {cf.activities.trim() && (
          <section className="rounded-2xl border border-border bg-white p-6">
            <h2 className="mb-3 font-semibold">Activités et services</h2>
            <p className="leading-relaxed whitespace-pre-line text-graphite/90">{cf.activities}</p>
          </section>
        )}

        {showBank && <InfoCard title="Coordonnées bancaires" icon={<Landmark className="size-4 text-gold" />} rows={bankRows(cf.bank)} />}

        <p className="text-center text-xs text-muted-foreground">
          Lien personnel réservé à {link.recipient}, valable jusqu&apos;au {fdate(link.expiresAt)}. Merci de ne pas le diffuser.
        </p>
      </div>
    </main>
  );
}

function DocRow({ href, label, meta }: { href: string; label: string; meta: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
      <a href={href} target="_blank" rel="noopener noreferrer" className="min-w-0">
        <span className="block font-medium hover:text-gold">{label}</span>
        <span className="text-xs text-muted-foreground">{meta}</span>
      </a>
      <a href={`${href}?download`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium hover:border-gold">
        <Download className="size-3.5" /> Télécharger
      </a>
    </li>
  );
}

function InfoCard({ title, icon, rows }: { title: string; icon: React.ReactNode; rows: { label: string; value: string }[] }) {
  if (!rows.length) return null;
  return (
    <section className="rounded-2xl border border-border bg-white p-6">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        {icon} {title}
      </h2>
      <dl className="space-y-2 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="grid gap-0.5 sm:grid-cols-[150px_1fr]">
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className="font-medium break-words">{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
