import { describe, expect, it } from "vitest";
import { parseDates, parseRequest } from "@/lib/request-parser";
import { matchRates, quantityFor, suggestPrice, type MarketRate } from "@/lib/market";

const TODAY = new Date("2026-11-30T09:00:00Z");

const WHATSAPP = `[27/11 à 13:28] Moussa Minté: Location minibus Toyota Hiace 14pls
Période du 14 au 24/01/2027
Véhicule propre et climatisé
Sans défaut technique
Circuit : Dakar
Nom Client : Lamine Minteh N*tel : +221 77 425 44 02
Adresse : Keur Massar E-mail : mintehlamina2017@gmail.com`;

describe("lecture d'une demande collée", () => {
  it("extrait le message WhatsApp transféré", () => {
    const p = parseRequest(WHATSAPP, TODAY);
    expect(p.relayedBy).toBe("Moussa Minté");
    expect(p.fullName).toBe("Lamine Minteh");
    expect(p.phone).toBe("+221 77 425 44 02");
    expect(p.email).toBe("mintehlamina2017@gmail.com");
    expect(p.address).toBe("Keur Massar");
    expect(p.startDate).toBe("2027-01-14");
    expect(p.endDate).toBe("2027-01-24");
    expect(p.days).toBe(11);
    expect(p.seats).toBe(14);
    expect(p.vehicleHint).toBe("Toyota Hiace");
    expect(p.origin).toBe("Dakar");
    expect(p.destination).toBe("Dakar");
    expect(p.service).toBe("location");
    expect(p.professional).toBe(false);
    expect(p.requirements).toEqual(["Véhicule climatisé", "Véhicule propre", "Véhicule en bon état technique"]);
    expect(p.withDriver).toBeNull();
  });

  it("repère un trajet, des passagers et un client professionnel", () => {
    const p = parseRequest("Bonjour, la société Kara SARL souhaite 6 places de Dakar à Saint-Louis le 12/12, aller-retour. Contact : Awa Ndiaye, tél 77 123 45 67, achats@kara.sn", TODAY);
    expect(p.fullName).toBe("Awa Ndiaye");
    expect(p.service).toBe("places");
    expect(p.origin).toBe("Dakar");
    expect(p.destination).toBe("Saint-Louis");
    expect(p.passengers).toBeNull();
    expect(p.seats).toBe(6);
    expect(p.startDate).toBe("2026-12-12");
    expect(p.roundTrip).toBe(true);
    expect(p.professional).toBe(true);
    expect(p.phone).toBe("+221 77 123 45 67");
  });

  it("ne devine rien quand le message est vague", () => {
    const p = parseRequest("Bonjour, vous avez des véhicules disponibles ?", TODAY);
    expect(p.fullName).toBeNull();
    expect(p.phone).toBeNull();
    expect(p.startDate).toBeNull();
    expect(p.origin).toBeNull();
    expect(p.service).toBeNull();
  });

  it("lit les dates en toutes lettres et l'année suivante", () => {
    expect(parseDates("du 3 au 5 janvier", TODAY)).toEqual({ startDate: "2027-01-03", endDate: "2027-01-05", days: 3 });
    expect(parseDates("du 28/12 au 02/01/2027", TODAY)).toEqual({ startDate: "2026-12-28", endDate: "2027-01-02", days: 6 });
  });
});

describe("évaluation par les prix du marché", () => {
  const rates: MarketRate[] = [
    { id: "1", label: "Place Dakar - Saint-Louis", unit: "place", origin: "Dakar", destination: "Saint-Louis", vehicleType: null, minPrice: 15000, maxPrice: 20000, proDiscountPct: 10, source: "Direction", observedAt: "2026-11-30" },
    { id: "2", label: "Hiace 14 places à la journée", unit: "jour", origin: "Dakar", destination: "Dakar", vehicleType: "Minibus Hiace 14 places", minPrice: 60000, maxPrice: 80000, proDiscountPct: 10, source: null, observedAt: null },
  ];

  it("retrouve la bonne référence dans les deux sens", () => {
    expect(matchRates({ origin: "Saint-Louis", destination: "Dakar", vehicleHint: null, service: "places", seats: null }, rates)[0].id).toBe("1");
    expect(matchRates({ origin: "Dakar", destination: "Dakar", vehicleHint: "Toyota Hiace", service: "location", seats: 14 }, rates)[0].id).toBe("2");
    expect(matchRates({ origin: "Kaolack", destination: "Tambacounda", vehicleHint: null, service: null, seats: null }, rates)).toEqual([]);
    expect(matchRates({ origin: "Dakar", destination: "Thiès", vehicleHint: null, service: "location", seats: null }, rates)).toEqual([]);
    expect(matchRates({ origin: "Dakar", destination: "Saint-Louis", vehicleHint: null, service: "location", seats: null }, rates)).toEqual([]);
  });

  it("applique la remise pro sans passer sous le bas de fourchette", () => {
    expect(suggestPrice(rates[0], false)).toEqual({ unitPrice: 20000, discountPct: 0 });
    expect(suggestPrice(rates[0], true)).toEqual({ unitPrice: 18000, discountPct: 10 });
    expect(suggestPrice(rates[0], true, 15)).toEqual({ unitPrice: 17000, discountPct: 15 });
    expect(suggestPrice(rates[0], true, 40).unitPrice).toBe(15000);
  });

  it("calcule la quantité selon l'unité", () => {
    expect(quantityFor("jour", { days: 11, passengers: null, seats: 14, roundTrip: false })).toBe(11);
    expect(quantityFor("place", { days: null, passengers: 6, seats: null, roundTrip: false })).toBe(6);
    expect(quantityFor("trajet", { days: null, passengers: null, seats: null, roundTrip: true })).toBe(2);
  });
});
