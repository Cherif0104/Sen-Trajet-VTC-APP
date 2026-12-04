import { describe, expect, it } from "vitest";
import { computeAvailability, isBookable, missingIncludes, overlaps, reviewSummary, videoEmbed, comfortRank } from "@/lib/catalog";

describe("disponibilité affichée", () => {
  const base = { commercialStatus: "sur_demande", technicalStatus: "operationnel" };
  it("priorité à l'immobilisation technique", () => {
    expect(computeAvailability({ ...base, technicalStatus: "en_maintenance", onMission: true })).toBe("maintenance");
  });
  it("mission en cours puis blocage du jour", () => {
    expect(computeAvailability({ ...base, onMission: true })).toBe("en_mission");
    expect(computeAvailability({ ...base, blockedToday: { reason: "client_pro" } })).toBe("reserve");
    expect(computeAvailability({ ...base, blockedToday: { reason: "maintenance" } })).toBe("maintenance");
  });
  it("statut commercial et date de disponibilité", () => {
    expect(computeAvailability({ ...base, commercialStatus: "disponible" })).toBe("disponible");
    expect(computeAvailability({ ...base, availableFrom: "2099-01-01" }, "2026-12-04")).toBe("bientot");
    expect(computeAvailability(base)).toBe("sur_reservation");
    expect(isBookable("indisponible")).toBe(false);
    expect(isBookable("maintenance")).toBe(false);
  });
});

describe("chevauchement de périodes", () => {
  it("bornes exclusives", () => {
    expect(overlaps(0, 10, 10, 20)).toBe(false);
    expect(overlaps(0, 11, 10, 20)).toBe(true);
  });
});

describe("tarifs", () => {
  it("exige de préciser chaque poste couvert", () => {
    expect(missingIncludes({ chauffeur: "inclus" }).map((i) => i.value)).toContain("carburant");
    expect(missingIncludes({ chauffeur: "inclus", carburant: "exclu", peages: "exclu", stationnement: "exclu", deplacement: "inclus", hebergement: "exclu" })).toHaveLength(0);
  });
  it("classe les niveaux de confort", () => {
    expect(comfortRank("premium")).toBeGreaterThan(comfortRank("confort"));
  });
});

describe("vidéos", () => {
  it("accepte YouTube, Vimeo et MP4 en https uniquement", () => {
    expect(videoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.src).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbed("https://youtu.be/dQw4w9WgXcQ")?.kind).toBe("iframe");
    expect(videoEmbed("https://vimeo.com/123456")?.src).toContain("player.vimeo.com/video/123456");
    expect(videoEmbed("https://cdn.exemple.sn/visite.mp4")?.kind).toBe("video");
    expect(videoEmbed("http://cdn.exemple.sn/visite.mp4")).toBeNull();
    expect(videoEmbed("javascript:alert(1)")).toBeNull();
    expect(videoEmbed("https://exemple.sn/page")).toBeNull();
  });
});

describe("avis", () => {
  it("aucun avis : pas de note", () => {
    expect(reviewSummary([])).toBeNull();
  });
  it("moyenne, distribution et note chauffeur séparée", () => {
    const s = reviewSummary([
      { vehicleRating: 5, serviceRating: 4, driverRating: 5, ratings: { seats: 5 }, verified: true },
      { vehicleRating: 4, serviceRating: null, driverRating: 3, ratings: { seats: 4 }, verified: true },
    ])!;
    expect(s.count).toBe(2);
    expect(s.vehicle).toBe(4.5);
    expect(s.service).toBe(4);
    expect(s.driver).toBe(4);
    expect(s.distribution.find((d) => d.star === 5)?.count).toBe(1);
    expect(s.criteria.find((c) => c.value === "seats")?.avg).toBe(4.5);
  });
});
