import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { renderOfficialPdf } from "@/server/pdf";
import { loadFileBytes, loadImageBytes } from "@/server/brand-assets";
import { getSettings } from "@/server/settings";
import { fdate } from "@/lib/format";
import { contentDisposition } from "@/lib/file-names";
import { SITE_URL } from "@/lib/site";
import { bankRows, companyContactRows, companyIdentityRows, hasBank, shareLinkState } from "@/lib/company-file";
import type { OfficialContent, OfficialSection } from "@/lib/official-documents";
import type { SiteSettings } from "@/lib/site-content";

export type CompanyShareLink = typeof schema.companyShareLinks.$inferSelect;

export const newShareToken = () => randomBytes(24).toString("base64url");
export const companyShareUrl = (token: string) => `${SITE_URL}/dossier/${token}`;
export const FICHE_FILE_NAME = "Fiche_presentation_SENTRAJET_PREMIUM.pdf";

/** Contenu de la fiche de présentation : uniquement des informations saisies dans les Paramètres et le dossier. */
export function ficheContent(s: SiteSettings, opts: { includeBank: boolean }): OfficialContent {
  const sections: OfficialSection[] = [
    { title: "Identité juridique", body: "", type: "table", rows: companyIdentityRows(s) },
    { title: "Coordonnées", body: "", type: "table", rows: companyContactRows(s) },
  ];
  if (s.companyFile.activities.trim()) sections.push({ title: "Activités", body: s.companyFile.activities, type: "text" });
  if (s.about.mission.trim()) sections.push({ title: "Notre mission", body: s.about.mission, type: "text" });
  if (opts.includeBank && hasBank(s.companyFile.bank)) sections.push({ title: "Coordonnées bancaires", body: "", type: "table", rows: bankRows(s.companyFile.bank) });
  return {
    title: "Fiche de présentation",
    subtitle: `SENTRAJET PREMIUM, marque de ${s.company.legalName}`,
    object: "",
    salutation: "",
    intro: s.companyFile.presentation.trim() || s.about.intro,
    pricing: { heading: "", tiers: [], vatMode: "sans_tva", vatRate: 0, note: "" },
    sections: sections.filter((x) => x.type !== "table" || x.rows?.length),
    closing: "",
    signature: { issuerMention: s.company.representativeTitle, recipientLabel: "", recipientMention: "" },
    disclaimer: "Informations certifiées exactes par l'entreprise à la date d'édition. Les justificatifs officiels sont disponibles sur demande ou sur le lien de partage du dossier.",
  };
}

export async function fichePdfBytes(opts: { includeBank: boolean; recipient?: string | null }) {
  const settings = await getSettings();
  const [logo, stamp] = await Promise.all([
    loadImageBytes(settings.branding.documentLogoUrl),
    settings.documents.applyStamp ? loadFileBytes(settings.branding.stampFileId) : null,
  ]);
  const today = new Date().toISOString().slice(0, 10);
  return renderOfficialPdf({
    kindLabel: "PRÉSENTATION",
    number: `FE-${today.replaceAll("-", "")}`,
    date: fdate(today),
    place: settings.company.city,
    recipient: { name: opts.recipient?.trim() || "Partenaires, clients et institutions" },
    content: ficheContent(settings, { includeBank: opts.includeBank }),
    settings,
    isFinal: true,
    logo,
    stamp,
  });
}

export function pdfResponse(bytes: Uint8Array, name: string, download: boolean) {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(name, download),
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

/** Lien utilisable : existant, ni révoqué ni expiré. */
export async function activeShareLink(token: string): Promise<{ link: CompanyShareLink | null; reason?: "introuvable" | "expire" | "revoque" }> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return { link: null, reason: "introuvable" };
  const db = await getDb();
  const [link] = await db.select().from(schema.companyShareLinks).where(eq(schema.companyShareLinks.token, token));
  if (!link) return { link: null, reason: "introuvable" };
  const state = shareLinkState(link);
  if (state !== "actif") return { link: null, reason: state };
  return { link };
}

export async function recordShareView(id: string) {
  const db = await getDb();
  await db
    .update(schema.companyShareLinks)
    .set({ viewCount: sql`${schema.companyShareLinks.viewCount} + 1`, lastViewedAt: new Date() })
    .where(eq(schema.companyShareLinks.id, id));
}

export async function sharedCompanyFiles() {
  const db = await getDb();
  return db
    .select({ id: schema.companyFiles.id, label: schema.companyFiles.label, category: schema.companyFiles.category, fileId: schema.companyFiles.fileId, mime: schema.files.mime, size: schema.files.size, name: schema.files.name })
    .from(schema.companyFiles)
    .innerJoin(schema.files, eq(schema.files.id, schema.companyFiles.fileId))
    .where(and(eq(schema.companyFiles.isShared, true)))
    .orderBy(asc(schema.companyFiles.category), asc(schema.companyFiles.createdAt));
}
