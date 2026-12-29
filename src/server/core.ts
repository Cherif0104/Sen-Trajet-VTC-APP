import "server-only";
import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "./db";
import { EMAIL_FOOTER, emailFooter, sendQueuedEmail, type EmailOutcome } from "./email";
import { getSettings } from "./settings";
import { STAFF_ROLES } from "@/lib/domain";
import { can, type Permission } from "@/lib/permissions";
import { DRAFT_PREFIX } from "@/lib/file-names";
import { isTechnicalEmail } from "@/lib/navette";
import { findCustomer } from "./customers";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;

const PREFIX: Record<string, string> = {
  request: "STP",
  quote: "DEV",
  invoice: "FAC",
  mission: "MIS",
  contract: "CTR",
  submission: "PRO",
  parcel: "COL",
  receipt: "REC",
  official_prop: "PRP",
  official_ctr: "PCT",
  official_agr: "AGR",
  official_cot: "COT",
  official_let: "LET",
  navette_booking: "NAV",
  navette_departure: "DEP",
};

export async function nextReference(conn: Conn, key: keyof typeof PREFIX): Promise<string> {
  const year = new Date().getFullYear();
  const [row] = await conn
    .insert(schema.counters)
    .values({ key, year, value: 1 })
    .onConflictDoUpdate({
      target: [schema.counters.key, schema.counters.year],
      set: { value: sql`${schema.counters.value} + 1` },
    })
    .returning({ value: schema.counters.value });
  return `${PREFIX[key]}-${year}-${String(row.value).padStart(5, "0")}`;
}

/**
 * Numéro provisoire d'une facture en brouillon. Le numéro officiel (FAC-année-rang) n'est pris
 * qu'à l'émission : un brouillon supprimé ne laisse pas de trou dans la suite des factures.
 */
export const draftNumber = () => `${DRAFT_PREFIX}${randomBytes(4).toString("hex").toUpperCase()}`;

export async function audit(
  userId: string | null,
  action: string,
  entityType?: string,
  entityId?: string | null,
  details?: Record<string, unknown>,
) {
  const db = await getDb();
  let ip: string | null = null;
  try {
    const h = await headers();
    ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  } catch {}
  await db.insert(schema.auditLogs).values({
    userId,
    action,
    entityType: entityType ?? null,
    entityId: entityId ?? null,
    details: details ?? null,
    ip,
  });
}

export async function notifyUser(conn: Conn, userId: string | null | undefined, title: string, body?: string, link?: string) {
  if (!userId) return;
  await conn.insert(schema.notifications).values({ userId, title, body: body ?? null, link: link ?? null });
}

/** Notifie toutes les personnes de l'équipe qui disposent de la permission donnée. */
export async function notifyStaff(conn: Conn, permission: Permission, title: string, body?: string, link?: string) {
  const roles = STAFF_ROLES.filter((r) => can(r, permission));
  const staff = await conn
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(inArray(schema.users.role, roles));
  if (staff.length === 0) return;
  await conn
    .insert(schema.notifications)
    .values(staff.map((s) => ({ userId: s.id, title, body: body ?? null, link: link ?? null })));
}

/** Met l'e-mail en file et tente l'envoi. Les adresses techniques (comptes navette sans e-mail) sont écartées. */
export async function queueEmail(to: string, subject: string, html: string): Promise<EmailOutcome> {
  const recipients = to
    .split(",")
    .map((r) => r.trim())
    .filter((r) => r && !isTechnicalEmail(r));
  if (!recipients.length) return "ignore";
  const db = await getDb();
  if (html.includes(EMAIL_FOOTER)) html = html.replace(EMAIL_FOOTER, emailFooter((await getSettings()).company));
  const [row] = await db.insert(schema.emailOutbox).values({ to: recipients.join(","), subject, html }).returning({ id: schema.emailOutbox.id });
  return sendQueuedEmail(row.id).catch((): EmailOutcome => "echec");
}

export async function adminEmails(): Promise<string[]> {
  const db = await getDb();
  const configured = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (configured) return configured.split(",").map((s) => s.trim()).filter(Boolean);
  const rows = await db
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(inArray(schema.users.role, ["super_admin", "admin"]));
  return rows.map((r) => r.email);
}

/** Un devis accepté ou une facture émise fait passer le prospect au statut de client. */
export async function markCustomerClient(conn: Conn, customerId: string | null | undefined) {
  if (!customerId) return;
  await conn.update(schema.customers).set({ status: "client", updatedAt: new Date() }).where(eq(schema.customers.id, customerId));
}

export async function linkCustomer(
  conn: Conn,
  input: {
    userId?: string | null;
    fullName: string;
    email: string;
    phone: string;
    type: string;
    companyName?: string | null;
    city?: string | null;
  },
): Promise<string> {
  const email = input.email.toLowerCase();
  let existing = input.userId
    ? await conn.select().from(schema.customers).where(eq(schema.customers.userId, input.userId)).limit(1)
    : await conn.select().from(schema.customers).where(eq(schema.customers.email, email)).limit(1);
  if (!existing[0] && input.userId)
    existing = await conn.select().from(schema.customers).where(and(eq(schema.customers.email, email), isNull(schema.customers.userId))).limit(1);
  if (!existing[0]) {
    const byPhone = await findCustomer(conn, { phone: input.phone });
    if (byPhone && (!byPhone.userId || byPhone.userId === input.userId)) existing = [byPhone];
  }
  if (existing[0]) {
    const c = existing[0];
    await conn
      .update(schema.customers)
      .set({
        phone: c.phone ?? input.phone,
        email: c.email ?? email,
        companyName: c.companyName ?? input.companyName ?? null,
        userId: c.userId ?? input.userId ?? null,
        updatedAt: new Date(),
      })
      .where(eq(schema.customers.id, c.id));
    return c.id;
  }
  const [created] = await conn
    .insert(schema.customers)
    .values({
      userId: input.userId ?? null,
      fullName: input.fullName,
      email,
      phone: input.phone,
      type: input.type,
      companyName: input.companyName ?? null,
      city: input.city ?? null,
      source: input.userId ? "espace_client" : "site",
    })
    .returning({ id: schema.customers.id });
  return created.id;
}

export { computeTotals } from "@/lib/totals";
