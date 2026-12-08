import "server-only";
import { schema } from "@/server/db";
import { renderOfficialPdf } from "@/server/pdf";
import { loadFileBytes, loadImageBytes } from "@/server/brand-assets";
import { getSettings } from "@/server/settings";
import { fdate } from "@/lib/format";
import { contentDisposition, fileSlug, isDraftNumber } from "@/lib/file-names";
import { OFFICIAL_KINDS, parseContent, type OfficialKind } from "@/lib/official-documents";
import { SITE_URL } from "@/lib/site";

export type OfficialDoc = typeof schema.officialDocuments.$inferSelect;

export const officialShareUrl = (token: string) => `${SITE_URL}/o/${token}`;

export function officialFileName(doc: Pick<OfficialDoc, "kind" | "number" | "recipient">) {
  const prefix = OFFICIAL_KINDS[doc.kind as OfficialKind]?.pdf ?? "DOCUMENT";
  const base = isDraftNumber(doc.number) ? `${prefix}-${doc.number}` : doc.number;
  const who = fileSlug(doc.recipient.company || doc.recipient.name);
  return `${base}${who ? `_${who}` : ""}.pdf`;
}

export async function officialPdfBytes(doc: OfficialDoc) {
  const settings = await getSettings();
  const [logo, stamp] = await Promise.all([
    loadImageBytes(settings.branding.documentLogoUrl),
    doc.status !== "annule" && settings.documents.applyStamp ? loadFileBytes(settings.branding.stampFileId) : null,
  ]);
  return renderOfficialPdf({
    kindLabel: OFFICIAL_KINDS[doc.kind as OfficialKind]?.pdf ?? "DOCUMENT",
    number: doc.number,
    date: fdate(doc.documentDate),
    place: doc.place,
    recipient: doc.recipient,
    content: parseContent(doc.content),
    settings,
    isFinal: doc.status !== "brouillon" && doc.status !== "annule",
    logo,
    stamp,
  });
}

export async function officialPdfResponse(doc: OfficialDoc, opts: { download?: boolean } = {}) {
  const bytes = await officialPdfBytes(doc);
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(officialFileName(doc), !!opts.download),
      "Cache-Control": "private, no-store",
    },
  });
}
