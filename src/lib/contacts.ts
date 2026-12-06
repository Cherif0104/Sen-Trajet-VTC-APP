import { normalizePhone } from "./request-parser";

export type ImportedContact = {
  fullName: string;
  companyName: string | null;
  phone: string | null;
  otherPhones: string[];
  email: string | null;
  city: string | null;
  notes: string | null;
};

/**
 * Clé de rapprochement d'un numéro : les 9 derniers chiffres, quel que soit le format saisi
 * (+221 77…, 0022177…, 77 123 45 67). Doit rester identique à la colonne générée `customers.phone_key`.
 */
export function phoneKey(raw: string | null | undefined): string | null {
  const d = (raw ?? "").replace(/[^0-9]/g, "");
  return d.length >= 9 ? d.slice(-9) : null;
}

export const emailKey = (raw: string | null | undefined) => {
  const e = (raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
};

const clean = (v: string | null | undefined) => {
  const s = (v ?? "").replace(/\s+/g, " ").trim();
  return s ? s : null;
};

function finish(c: { fullName?: string | null; first?: string | null; middle?: string | null; last?: string | null; companyName?: string | null; phones: string[]; emails: string[]; city?: string | null; notes?: string | null }): ImportedContact | null {
  const phones = [...new Set(c.phones.map((p) => p.trim()).filter((p) => phoneKey(p)))].map(normalizePhone);
  const email = c.emails.map(emailKey).find(Boolean) ?? null;
  const companyName = clean(c.companyName);
  const fullName = clean(c.fullName) ?? clean([c.first, c.middle, c.last].filter(Boolean).join(" ")) ?? companyName ?? email ?? phones[0] ?? null;
  if (!fullName && !phones.length && !email) return null;
  return { fullName: fullName ?? "", companyName, phone: phones[0] ?? null, otherPhones: phones.slice(1), email, city: clean(c.city), notes: clean(c.notes) };
}

/* ───────── vCard (export Google Contacts, iPhone, Android) ───────── */

function decodeQuotedPrintable(s: string) {
  const bytes: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(...new TextEncoder().encode(s[i]));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

const unescapeV = (s: string) => s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");

export function parseVcf(text: string): ImportedContact[] {
  const raw = text.replace(/\r\n?/g, "\n").split("\n");
  const lines: string[] = [];
  for (const line of raw) {
    const prev = lines.length - 1;
    if (/^[ \t]/.test(line) && prev >= 0) lines[prev] += line.slice(1);
    else if (prev >= 0 && /QUOTED-PRINTABLE/i.test(lines[prev].split(":")[0]) && lines[prev].endsWith("=")) lines[prev] = lines[prev].slice(0, -1) + line;
    else lines.push(line);
  }
  const out: ImportedContact[] = [];
  let card: Parameters<typeof finish>[0] | null = null;
  let phonesCell: string[] = [];
  for (const line of lines) {
    if (/^BEGIN:VCARD/i.test(line)) {
      card = { phones: [], emails: [] };
      phonesCell = [];
      continue;
    }
    if (/^END:VCARD/i.test(line)) {
      if (card) {
        card.phones = [...phonesCell, ...card.phones];
        const c = finish(card);
        if (c) out.push(c);
      }
      card = null;
      continue;
    }
    if (!card) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const head = line.slice(0, colon);
    const [nameRaw, ...params] = head.split(";");
    const name = nameRaw.replace(/^[^.]+\./, "").toUpperCase();
    let value = line.slice(colon + 1);
    if (params.some((p) => /ENCODING=QUOTED-PRINTABLE/i.test(p))) value = decodeQuotedPrintable(value);
    if (name === "FN") card.fullName = unescapeV(value);
    else if (name === "N") {
      const [last, first, middle] = value.split(";").map(unescapeV);
      card.first = first;
      card.middle = middle;
      card.last = last;
    } else if (name === "ORG") card.companyName = unescapeV(value.split(";")[0]);
    else if (name === "TEL") (params.some((p) => /CELL|MOBILE/i.test(p)) ? phonesCell : card.phones).push(value.replace(/^tel:/i, ""));
    else if (name === "EMAIL") card.emails.push(value);
    else if (name === "ADR" && !card.city) card.city = unescapeV(value.split(";")[3] ?? "");
    else if (name === "NOTE") card.notes = unescapeV(value);
  }
  return out;
}

/* ───────── CSV (export Google Contacts, Outlook, tableur) ───────── */

export function parseCsvRows(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const norm = (h: string) =>
  h
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

type Field = "fullName" | "first" | "middle" | "last" | "company" | "email" | "phone" | "city" | "notes";

function fieldOf(header: string): Field | null {
  const h = norm(header);
  if (/\b(type|label|libelle)\b/.test(h)) return null;
  if (/^(name|full name|display name|nom complet|nom et prenom|contact)$/.test(h)) return "fullName";
  if (/^(first name|given name|prenom|prenoms)$/.test(h)) return "first";
  if (/^(middle name|additional name)$/.test(h)) return "middle";
  if (/^(last name|family name|nom|nom de famille)$/.test(h)) return "last";
  if (/organi[sz]ation.*name|^(company|societe|entreprise|structure|organisation|organization)$/.test(h)) return "company";
  if (/mail|courriel/.test(h)) return "email";
  if (/phone|telephone|\btel\b|mobile|portable|whatsapp|gsm/.test(h)) return "phone";
  if (/city|ville|localite/.test(h)) return "city";
  if (/^notes?$/.test(h)) return "notes";
  return null;
}

export function parseContactsCsv(text: string): ImportedContact[] {
  const [header, ...rows] = parseCsvRows(text);
  if (!header) return [];
  const fields = header.map(fieldOf);
  if (!fields.some((f) => f === "phone" || f === "email")) throw new Error("Colonnes non reconnues : le fichier doit contenir au moins une colonne téléphone ou e-mail.");
  const out: ImportedContact[] = [];
  for (const r of rows) {
    const c: Parameters<typeof finish>[0] = { phones: [], emails: [] };
    r.forEach((cell, i) => {
      const f = fields[i];
      const v = cell.trim();
      if (!f || !v) return;
      const parts = v.split(/\s*:::\s*/);
      if (f === "phone") c.phones.push(...parts);
      else if (f === "email") c.emails.push(...parts);
      else if (f === "company") c.companyName ??= v;
      else if (f === "city") c.city ??= v;
      else c[f] ??= v;
    });
    const contact = finish(c);
    if (contact) out.push(contact);
  }
  return out;
}

export function parseContactsFile(fileName: string, text: string): ImportedContact[] {
  if (/\.vcf$|\.vcard$/i.test(fileName) || /^\s*BEGIN:VCARD/i.test(text)) return parseVcf(text);
  return parseContactsCsv(text);
}

/** Fusionne les doublons d'un même fichier (même téléphone ou même e-mail). */
export function dedupeContacts(list: ImportedContact[]) {
  const out: ImportedContact[] = [];
  const byKey = new Map<string, ImportedContact>();
  let merged = 0;
  for (const c of list) {
    const keys = [phoneKey(c.phone), ...c.otherPhones.map(phoneKey), c.email ? `@${c.email}` : null].filter((k): k is string => !!k);
    const same = keys.map((k) => byKey.get(k)).find(Boolean);
    if (same) {
      merged++;
      same.email ??= c.email;
      same.companyName ??= c.companyName;
      same.city ??= c.city;
      same.notes ??= c.notes;
      if (!same.phone) same.phone = c.phone;
      for (const p of [c.phone, ...c.otherPhones]) if (p && phoneKey(p) !== phoneKey(same.phone) && !same.otherPhones.some((o) => phoneKey(o) === phoneKey(p))) same.otherPhones.push(p);
      for (const k of keys) byKey.set(k, same);
      continue;
    }
    out.push(c);
    for (const k of keys) byKey.set(k, c);
  }
  return { contacts: out, merged };
}
