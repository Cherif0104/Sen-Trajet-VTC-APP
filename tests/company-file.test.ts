import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { DEFAULT_SETTINGS, EMPTY_BANK, type SiteSettings } from "@/lib/site-content";
import { companyIdentityRows, missingCompanyInfo, shareLinkState } from "@/lib/company-file";
import { ficheContent } from "@/server/company-file";
import { renderOfficialPdf } from "@/server/pdf";

const withBank: SiteSettings = {
  ...DEFAULT_SETTINGS,
  companyFile: { ...DEFAULT_SETTINGS.companyFile, bank: { ...EMPTY_BANK, bankName: "Banque test", accountHolder: "IMPULCIA AFRIQUE", rib: "SN000 00000 000000000000 00" } },
};

describe("dossier entreprise", () => {
  it("un lien révoqué ou expiré ne donne plus accès", () => {
    const now = Date.parse("2026-12-11T12:00:00Z");
    expect(shareLinkState({ expiresAt: "2026-12-20T00:00:00Z", revokedAt: null }, now)).toBe("actif");
    expect(shareLinkState({ expiresAt: "2026-12-01T00:00:00Z", revokedAt: null }, now)).toBe("expire");
    expect(shareLinkState({ expiresAt: "2026-12-20T00:00:00Z", revokedAt: "2026-12-10T00:00:00Z" }, now)).toBe("revoque");
  });

  it("n'affiche que les informations renseignées", () => {
    const s: SiteSettings = { ...DEFAULT_SETTINGS, company: { ...DEFAULT_SETTINGS.company, rccm: "", legalForm: "" } };
    const labels = companyIdentityRows(s).map((r) => r.label);
    expect(labels).not.toContain("RCCM");
    expect(labels).not.toContain("Forme juridique");
    expect(labels).toContain("NINEA");
    expect(missingCompanyInfo(s, [])).toEqual(expect.arrayContaining(["Numéro RCCM", "Coordonnées bancaires (RIB)", "Copie du registre de commerce (PDF ou photo)"]));
  });

  it("les coordonnées bancaires ne figurent sur la fiche que si le lien les inclut", () => {
    const titles = (b: boolean) => ficheContent(withBank, { includeBank: b }).sections.map((x) => x.title);
    expect(titles(true)).toContain("Coordonnées bancaires");
    expect(titles(false)).not.toContain("Coordonnées bancaires");
    expect(ficheContent(DEFAULT_SETTINGS, { includeBank: true }).sections.map((x) => x.title)).not.toContain("Coordonnées bancaires");
  });

  it("la fiche se génère au gabarit des documents officiels", async () => {
    const bytes = await renderOfficialPdf({
      kindLabel: "PRÉSENTATION",
      number: "FE-20261211",
      date: "11/12/2026",
      recipient: { name: "Partenaires" },
      content: ficheContent(withBank, { includeBank: true }),
      settings: withBank,
      isFinal: true,
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
  });
});
