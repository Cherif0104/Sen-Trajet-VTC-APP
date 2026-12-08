import { describe, expect, it } from "vitest";
import { renderOfficialPdf } from "@/server/pdf";
import { DEFAULT_SETTINGS } from "@/lib/site-content";
import { sanitizeContent, tierBreakdown, vatSentence } from "@/lib/official-documents";
import { buildTemplate, type TemplateContext } from "@/lib/official-templates";

const ctx: TemplateContext = {
  partner: "TRANSPORT NDONGO FALL (TNDF)",
  contact: "Monsieur Momodou Fall",
  issuer: "IMPULCIA AFRIQUE",
  vehicles: "deux Toyota Hilux 2025 double cabine",
  zone: "Kédougou et ses environs",
  history: "",
};

describe("documents officiels", () => {
  it("ventile un montant selon le mode de TVA", () => {
    expect(tierBreakdown(500_000, "sans_tva", 18)).toEqual({ ht: 500_000, vat: 0, ttc: 500_000 });
    expect(tierBreakdown(500_000, "ht", 18)).toEqual({ ht: 500_000, vat: 90_000, ttc: 590_000 });
    expect(tierBreakdown(590_000, "ttc", 18)).toEqual({ ht: 500_000, vat: 90_000, ttc: 590_000 });
    expect(vatSentence({ vatMode: "sans_tva", vatRate: 18 })).toMatch(/aucune TVA/);
  });

  it("la proposition de partenariat couvre toutes les rubriques du modèle", () => {
    const c = buildTemplate("proposition_partenariat", ctx);
    const titles = c.sections.map((s) => s.title);
    for (const t of ["Proposition financière", "Modalités d'exploitation", "Phase expérimentale et prospection", "Intégration d'un véhicule supplémentaire", "Responsabilités, sécurité et suivi", "Durée et conditions envisagées", "Conclusion"])
      expect(titles).toContain(t);
    const all = JSON.stringify(c);
    for (const w of ["carburant", "chauffeur", "assurance", "réparations", "pneumatiques", "7 à 14 jours", "état des lieux", "exclusions", "sans TVA", "Pour accord de principe", "contrat signé"]) expect(all).toContain(w);
    expect(c.pricing.tiers.length).toBeGreaterThanOrEqual(4);
    expect(c.pricing.vatMode).toBe("sans_tva");
  });

  it("nettoie un contenu reçu du formulaire", () => {
    const c = sanitizeContent({ title: "x".repeat(500), pricing: { tiers: [{ label: "Mois 1", amount: -5, unit: "u" }], vatMode: "pirate", vatRate: 400 }, sections: [{ title: "A", body: "b", type: "evil" }] });
    expect(c.title.length).toBe(200);
    expect(c.pricing.tiers[0].amount).toBe(0);
    expect(c.pricing.vatMode).toBe("sans_tva");
    expect(c.pricing.vatRate).toBe(100);
    expect(c.sections[0].type).toBe("text");
  });

  it("génère un PDF pour chaque modèle", async () => {
    for (const kind of ["proposition_partenariat", "proposition_contrat", "demande_agrement", "demande_cotation", "courrier"] as const) {
      const content = buildTemplate(kind, ctx);
      content.pricing.tiers = content.pricing.tiers.map((t, i) => ({ ...t, amount: i ? 400_000 + i * 100_000 : 0 }));
      const bytes = await renderOfficialPdf({ kindLabel: "PROPOSITION", number: "PRP-2026-00001", date: "08/12/2026", place: "Thiès", recipient: { name: "Momodou Fall", company: ctx.partner, rccm: "SN.DKR.2018.B.8584" }, content, settings: DEFAULT_SETTINGS, isFinal: kind !== "courrier" });
      expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    }
  });
});
