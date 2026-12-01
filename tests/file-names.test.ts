import { describe, expect, it } from "vitest";
import { commercialFileName, contentDisposition, fileSlug, isDraftNumber, reportFileName } from "@/lib/file-names";

describe("noms de fichiers", () => {
  it("numéro puis client, sans accents", () => {
    expect(commercialFileName("facture", "FAC-2026-00012", "Bio Parc Sàrl")).toBe("FAC-2026-00012_BIO-PARC-SARL.pdf");
    expect(commercialFileName("devis", "DEV-2026-00003", null)).toBe("DEV-2026-00003.pdf");
    expect(commercialFileName("facture", "BROUILLON-1A2B3C4D", "Awa Diop")).toBe("FAC-BROUILLON-1A2B3C4D_AWA-DIOP.pdf");
    expect(isDraftNumber("BROUILLON-1A2B3C4D")).toBe(true);
    expect(fileSlug("  Société  l'Étoile — Thiès ")).toBe("SOCIETE-L-ETOILE-THIES");
    expect(reportFileName("synthese", "2026-11-01", "2026-11-30", "pdf")).toBe("SENTRAJET_SYNTHESE_2026-11-01_au_2026-11-30.pdf");
  });
  it("en-tête de téléchargement", () => {
    expect(contentDisposition("Reçu Thiès.pdf", true)).toBe(`attachment; filename="Recu Thies.pdf"; filename*=UTF-8''Re%C3%A7u%20Thi%C3%A8s.pdf`);
    expect(contentDisposition("a.pdf", false).startsWith("inline;")).toBe(true);
  });
});
