/**
 * Localités desservies, au niveau de la ville (précision de quelques kilomètres) : elles suffisent
 * à prévenir le chauffeur à l'approche d'un point de remise. Une adresse fine se note à part.
 */
export const SENEGAL_TOWNS: readonly { name: string; lat: number; lng: number }[] = [
  { name: "Dakar", lat: 14.6928, lng: -17.4467 },
  { name: "Pikine", lat: 14.7546, lng: -17.3906 },
  { name: "Guédiawaye", lat: 14.7769, lng: -17.4058 },
  { name: "Rufisque", lat: 14.7167, lng: -17.2667 },
  { name: "Diamniadio", lat: 14.7228, lng: -17.182 },
  { name: "AIBD (aéroport)", lat: 14.67, lng: -17.073 },
  { name: "Pout", lat: 14.77, lng: -17.06 },
  { name: "Thiès", lat: 14.791, lng: -16.9359 },
  { name: "Khombole", lat: 14.77, lng: -16.7 },
  { name: "Tivaouane", lat: 14.95, lng: -16.8167 },
  { name: "Mboro", lat: 15.15, lng: -16.88 },
  { name: "Mékhé", lat: 15.11, lng: -16.63 },
  { name: "Kébémer", lat: 15.3707, lng: -16.443 },
  { name: "Louga", lat: 15.6144, lng: -16.2287 },
  { name: "Saint-Louis", lat: 16.0326, lng: -16.4818 },
  { name: "Richard-Toll", lat: 16.4625, lng: -15.7008 },
  { name: "Dagana", lat: 16.5167, lng: -15.5 },
  { name: "Podor", lat: 16.6524, lng: -14.959 },
  { name: "Ndioum", lat: 16.51, lng: -14.65 },
  { name: "Ourossogui", lat: 15.6, lng: -13.32 },
  { name: "Matam", lat: 15.6559, lng: -13.2554 },
  { name: "Kanel", lat: 15.49, lng: -13.18 },
  { name: "Bakel", lat: 14.905, lng: -12.4568 },
  { name: "Linguère", lat: 15.3953, lng: -15.1194 },
  { name: "Bambey", lat: 14.7, lng: -16.45 },
  { name: "Diourbel", lat: 14.655, lng: -16.2314 },
  { name: "Mbacké", lat: 14.8, lng: -15.91 },
  { name: "Touba", lat: 14.8667, lng: -15.8833 },
  { name: "Saly", lat: 14.45, lng: -17.02 },
  { name: "Mbour", lat: 14.4198, lng: -16.969 },
  { name: "Joal-Fadiouth", lat: 14.1667, lng: -16.8333 },
  { name: "Fatick", lat: 14.339, lng: -16.4111 },
  { name: "Gossas", lat: 14.49, lng: -16.07 },
  { name: "Kaolack", lat: 14.1652, lng: -16.0726 },
  { name: "Gandiaye", lat: 14.24, lng: -16.27 },
  { name: "Sokone", lat: 13.88, lng: -16.37 },
  { name: "Karang", lat: 13.58, lng: -16.43 },
  { name: "Nioro du Rip", lat: 13.75, lng: -15.8 },
  { name: "Kaffrine", lat: 14.1059, lng: -15.5508 },
  { name: "Koungheul", lat: 13.98, lng: -14.8 },
  { name: "Tambacounda", lat: 13.7707, lng: -13.6673 },
  { name: "Kédougou", lat: 12.5605, lng: -12.1747 },
  { name: "Vélingara", lat: 13.15, lng: -14.11 },
  { name: "Kolda", lat: 12.8939, lng: -14.9407 },
  { name: "Sédhiou", lat: 12.7081, lng: -15.5569 },
  { name: "Bignona", lat: 12.81, lng: -16.23 },
  { name: "Ziguinchor", lat: 12.5833, lng: -16.2719 },
];

export function townOf(name: string | null | undefined) {
  if (!name) return null;
  const key = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  const k = key(name);
  return SENEGAL_TOWNS.find((t) => key(t.name) === k) ?? SENEGAL_TOWNS.find((t) => k.startsWith(key(t.name)) || key(t.name).startsWith(k)) ?? null;
}

/** Distance à vol d'oiseau en kilomètres. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
