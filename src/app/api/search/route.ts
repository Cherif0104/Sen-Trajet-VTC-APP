import { desc, eq, or, sql, type AnyColumn } from "drizzle-orm";
import { getCurrentUser } from "@/server/auth";
import { getDb, schema } from "@/server/db";
import { can, type Permission } from "@/lib/permissions";
import { fcfa } from "@/lib/format";

export type SearchHit = { group: string; title: string; subtitle?: string; href: string };

const LIMIT = 5;
const FROM = "àâäáãéèêëíìîïóòôöõúùûüçñ";
const TO = "aaaaaeeeeiiiiooooouuuucn";
const fold = (v: string) => [...v.toLowerCase()].map((c) => (FROM.includes(c) ? TO[FROM.indexOf(c)] : c)).join("");

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "dashboard.view")) return Response.json({ hits: [] }, { status: 403 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return Response.json({ hits: [] });
  const like = `%${fold(q).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const digits = q.replace(/\D/g, "");
  const phone = (col: AnyColumn) => (digits.length >= 4 ? sql`regexp_replace(coalesce(${col}, ''), '[^0-9]', '', 'g') like ${`%${digits}%`}` : sql`false`);
  const ilike = (col: AnyColumn, pattern: string) => sql`translate(lower(coalesce(${col}, '')), ${FROM}, ${TO}) like ${pattern}`;
  const db = await getDb();
  const s = schema;
  const allow = (p: Permission) => can(user.role, p);
  const skip = Promise.resolve([] as SearchHit[]);
  const who = (r: { fullName: string | null; companyName: string | null }) => r.companyName || r.fullName || "Client";

  const groups = await Promise.all([
    allow("customers.manage")
      ? db
          .select({ id: s.customers.id, fullName: s.customers.fullName, companyName: s.customers.companyName, phone: s.customers.phone, email: s.customers.email })
          .from(s.customers)
          .where(or(ilike(s.customers.fullName, like), ilike(s.customers.companyName, like), phone(s.customers.phone), ilike(s.customers.email, like)))
          .limit(LIMIT)
          .then((rows) => rows.map((r) => ({ group: "Clients", title: who(r), subtitle: [r.companyName ? r.fullName : null, r.phone, r.email].filter(Boolean).join(" · "), href: `/admin/clients/${r.id}` })))
      : skip,
    allow("requests.manage")
      ? db
          .select({ id: s.requests.id, reference: s.requests.reference, contactName: s.requests.contactName, phone: s.requests.phone })
          .from(s.requests)
          .where(or(ilike(s.requests.reference, like), ilike(s.requests.contactName, like), phone(s.requests.phone)))
          .orderBy(desc(s.requests.createdAt))
          .limit(LIMIT)
          .then((rows) => rows.map((r) => ({ group: "Demandes", title: r.reference, subtitle: `${r.contactName} · ${r.phone}`, href: `/admin/demandes/${r.id}` })))
      : skip,
    allow("quotes.manage")
      ? db
          .select({ id: s.quotes.id, number: s.quotes.number, total: s.quotes.total, fullName: s.customers.fullName, companyName: s.customers.companyName })
          .from(s.quotes)
          .leftJoin(s.customers, eq(s.customers.id, s.quotes.customerId))
          .where(or(ilike(s.quotes.number, like), ilike(s.customers.fullName, like), ilike(s.customers.companyName, like)))
          .orderBy(desc(s.quotes.createdAt))
          .limit(LIMIT)
          .then((rows) => rows.map((r) => ({ group: "Devis", title: r.number, subtitle: `${who(r)} · ${fcfa(r.total)}`, href: `/admin/devis/${r.id}` })))
      : skip,
    allow("invoices.manage")
      ? db
          .select({ id: s.invoices.id, number: s.invoices.number, total: s.invoices.total, fullName: s.customers.fullName, companyName: s.customers.companyName })
          .from(s.invoices)
          .leftJoin(s.customers, eq(s.customers.id, s.invoices.customerId))
          .where(or(ilike(s.invoices.number, like), ilike(s.customers.fullName, like), ilike(s.customers.companyName, like)))
          .orderBy(desc(s.invoices.createdAt))
          .limit(LIMIT)
          .then((rows) => rows.map((r) => ({ group: "Factures", title: r.number, subtitle: `${who(r)} · ${fcfa(r.total)}`, href: `/admin/factures/${r.id}` })))
      : skip,
    allow("missions.manage")
      ? db
          .select({ id: s.missions.id, reference: s.missions.reference, pickup: s.missions.pickup, destination: s.missions.destination, fullName: s.customers.fullName, companyName: s.customers.companyName })
          .from(s.missions)
          .leftJoin(s.customers, eq(s.customers.id, s.missions.customerId))
          .where(or(ilike(s.missions.reference, like), ilike(s.missions.pickup, like), ilike(s.missions.destination, like), ilike(s.customers.fullName, like), ilike(s.customers.companyName, like)))
          .orderBy(desc(s.missions.startAt))
          .limit(LIMIT)
          .then((rows) =>
            rows.map((r) => ({ group: "Missions", title: r.reference, subtitle: [r.fullName || r.companyName ? who(r) : null, [r.pickup, r.destination].filter(Boolean).join(" → ")].filter(Boolean).join(" · "), href: `/admin/missions/${r.id}` })),
          )
      : skip,
    allow("vehicles.manage")
      ? db
          .select({ id: s.vehicles.id, brand: s.vehicles.brand, model: s.vehicles.model, plate: s.vehicles.plate })
          .from(s.vehicles)
          .where(or(ilike(s.vehicles.brand, like), ilike(s.vehicles.model, like), ilike(s.vehicles.plate, like)))
          .limit(LIMIT)
          .then((rows) => rows.map((r) => ({ group: "Véhicules", title: `${r.brand} ${r.model}`, subtitle: r.plate ?? undefined, href: `/admin/vehicules/${r.id}` })))
      : skip,
    allow("drivers.manage")
      ? db
          .select({ id: s.drivers.id, fullName: s.drivers.fullName, phone: s.drivers.phone })
          .from(s.drivers)
          .where(or(ilike(s.drivers.fullName, like), phone(s.drivers.phone)))
          .limit(LIMIT)
          .then((rows) => rows.map((r) => ({ group: "Chauffeurs", title: r.fullName, subtitle: r.phone ?? undefined, href: `/admin/chauffeurs/${r.id}` })))
      : skip,
    allow("owners.manage")
      ? db
          .select({ id: s.owners.id, fullName: s.owners.fullName, phone: s.owners.phone })
          .from(s.owners)
          .where(or(ilike(s.owners.fullName, like), phone(s.owners.phone)))
          .limit(LIMIT)
          .then((rows) => rows.map((r) => ({ group: "Propriétaires", title: r.fullName, subtitle: r.phone ?? undefined, href: `/admin/proprietaires/${r.id}` })))
      : skip,
  ]);
  return Response.json({ hits: groups.flat() }, { headers: { "Cache-Control": "no-store" } });
}
