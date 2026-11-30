/**
 * Lecture d'une demande client collée (WhatsApp, e-mail, SMS) : extrait ce qui est
 * réellement écrit, sans rien deviner. Un champ absent du message reste vide.
 */

export type ServiceKind = "location" | "places" | "transfert";

export type ParsedRequest = {
  fullName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  companyName: string | null;
  /** Expéditeur WhatsApp quand le message est transféré par un intermédiaire. */
  relayedBy: string | null;
  startDate: string | null;
  endDate: string | null;
  days: number | null;
  seats: number | null;
  passengers: number | null;
  vehicleHint: string | null;
  origin: string | null;
  destination: string | null;
  circuit: string | null;
  withDriver: boolean | null;
  airConditioned: boolean;
  roundTrip: boolean;
  service: ServiceKind | null;
  professional: boolean;
  requirements: string[];
};

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const MONTHS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];

/** Villes et lieux courants : servent à repérer départ, arrivée et circuit. */
export const PLACES = [
  "Dakar", "Thiès", "Saint-Louis", "Touba", "Mbour", "Saly", "Somone", "Kaolack", "Ziguinchor", "Tambacounda", "Kédougou",
  "Louga", "Diourbel", "Fatick", "Kolda", "Matam", "Sédhiou", "Kaffrine", "Richard-Toll", "Podor", "Cap Skirring", "Joal",
  "Lac Rose", "AIBD", "Aéroport", "Diamniadio", "Rufisque", "Keur Massar", "Pikine", "Guédiawaye", "Tivaouane", "Mboro",
  "Popenguine", "Toubab Dialaw", "Sine Saloum", "Banjul", "Nouakchott", "Bamako",
];

const LABELS: { key: "name" | "phone" | "email" | "address" | "company" | "period" | "circuit" | "pickup" | "destination"; re: RegExp }[] = [
  { key: "phone", re: /^(n[°*o.]?\s*)?(de\s+)?(t[ée]l[ée]?phone|t[ée]l|whatsapp|portable|num[ée]ro)\b/i },
  { key: "email", re: /^(e-?mail|mail|courriel)\b/i },
  { key: "address", re: /^(adresse|domicile|quartier)\b/i },
  { key: "company", re: /^(soci[ée]t[ée]|entreprise|structure|organisation)\b/i },
  { key: "name", re: /^(nom(\s+et\s+pr[ée]nom)?(\s+du)?(\s+client)?|client|contact|pr[ée]nom\s+et\s+nom)\b/i },
  { key: "period", re: /^(p[ée]riode|dates?|du)\b/i },
  { key: "circuit", re: /^(circuit|itin[ée]raire|trajet|parcours)\b/i },
  { key: "pickup", re: /^(d[ée]part|lieu de d[ée]part|prise en charge)\b/i },
  { key: "destination", re: /^(destination|arriv[ée]e)\b/i },
];

const PHONE = /(?:\+|00)?(?:221[\s.-]?)?(?:7[05678]|3[03])[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;

export function normalizePhone(raw: string) {
  const d = raw.replace(/\D/g, "").replace(/^00/, "");
  const local = d.startsWith("221") && d.length === 12 ? d.slice(3) : d;
  if (local.length !== 9) return raw.trim();
  return `+221 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5, 7)} ${local.slice(7)}`;
}

/** Coupe le texte en lignes « libellé : valeur », y compris quand plusieurs champs tiennent sur une ligne. */
function fields(text: string) {
  const out: { key: string; value: string }[] = [];
  const marked = text.replace(/[\s.,;]+(?=(?:n[°*o.]?\s*)?(?:t[ée]l[ée]?phone|t[ée]l|e-?mail|adresse|nom(?:\s+du)?(?:\s+client)?|contact|soci[ée]t[ée])\s*[:：])/gi, "\n");
  for (const line of marked.split(/\n+/)) {
    const m = line.match(/^\s*[-•*]?\s*([^:：]{2,40}?)\s*[:：]\s*(.+?)\s*$/);
    if (!m) continue;
    const label = LABELS.find((l) => l.re.test(m[1].trim()));
    if (label) out.push({ key: label.key, value: m[2].trim() });
  }
  return out;
}

const toIso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
};

const yearFor = (y: string | undefined, m: number, d: number, today: Date) => {
  if (y) return y.length === 2 ? 2000 + Number(y) : Number(y);
  const cur = today.getUTCFullYear();
  const candidate = Date.UTC(cur, m - 1, d);
  return candidate < Date.UTC(cur, today.getUTCMonth(), today.getUTCDate()) ? cur + 1 : cur;
};

const monthOf = (word: string) => {
  const w = fold(word);
  const i = MONTHS.findIndex((m) => m.startsWith(w.slice(0, 3)) && w.length >= 3);
  return i >= 0 ? i + 1 : null;
};

/** Dates : « du 14 au 24/01/2027 », « du 14/01 au 24/01/2027 », « du 14 au 24 janvier », « le 14/01/2027 ». */
export function parseDates(text: string, today = new Date()) {
  const t = fold(text);
  const num = /du\s+(\d{1,2})(?:[/.-](\d{1,2}))?(?:[/.-](\d{2,4}))?\s+au\s+(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/.exec(t);
  if (num) {
    const [, d1, m1, y1, d2, m2, y2] = num;
    const endM = Number(m2);
    const endY = yearFor(y2, endM, Number(d2), today);
    const startM = m1 ? Number(m1) : endM;
    const startY = y1 ? yearFor(y1, startM, Number(d1), today) : startM > endM ? endY - 1 : endY;
    return range(toIso(startY, startM, Number(d1)), toIso(endY, endM, Number(d2)));
  }
  const words = /du\s+(\d{1,2})(?:\s+([a-z]+))?\s+au\s+(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/.exec(t);
  if (words) {
    const [, d1, w1, d2, w2, y] = words;
    const m2 = monthOf(w2);
    const m1 = w1 ? monthOf(w1) : m2;
    if (m1 && m2) {
      const endY = yearFor(y, m2, Number(d2), today);
      return range(toIso(m1 > m2 ? endY - 1 : endY, m1, Number(d1)), toIso(endY, m2, Number(d2)));
    }
  }
  const single = /(?:le\s+|date\s*:?\s*)?(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/.exec(t.replace(/\[\d{1,2}\/\d{1,2}[^\]]*\]/g, ""));
  if (single) {
    const [, d, m, y] = single;
    const iso = toIso(yearFor(y, Number(m), Number(d), today), Number(m), Number(d));
    return range(iso, iso);
  }
  const singleWord = /(?:le\s+)(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/.exec(t);
  if (singleWord && monthOf(singleWord[2])) {
    const m = monthOf(singleWord[2])!;
    const iso = toIso(yearFor(singleWord[3], m, Number(singleWord[1]), today), m, Number(singleWord[1]));
    return range(iso, iso);
  }
  return { startDate: null, endDate: null, days: null };
}

function range(startDate: string | null, endDate: string | null) {
  if (!startDate || !endDate || endDate < startDate) return { startDate, endDate: endDate && startDate && endDate >= startDate ? endDate : null, days: startDate && !endDate ? 1 : null };
  const days = Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000) + 1;
  return { startDate, endDate, days };
}

const VEHICLES: [RegExp, string][] = [
  [/hiace/i, "Toyota Hiace"],
  [/coaster/i, "Toyota Coaster"],
  [/sprinter/i, "Mercedes Sprinter"],
  [/land\s*cruiser|prado/i, "Toyota Land Cruiser"],
  [/minibus|mini-bus|mini bus/i, "Minibus"],
  [/\bbus\b|autocar|\bcar\b(?!\s*rapide)/i, "Bus"],
  [/4\s*x\s*4|\bsuv\b/i, "4x4 / SUV"],
  [/berline/i, "Berline"],
  [/\bvan\b/i, "Van"],
];

const PRO = /\b(soci[ée]t[ée]|sarl|suarl|\bsa\b|entreprise|ong|ambassade|minist[eè]re|agence|h[ôo]tel|association|institut|fondation|cabinet|universit[ée])\b/i;
const PERSONAL_MAIL = /@(gmail|yahoo|hotmail|outlook|live|icloud|aol)\./i;

export function placesIn(text: string) {
  const t = fold(text);
  const hits: { name: string; at: number }[] = [];
  for (const p of PLACES) {
    const re = new RegExp(`(^|[^a-z])${fold(p).replace(/[-\s]/g, "[-\\s]?")}($|[^a-z])`);
    const m = re.exec(t);
    if (m) hits.push({ name: p, at: m.index });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.name);
}

export function parseRequest(raw: string, today = new Date()): ParsedRequest {
  const relay = /^\s*\[[^\]]+\]\s*([^:\n]{2,40}):/m.exec(raw);
  const text = raw.replace(/^\s*\[[^\]]+\]\s*[^:\n]{2,40}:\s*/gm, "");
  const f = fields(text);
  const get = (k: string) => f.find((x) => x.key === k)?.value ?? null;

  const phoneRaw = get("phone")?.match(PHONE)?.[0] ?? text.match(PHONE)?.[0] ?? null;
  const email = (get("email")?.match(EMAIL)?.[0] ?? text.match(EMAIL)?.[0] ?? null)?.toLowerCase() ?? null;
  const name = get("name")?.split(/[,;(]|\s+(?:t[ée]l|tel|e-?mail|whatsapp|portable)\b/i)[0].replace(PHONE, "").replace(EMAIL, "").replace(/[.\s]+$/, "").trim() || null;
  const company = get("company");
  const address = get("address")?.replace(EMAIL, "").trim() || null;

  const dates = parseDates(get("period") ?? text, today);
  const t = fold(text);
  const seats = /(\d{1,2})\s*(?:pls|pl|places?|sieges?)\b/.exec(t);
  const pax = /(\d{1,3})\s*(?:personnes|passagers|pax|adultes)\b/.exec(t);
  const vehicle = VEHICLES.find(([re]) => re.test(text))?.[1] ?? null;

  const circuitText = get("circuit");
  const pickup = get("pickup");
  const dest = get("destination");
  const arrow = /([A-Za-zÀ-ÿ' -]{3,30}?)\s*(?:→|->|—>|=>|\s-\s|\/|\bvers\b|\ba\b|\bà\b)\s*([A-Za-zÀ-ÿ' -]{3,30})/;
  let origin = pickup ? placesIn(pickup)[0] ?? pickup : null;
  let destination = dest ? placesIn(dest)[0] ?? dest : null;
  if (!origin || !destination) {
    const seen = placesIn(circuitText ?? text.replace(address ?? "\u0000", ""));
    const fromTo = /\bde\s+([a-zA-ZÀ-ÿ' -]+?)\s+(?:a|à)\s+([a-zA-ZÀ-ÿ' -]+)/i.exec(circuitText ?? text);
    const a = fromTo ? placesIn(fromTo[1])[0] : undefined;
    const b = fromTo ? placesIn(fromTo[2])[0] : undefined;
    const arr = arrow.exec(circuitText ?? "");
    origin ??= a ?? (arr ? placesIn(arr[1])[0] : undefined) ?? seen[0] ?? null;
    destination ??= b ?? (arr ? placesIn(arr[2])[0] : undefined) ?? (seen.length > 1 ? seen[seen.length - 1] : seen[0]) ?? null;
  }

  const withDriver = /sans\s+chauffeur/.test(t) ? false : /avec\s+chauffeur|chauffeur\s+inclus/.test(t) ? true : null;
  const airConditioned = /climatis|clim\b/.test(t);
  const roundTrip = /aller[\s-]*retour|a\/r\b/.test(t);
  const renting = /location|louer|mise a disposition|disposition/.test(t);
  const service: ServiceKind | null = /\b(billets?|prix (?:de|par) (?:la )?place)\b/.test(t) || (!renting && /\b\d+\s*places?\s+(?:de|pour|dans|sur|entre|a destination)\b/.test(t))
    ? "places"
    : /transfert|aeroport|aibd|navette/.test(t)
      ? "transfert"
      : renting || (dates.days ?? 0) > 1
        ? "location"
        : null;

  const requirements: string[] = [];
  if (airConditioned) requirements.push("Véhicule climatisé");
  if (/propre/.test(t)) requirements.push("Véhicule propre");
  if (/sans defaut|bon etat|parfait etat/.test(t)) requirements.push("Véhicule en bon état technique");

  return {
    fullName: name,
    phone: phoneRaw ? normalizePhone(phoneRaw) : null,
    email,
    address,
    companyName: company,
    relayedBy: relay ? relay[1].trim() : null,
    ...dates,
    seats: seats ? Number(seats[1]) : null,
    passengers: pax ? Number(pax[1]) : null,
    vehicleHint: vehicle,
    origin,
    destination,
    circuit: circuitText,
    withDriver,
    airConditioned,
    roundTrip,
    service,
    professional: !!company || PRO.test(text.replace(/sans d[ée]faut/gi, "")) || (!!email && !PERSONAL_MAIL.test(email)),
    requirements,
  };
}
