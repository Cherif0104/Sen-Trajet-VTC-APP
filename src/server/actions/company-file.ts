"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit } from "../core";
import { storeFile, validateFile } from "../files";
import { getSettings } from "../settings";
import { adminAction, bool, buttonAction, oneOf, req, str, UserError } from "../admin/util";
import { newShareToken } from "../company-file";
import { BANK_FIELDS, COMPANY_FILE_CATEGORIES, SHARE_DURATIONS } from "@/lib/company-file";
import type { CompanyBank } from "@/lib/site-content";

const refresh = () => revalidatePath("/admin/entreprise");

export const saveCompanyFileSettings = adminAction("settings.manage", async (user, fd) => {
  const current = (await getSettings()).companyFile;
  const bank = Object.fromEntries(BANK_FIELDS.map((f) => [f.key, (str(fd, f.key) ?? "").slice(0, 120)])) as CompanyBank;
  const value = {
    presentation: (str(fd, "presentation") ?? "").slice(0, 2000),
    activities: (str(fd, "activities") ?? "").slice(0, 3000),
    foundedOn: (str(fd, "foundedOn") ?? "").slice(0, 60),
    bank,
  };
  const db = await getDb();
  await db
    .insert(schema.settings)
    .values({ key: "companyFile", value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
  const bankChanged = JSON.stringify(current.bank) !== JSON.stringify(bank);
  await audit(user.id, "company_file.update", "settings", "companyFile", { bankChanged });
  refresh();
  return { ok: true, message: "Dossier entreprise enregistré." };
});

export const uploadCompanyFile = adminAction("settings.manage", async (user, fd) => {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw new UserError("Choisissez un fichier.", { cause: "file" });
  const invalid = validateFile(file);
  if (invalid) throw new UserError(invalid, { cause: "file" });
  const category = oneOf(fd, "category", COMPANY_FILE_CATEGORIES, "autre");
  const label = str(fd, "label")?.slice(0, 160) || COMPANY_FILE_CATEGORIES.find((c) => c.value === category)!.label;
  const db = await getDb();
  await db.transaction(async (tx) => {
    const fileId = await storeFile(tx, file, { entityType: "company_file", uploadedBy: user.id });
    const [row] = await tx.insert(schema.companyFiles).values({ fileId, label, category, isShared: bool(fd, "isShared"), uploadedBy: user.id }).returning({ id: schema.companyFiles.id });
    await tx.update(schema.files).set({ entityId: row.id }).where(eq(schema.files.id, fileId));
  });
  await audit(user.id, "company_file.upload", "company_file", null, { label, category });
  refresh();
  return { ok: true, message: "Document ajouté au dossier." };
});

export const toggleCompanyFile = buttonAction("settings.manage", async (user, fd) => {
  const id = String(fd.get("id"));
  const db = await getDb();
  const [f] = await db.select().from(schema.companyFiles).where(eq(schema.companyFiles.id, id));
  if (!f) return { ok: false, message: "Document introuvable." };
  await db.update(schema.companyFiles).set({ isShared: !f.isShared }).where(eq(schema.companyFiles.id, id));
  await audit(user.id, "company_file.toggle", "company_file", id, { isShared: !f.isShared });
  refresh();
  return { ok: true, message: f.isShared ? "Document retiré des liens de partage." : "Document visible sur les liens de partage." };
});

export const deleteCompanyFile = buttonAction("settings.manage", async (user, fd) => {
  const id = String(fd.get("id"));
  const db = await getDb();
  const [f] = await db.select().from(schema.companyFiles).where(eq(schema.companyFiles.id, id));
  if (!f) return { ok: false, message: "Document introuvable." };
  await db.delete(schema.files).where(eq(schema.files.id, f.fileId));
  await audit(user.id, "company_file.delete", "company_file", id, { label: f.label });
  refresh();
  return { ok: true, message: "Document supprimé." };
});

export const createCompanyShareLink = adminAction("settings.manage", async (user, fd) => {
  const recipient = req(fd, "recipient", "Le destinataire").slice(0, 160);
  const days = Number(oneOf(fd, "days", SHARE_DURATIONS, "30"));
  const db = await getDb();
  const [link] = await db
    .insert(schema.companyShareLinks)
    .values({ token: newShareToken(), recipient, includeBank: bool(fd, "includeBank"), expiresAt: new Date(Date.now() + days * 86_400_000), createdBy: user.id })
    .returning({ id: schema.companyShareLinks.id });
  await audit(user.id, "company_share.create", "company_share_link", link.id, { recipient, days, includeBank: bool(fd, "includeBank") });
  refresh();
  return { ok: true, message: `Lien créé pour ${recipient}, valable ${days} jours. Copiez-le ou envoyez-le par WhatsApp ci-dessous.` };
});

export const revokeCompanyShareLink = buttonAction("settings.manage", async (user, fd) => {
  const id = String(fd.get("id"));
  const db = await getDb();
  await db.update(schema.companyShareLinks).set({ revokedAt: new Date() }).where(eq(schema.companyShareLinks.id, id));
  await audit(user.id, "company_share.revoke", "company_share_link", id);
  refresh();
  return { ok: true, message: "Lien révoqué : il ne donne plus accès au dossier." };
});
