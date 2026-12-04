import { describe, expect, it } from "vitest";
import { accessLines, invoiceTemplates, quoteTemplates, waLink, waNumber } from "@/lib/whatsapp";
import { emailSlug } from "@/server/access";

const WAVE = "https://pay.wave.com/m/M_sn_Sc0CT6Qo7LkY/c/sn/";

describe("WhatsApp", () => {
  it("normalise les numéros sénégalais", () => {
    expect(waNumber("77 123 45 67")).toBe("221771234567");
    expect(waNumber("+221 77 123 45 67")).toBe("221771234567");
    expect(waNumber("00221771234567")).toBe("221771234567");
    expect(waNumber("33 820 00 00")).toBe("221338200000");
    expect(waNumber("+33 6 12 34 56 78")).toBe("33612345678");
    expect(waNumber(null)).toBe("");
  });

  it("encode le message dans le lien wa.me", () => {
    expect(waLink("771234567", "Bonjour & merci")).toBe("https://wa.me/221771234567?text=Bonjour%20%26%20merci");
  });

  it("propose la demande d'acompte avec le lien Wave tant que l'acompte n'est pas reçu", () => {
    const base = { name: "Awa", number: "DEV-2026-00001", total: 100_000, url: "https://x/d/t", depositAmount: 30_000, waveLink: WAVE };
    const t = quoteTemplates({ ...base, depositReceived: 10_000 });
    expect(t.map((x) => x.id)).toEqual(["devis", "acompte", "relance"]);
    const deposit = t.find((x) => x.id === "acompte")!.text;
    expect(deposit).toContain(WAVE);
    expect(deposit.replace(/\s/g, " ")).toContain("20 000");
    expect(quoteTemplates({ ...base, depositReceived: 30_000 }).map((x) => x.id)).toEqual(["devis", "relance"]);
  });

  it("demande le solde d'une facture et la relance après échéance", () => {
    const base = { name: "Awa", number: "FAC-2026-00001", total: 100_000, url: "https://x/f/t", dueAt: "2026-01-10", waveLink: WAVE };
    expect(invoiceTemplates({ ...base, paid: 40_000, overdue: true }).map((x) => x.id)).toEqual(["facture", "paiement", "relance"]);
    const paid = invoiceTemplates({ ...base, paid: 100_000, overdue: false });
    expect(paid.map((x) => x.id)).toEqual(["facture"]);
    expect(paid[0].text).not.toContain(WAVE);
    expect(invoiceTemplates({ ...base, paid: 0, overdue: false, waveLink: "" })[1].text).not.toContain("wave");
  });
});

describe("Rappel des accès", () => {
  const access = { email: "awa.diop@sen-trajet.com", password: "Provisoire1", loginUrl: "https://x/connexion" };
  it("ajoute identifiant et mot de passe provisoire à chaque modèle", () => {
    const t = quoteTemplates({ name: "Awa", number: "DEV-1", total: 1000, url: "u", depositAmount: 500, depositReceived: 0, access });
    for (const x of t) expect(x.text).toContain("Identifiant : awa.diop@sen-trajet.com");
    expect(t[0].text).toContain("Mot de passe provisoire : Provisoire1");
    const i = invoiceTemplates({ number: "FAC-1", total: 1000, paid: 0, url: "u", overdue: true, access });
    for (const x of i) expect(x.text).toContain("https://x/connexion");
  });
  it("ne révèle jamais un mot de passe personnel", () => {
    expect(accessLines({ ...access, password: null }).join("\n")).toContain("celui que vous avez choisi");
    expect(accessLines(null)).toEqual([]);
  });
});

describe("Identifiants des espaces", () => {
  it("forme prenom.nom sans accents", () => {
    expect(emailSlug("Aïssatou Ndiaye")).toBe("aissatou.ndiaye");
    expect(emailSlug("Mame Diarra Bousso Fall")).toBe("mame.diarraboussofall");
    expect(emailSlug("Cheikh")).toBe("cheikh");
    expect(emailSlug("Jean-Pierre O'Neil")).toBe("jean.pierreoneil");
  });
});
