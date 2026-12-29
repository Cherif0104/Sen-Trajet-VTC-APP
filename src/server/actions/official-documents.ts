"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit, draftNumber, nextReference, queueEmail } from "../core";
import { emailLayout, emailOutcomeText } from "../email";
import { getSettings } from "../settings";
import { adminAction, buttonAction, oneOf, req, str, UserError } from "../admin/util";
import { officialShareUrl, type OfficialDoc } from "../official-documents";
import { OFFICIAL_KIND_KEYS, OFFICIAL_KINDS, sanitizeContent, type OfficialKind, type OfficialRecipient } from "@/lib/official-documents";
import { buildTemplate } from "@/lib/official-templates";
import { isDraftNumber } from "@/lib/file-names";

const PERM = "contracts.manage" as const;
const EDITABLE = ["brouillon", "emis", "envoye"];

async function load(id: string): Promise<OfficialDoc> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new UserError("Document introuvable.");
  const db = await getDb();
  const [doc] = await db.select().from(schema.officialDocuments).where(eq(schema.officialDocuments.id, id));
  if (!doc) throw new UserError("Document introuvable.");
  return doc;
}

function readRecipient(fd: FormData): OfficialRecipient {
  return {
    name: req(fd, "recipientName", "Le nom de l'interlocuteur"),
    company: str(fd, "recipientCompany") ?? "",
    address: str(fd, "recipientAddress") ?? "",
    rccm: str(fd, "recipientRccm") ?? "",
    ninea: str(fd, "recipientNinea") ?? "",
    phone: str(fd, "recipientPhone") ?? "",
    email: str(fd, "recipientEmail") ?? "",
  };
}

/** Attribue le numéro officiel et le lien de partage au premier passage hors brouillon. */
async function issue(doc: OfficialDoc, userId: string) {
  if (doc.status !== "brouillon") return doc;
  const db = await getDb();
  const prefix = OFFICIAL_KINDS[doc.kind as OfficialKind].prefix;
  const [updated] = await db.transaction(async (tx) => {
    const number = isDraftNumber(doc.number) ? await nextReference(tx, prefix) : doc.number;
    return tx
      .update(schema.officialDocuments)
      .set({ number, status: "emis", issuedAt: new Date(), shareToken: doc.shareToken ?? randomBytes(18).toString("base64url"), updatedAt: new Date() })
      .where(eq(schema.officialDocuments.id, doc.id))
      .returning();
  });
  await audit(userId, "official.issue", "official_document", doc.id, { number: updated.number });
  return updated;
}

export const createOfficialDocument = adminAction(PERM, async (user, fd) => {
  const kind = oneOf(fd, "kind", OFFICIAL_KIND_KEYS.map((value) => ({ value })), "proposition_partenariat");
  const db = await getDb();
  const settings = await getSettings();
  const source = str(fd, "source") ?? "";
  const [type, refId] = source.split(":");
  let link: { supplierId?: string; ownerId?: string; customerId?: string } = {};
  let recipient: OfficialRecipient;
  if (type === "fournisseur" && refId) {
    const [s] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, refId));
    if (!s) throw new UserError("Fournisseur introuvable.", { cause: "source" });
    link = { supplierId: s.id };
    recipient = { name: s.contactName ?? s.name, company: s.contactName ? s.name : "", address: [s.address, s.city].filter(Boolean).join(", "), rccm: s.rccm ?? "", ninea: s.ninea ?? "", phone: s.phone ?? "", email: s.email ?? "" };
  } else if (type === "proprietaire" && refId) {
    const [o] = await db.select().from(schema.owners).where(eq(schema.owners.id, refId));
    if (!o) throw new UserError("Propriétaire introuvable.", { cause: "source" });
    link = { ownerId: o.id };
    recipient = { name: o.fullName, company: o.companyName ?? "", address: [o.address, o.city].filter(Boolean).join(", "), phone: o.phone ?? "", email: o.email ?? "" };
  } else if (type === "client" && refId) {
    const [c] = await db.select().from(schema.customers).where(eq(schema.customers.id, refId));
    if (!c) throw new UserError("Client introuvable.", { cause: "source" });
    link = { customerId: c.id };
    recipient = { name: c.fullName, company: c.companyName ?? "", address: [c.address, c.city].filter(Boolean).join(", "), phone: c.phone ?? "", email: c.email ?? "" };
  } else {
    recipient = readRecipient(fd);
  }
  const civility = str(fd, "civility") ?? "Madame, Monsieur";
  const content = buildTemplate(kind, {
    partner: recipient.company || recipient.name,
    contact: civility === "Madame, Monsieur" ? civility : `${civility} ${recipient.name}`,
    issuer: settings.company.legalName || "SENTRAJET PREMIUM",
    vehicles: str(fd, "vehicles") ?? "le véhicule objet de la présente proposition",
    zone: str(fd, "zone") ?? "Dakar et ses environs",
    history: str(fd, "history") ?? "",
  });
  const [row] = await db
    .insert(schema.officialDocuments)
    .values({
      number: draftNumber(),
      kind,
      ...link,
      recipient,
      content,
      documentDate: new Date().toISOString().slice(0, 10),
      place: settings.company.city || null,
      createdBy: user.id,
    })
    .returning({ id: schema.officialDocuments.id });
  await audit(user.id, "official.create", "official_document", row.id, { kind });
  redirect(`/admin/documents/${row.id}`);
});

export const saveOfficialDocument = adminAction(PERM, async (user, fd) => {
  const doc = await load(req(fd, "id", "Le document"));
  if (!EDITABLE.includes(doc.status)) throw new UserError("Ce document est clos : dupliquez-le pour en préparer une nouvelle version.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(fd.get("content") ?? "{}"));
  } catch {
    throw new UserError("Le contenu du document est illisible. Rechargez la page.");
  }
  const content = sanitizeContent(parsed);
  const documentDate = str(fd, "documentDate");
  if (!documentDate || !/^\d{4}-\d{2}-\d{2}$/.test(documentDate)) throw new UserError("Indiquez la date du document.", { cause: "documentDate" });
  const db = await getDb();
  await db
    .update(schema.officialDocuments)
    .set({ content, recipient: readRecipient(fd), documentDate, place: str(fd, "place"), notes: str(fd, "notes"), updatedAt: new Date() })
    .where(eq(schema.officialDocuments.id, doc.id));
  await audit(user.id, "official.update", "official_document", doc.id);
  revalidatePath(`/admin/documents/${doc.id}`);
  return { ok: true, message: doc.status === "brouillon" ? "Brouillon enregistré." : "Document mis à jour. Renvoyez-le au destinataire si nécessaire." };
});

export const setOfficialStatus = buttonAction(PERM, async (user, fd) => {
  const doc = await load(String(fd.get("id") ?? ""));
  const status = String(fd.get("status") ?? "");
  const db = await getDb();
  if (status === "emis") {
    if (doc.status !== "brouillon") throw new UserError("Ce document est déjà émis.");
    const issued = await issue(doc, user.id);
    revalidatePath(`/admin/documents/${doc.id}`);
    return { ok: true, message: `Document émis sous le numéro ${issued.number}.` };
  }
  const allowed: Record<string, string[]> = {
    accepte: ["emis", "envoye"],
    refuse: ["emis", "envoye"],
    annule: ["brouillon", "emis", "envoye"],
    envoye: ["accepte", "refuse"],
  };
  if (!allowed[status]?.includes(doc.status)) throw new UserError("Ce changement de statut n'est pas possible.");
  await db.update(schema.officialDocuments).set({ status, updatedAt: new Date() }).where(eq(schema.officialDocuments.id, doc.id));
  await audit(user.id, "official.status", "official_document", doc.id, { from: doc.status, to: status });
  revalidatePath(`/admin/documents/${doc.id}`);
  revalidatePath("/admin/documents");
  const labels: Record<string, string> = { accepte: "Document marqué comme accepté.", refuse: "Document marqué comme refusé.", annule: "Document annulé.", envoye: "Décision annulée : le document est de nouveau en attente de réponse." };
  return { ok: true, message: labels[status] };
});

export const emailOfficialDocument = buttonAction(PERM, async (user, fd) => {
  let doc = await load(String(fd.get("id") ?? ""));
  if (!EDITABLE.includes(doc.status)) throw new UserError("Ce document ne peut plus être envoyé.");
  const to = (str(fd, "to") ?? doc.recipient.email ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new UserError("Indiquez une adresse e-mail valide pour le destinataire.");
  doc = await issue(doc, user.id);
  const title = doc.content.title || OFFICIAL_KINDS[doc.kind as OfficialKind].label;
  const sent = await queueEmail(
    to,
    `${title} ${doc.number} — SENTRAJET PREMIUM`,
    emailLayout(`${title} ${doc.number}`, [
      `Bonjour ${doc.recipient.name},`,
      doc.content.object ? `Objet : ${doc.content.object}` : "",
      "Vous trouverez notre document en suivant le lien ci-dessous (PDF à consulter ou à télécharger).",
      "Nous restons à votre disposition pour en échanger.",
    ].filter(Boolean), { label: "Ouvrir le document (PDF)", url: officialShareUrl(doc.shareToken!) }),
  );
  const db = await getDb();
  if (sent === "envoye") await db.update(schema.officialDocuments).set({ status: "envoye", sentAt: new Date(), updatedAt: new Date() }).where(eq(schema.officialDocuments.id, doc.id));
  await audit(user.id, "official.email", "official_document", doc.id, { to, outcome: sent });
  revalidatePath(`/admin/documents/${doc.id}`);
  return { ok: true, message: emailOutcomeText(sent, `Document envoyé par e-mail à ${to}.`) };
});

export const duplicateOfficialDocument = buttonAction(PERM, async (user, fd) => {
  const doc = await load(String(fd.get("id") ?? ""));
  const db = await getDb();
  const [row] = await db
    .insert(schema.officialDocuments)
    .values({
      number: draftNumber(),
      kind: doc.kind,
      supplierId: doc.supplierId,
      ownerId: doc.ownerId,
      customerId: doc.customerId,
      recipient: doc.recipient,
      content: doc.content,
      documentDate: new Date().toISOString().slice(0, 10),
      place: doc.place,
      notes: doc.notes,
      createdBy: user.id,
    })
    .returning({ id: schema.officialDocuments.id });
  await audit(user.id, "official.duplicate", "official_document", row.id, { from: doc.id });
  redirect(`/admin/documents/${row.id}`);
});

/** Rattache le document au véhicule concerné (proposition de mise à disposition, cotation…). */
export const linkOfficialVehicle = adminAction(PERM, async (user, fd) => {
  const doc = await load(req(fd, "id", "Le document"));
  const vehicleId = str(fd, "vehicleId");
  const db = await getDb();
  await db.update(schema.officialDocuments).set({ vehicleId, updatedAt: new Date() }).where(eq(schema.officialDocuments.id, doc.id));
  await audit(user.id, "official.link_vehicle", "official_document", doc.id, { vehicleId });
  revalidatePath(`/admin/documents/${doc.id}`);
  if (vehicleId) revalidatePath(`/admin/vehicules/${vehicleId}`);
  return { ok: true, message: vehicleId ? "Véhicule rattaché." : "Véhicule retiré." };
});

export const deleteOfficialDocument = buttonAction(PERM, async (user, fd) => {
  const doc = await load(String(fd.get("id") ?? ""));
  if (doc.status !== "brouillon") throw new UserError("Seul un brouillon peut être supprimé ; annulez plutôt le document émis.");
  const db = await getDb();
  await db.delete(schema.officialDocuments).where(eq(schema.officialDocuments.id, doc.id));
  await audit(user.id, "official.delete", "official_document", doc.id, { number: doc.number });
  revalidatePath("/admin/documents");
  redirect("/admin/documents");
});
