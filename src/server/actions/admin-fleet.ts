"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { autoSpaceAccess } from "../access";
import { getDb, schema } from "../db";
import { audit, notifyStaff } from "../core";
import { can } from "@/lib/permissions";
import { BODY_TYPES, COMFORT_LEVELS, DRIVETRAINS, FEATURE_GROUPS, PRICE_INCLUDE_ITEMS, UNAVAILABILITY_REASONS, VEHICLE_VIEWS, missingIncludes, videoEmbed, type PriceIncludes } from "@/lib/catalog";
import { SERVICES } from "@/lib/domain";
import { fileUrl, storeFile, validateFile } from "../files";
import { adminAction, bool, buttonAction, dateOrNull, int, oneOf, req, str, UserError } from "../admin/util";
import {
  CONTRACT_FOR_OWNERSHIP,
  VEHICLE_CONDITIONS,
  contractTypeLabel,
  VEHICLE_OWNERSHIP,
  COMMERCIAL_STATUSES,
  DRIVER_STATUSES,
  FUELS,
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPES,
  PAYMENT_METHODS,
  PUBLICATION_STATUSES,
  maintenanceTypeLabel,
  TECHNICAL_STATUSES,
  TRANSMISSIONS,
  WITH_DRIVER,
} from "@/lib/domain";
import { slugify } from "@/lib/format";
import { assertPeriodOpen } from "../accounting";

const revalidateCatalog = () => {
  revalidatePath("/vehicules", "layout");
  revalidatePath("/");
};

async function uniqueSlug(table: typeof schema.vehicles | typeof schema.categories | typeof schema.features, base: string, exceptId?: string | null) {
  const db = await getDb();
  const root = slugify(base) || "element";
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const rows = await db
      .select({ id: table.id })
      .from(table)
      .where(exceptId ? and(eq(table.slug, candidate), ne(table.id, exceptId)) : eq(table.slug, candidate))
      .limit(1);
    if (rows.length === 0) return candidate;
  }
  return `${root}-${Date.now()}`;
}

/* ───────── Véhicules ───────── */

export const saveVehicle = adminAction("vehicles.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const brand = req(fd, "brand", "La marque");
  const model = req(fd, "model", "Le modèle");
  const priceDay = int(fd, "priceDay");
  const priceWeek = int(fd, "priceWeek");
  const priceMonth = int(fd, "priceMonth");
  const priceHour = int(fd, "priceHour");
  const priceHalfDay = int(fd, "priceHalfDay");
  const priceTrip = int(fd, "priceTrip");
  const pricesValidated = bool(fd, "pricesValidated");
  for (const [k, v] of Object.entries({ priceDay, priceWeek, priceMonth, priceHour, priceHalfDay, priceTrip }))
    if (v !== null && (v < 0 || v > 100_000_000)) throw new UserError("Montant invalide.", { cause: k });
  if (pricesValidated && [priceDay, priceWeek, priceMonth, priceHour, priceHalfDay, priceTrip].every((p) => p === null))
    throw new UserError("Renseignez au moins un tarif avant de le marquer comme validé.", { cause: "pricesValidated" });
  const priceIncludes: PriceIncludes = {};
  for (const it of PRICE_INCLUDE_ITEMS) {
    const val = str(fd, `inc_${it.value}`);
    if (val === "inclus" || val === "exclu") priceIncludes[it.value] = val;
  }
  priceIncludes.chauffeur = "inclus";
  if (pricesValidated && missingIncludes(priceIncludes).length)
    throw new UserError(`Précisez ce que couvre le tarif : ${missingIncludes(priceIncludes).map((i) => i.label.charAt(0).toLowerCase() + i.label.slice(1)).join(", ")}.`, { cause: "pricesValidated" });
  const depositPct = int(fd, "depositPct");
  if (depositPct !== null && (depositPct < 0 || depositPct > 100)) throw new UserError("Acompte entre 0 et 100 %.", { cause: "depositPct" });
  const videos = (str(fd, "videos") ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((line) => {
      const [url, ...title] = line.split(/\s+/);
      if (!videoEmbed(url)) throw new UserError(`Vidéo non reconnue : ${url}. Utilisez un lien YouTube, Vimeo ou un fichier MP4 en https.`, { cause: "videos" });
      return { url, title: title.join(" ") || null };
    });
  const serviceTypes = fd.getAll("serviceTypes").map(String).filter((x) => SERVICES.some((sv) => sv.value === x));
  const optNum = (key: string, max: number) => {
    const n = int(fd, key);
    if (n !== null && (n < 0 || n > max)) throw new UserError("Valeur invalide.", { cause: key });
    return n;
  };
  const cargo = str(fd, "cargoVolumeM3");
  const cargoVolumeM3 = cargo ? Number(cargo.replace(",", ".")) : null;
  if (cargoVolumeM3 !== null && (!Number.isFinite(cargoVolumeM3) || cargoVolumeM3 < 0 || cargoVolumeM3 > 200)) throw new UserError("Volume invalide.", { cause: "cargoVolumeM3" });
  let publicationStatus = oneOf(fd, "publicationStatus", PUBLICATION_STATUSES, "brouillon");
  // Seule la direction met un véhicule en ligne : les autres le soumettent à validation.
  let submitted = false;
  if (publicationStatus === "publie" && !can(user.role, "vehicles.publish")) {
    const [cur] = id ? await db.select({ p: schema.vehicles.publicationStatus }).from(schema.vehicles).where(eq(schema.vehicles.id, id)) : [];
    if (cur?.p !== "publie") {
      publicationStatus = "a_valider";
      submitted = true;
    }
  }
  const year = int(fd, "year");
  if (year !== null && (year < 1980 || year > new Date().getFullYear() + 1)) throw new UserError("Année invalide.", { cause: "year" });
  const customFeatures = (str(fd, "customFeatures") ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
  const featureIds = fd.getAll("features").map(String).filter((v) => /^[0-9a-f-]{36}$/.test(v));
  const ownership = oneOf(fd, "ownership", VEHICLE_OWNERSHIP, "propre");
  const ownerId = ownership === "proprietaire_partenaire" ? str(fd, "ownerId") : null;
  const supplierId = ownership === "location_fournisseur" ? str(fd, "supplierId") : null;
  if (ownership === "proprietaire_partenaire" && !ownerId) throw new UserError("Choisissez le propriétaire partenaire.", { cause: "ownerId" });
  if (ownership === "location_fournisseur" && !supplierId) throw new UserError("Choisissez le loueur.", { cause: "supplierId" });
  const [before] = id ? await db.select({ publicationStatus: schema.vehicles.publicationStatus }).from(schema.vehicles).where(eq(schema.vehicles.id, id)) : [];
  if (publicationStatus === "publie" && before?.publicationStatus !== "publie") {
    const linked = id
      ? await db.$count(schema.contracts, and(eq(schema.contracts.vehicleId, id), inArray(schema.contracts.status, ["signe", "actif"]), eq(schema.contracts.type, CONTRACT_FOR_OWNERSHIP[ownership])))
      : 0;
    if (!linked)
      throw new UserError(
        `Avant publication, rattachez ce véhicule à un contrat signé ou actif de type « ${contractTypeLabel(CONTRACT_FOR_OWNERSHIP[ownership])} ».`,
        { cause: "publicationStatus" },
      );
  }
  const data = {
    brand,
    model,
    version: str(fd, "version"),
    categoryId: str(fd, "categoryId"),
    ownerId,
    year,
    transmission: str(fd, "transmission") ? oneOf(fd, "transmission", TRANSMISSIONS) : null,
    fuel: str(fd, "fuel") ? oneOf(fd, "fuel", FUELS) : null,
    seats: int(fd, "seats"),
    doors: int(fd, "doors"),
    luggage: str(fd, "luggage"),
    color: str(fd, "color"),
    plate: str(fd, "plate"),
    mileage: int(fd, "mileage"),
    ownership,
    supplierId,
    condition: str(fd, "condition") ? oneOf(fd, "condition", VEHICLE_CONDITIONS) : null,
    conditionNotes: str(fd, "conditionNotes"),
    vin: str(fd, "vin"),
    firstRegistrationDate: dateOrNull(fd, "firstRegistrationDate"),
    inspectionExpiresAt: dateOrNull(fd, "inspectionExpiresAt"),
    insuranceExpiresAt: dateOrNull(fd, "insuranceExpiresAt"),
    hasGps: bool(fd, "hasGps"),
    shortDescription: str(fd, "shortDescription"),
    description: str(fd, "description"),
    usages: str(fd, "usages"),
    priceDay,
    priceWeek,
    priceMonth,
    pricesValidated,
    withDriver: oneOf(fd, "withDriver", WITH_DRIVER, "sur_demande"),
    commercialStatus: oneOf(fd, "commercialStatus", COMMERCIAL_STATUSES, "sur_demande"),
    technicalStatus: oneOf(fd, "technicalStatus", TECHNICAL_STATUSES, "operationnel"),
    publicationStatus,
    featured: bool(fd, "featured"),
    customFeatures,
    circulationYear: optNum("circulationYear", 2100),
    bodyType: str(fd, "bodyType") ? oneOf(fd, "bodyType", BODY_TYPES) : null,
    engine: str(fd, "engine"),
    drivetrain: str(fd, "drivetrain") ? oneOf(fd, "drivetrain", DRIVETRAINS) : null,
    interiorColor: str(fd, "interiorColor"),
    driversCount: optNum("driversCount", 4) ?? 1,
    luggageCount: optNum("luggageCount", 200),
    trunkCapacity: str(fd, "trunkCapacity"),
    payloadKg: optNum("payloadKg", 100_000),
    cargoVolumeM3,
    lengthMm: optNum("lengthMm", 30_000),
    widthMm: optNum("widthMm", 5_000),
    heightMm: optNum("heightMm", 6_000),
    weightKg: optNum("weightKg", 100_000),
    comfortLevel: str(fd, "comfortLevel") ? oneOf(fd, "comfortLevel", COMFORT_LEVELS) : null,
    serviceTypes,
    videos,
    priceHour,
    priceHalfDay,
    priceTrip,
    pricesHidden: bool(fd, "pricesHidden"),
    minDuration: str(fd, "minDuration"),
    includedKm: optNum("includedKm", 100_000),
    extraKmPrice: optNum("extraKmPrice", 1_000_000),
    overageTerms: str(fd, "overageTerms"),
    bookingTerms: str(fd, "bookingTerms"),
    depositPct,
    extraFees: str(fd, "extraFees"),
    priceIncludes,
    availableFrom: dateOrNull(fd, "availableFrom"),
    updatedAt: new Date(),
  };
  const vehicleId = await db.transaction(async (tx) => {
    let vid = id;
    if (id) {
      await tx.update(schema.vehicles).set(data).where(eq(schema.vehicles.id, id));
    } else {
      const slug = await uniqueSlug(schema.vehicles, `${brand} ${model} ${data.version ?? ""}`);
      const [row] = await tx.insert(schema.vehicles).values({ ...data, slug }).returning({ id: schema.vehicles.id });
      vid = row.id;
    }
    await tx.delete(schema.vehicleFeatures).where(eq(schema.vehicleFeatures.vehicleId, vid!));
    if (featureIds.length) await tx.insert(schema.vehicleFeatures).values(featureIds.map((featureId) => ({ vehicleId: vid!, featureId })));
    return vid!;
  });
  await audit(user.id, id ? "vehicle.update" : "vehicle.create", "vehicle", vehicleId, { publicationStatus, pricesValidated });
  if (submitted) await notifyStaff(db, "vehicles.publish", `Véhicule à valider : ${brand} ${model}`, "Vérifiez la fiche avant sa mise en ligne.", `/admin/vehicules/${vehicleId}`);
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${vehicleId}`);
  if (!id) return { ok: true, message: submitted ? "Véhicule créé et soumis à validation. Ajoutez maintenant ses photos." : "Véhicule créé. Ajoutez maintenant ses photos.", redirectTo: `/admin/vehicules/${vehicleId}` };
  if (submitted) return { ok: true, message: "Fiche enregistrée et soumise à la direction pour validation avant mise en ligne." };
});

/** Légende, type de vue et nature (photo réelle ou illustration) d'une photo. */
export const updateVehicleImage = adminAction("vehicles.manage", async (user, fd) => {
  const db = await getDb();
  const imageId = req(fd, "imageId", "La photo");
  const [img] = await db.select().from(schema.vehicleImages).where(eq(schema.vehicleImages.id, imageId)).limit(1);
  if (!img) throw new UserError("Photo introuvable.");
  await db
    .update(schema.vehicleImages)
    .set({
      caption: str(fd, "caption")?.slice(0, 160) ?? null,
      view: str(fd, "view") ? oneOf(fd, "view", VEHICLE_VIEWS) : null,
      isIllustration: bool(fd, "isIllustration"),
      alt: str(fd, "alt")?.slice(0, 160) ?? img.alt,
    })
    .where(eq(schema.vehicleImages.id, imageId));
  await audit(user.id, "vehicle.image_update", "vehicle", img.vehicleId);
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${img.vehicleId}`);
  return { ok: true, message: "Photo mise à jour." };
});

export const moveVehicleImage = buttonAction("vehicles.manage", async (user, fd) => {
  const db = await getDb();
  const imageId = String(fd.get("imageId"));
  const dir = fd.get("dir") === "up" ? -1 : 1;
  const [img] = await db.select().from(schema.vehicleImages).where(eq(schema.vehicleImages.id, imageId)).limit(1);
  if (!img) throw new UserError("Photo introuvable.");
  const list = await db.select({ id: schema.vehicleImages.id }).from(schema.vehicleImages).where(eq(schema.vehicleImages.vehicleId, img.vehicleId)).orderBy(schema.vehicleImages.sortOrder, schema.vehicleImages.createdAt);
  const i = list.findIndex((x) => x.id === imageId);
  const j = i + dir;
  if (j < 0 || j >= list.length) return { ok: true, message: "Déjà en bout de liste." };
  [list[i], list[j]] = [list[j], list[i]];
  await db.transaction(async (tx) => {
    for (const [k, x] of list.entries()) await tx.update(schema.vehicleImages).set({ sortOrder: k + 1 }).where(eq(schema.vehicleImages.id, x.id));
  });
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${img.vehicleId}`);
  return { ok: true, message: "Ordre mis à jour." };
});

export const saveUnavailability = adminAction("vehicles.manage", async (user, fd) => {
  const db = await getDb();
  const vehicleId = req(fd, "vehicleId", "Le véhicule");
  const startDate = dateOrNull(fd, "startDate");
  const endDate = dateOrNull(fd, "endDate") ?? startDate;
  if (!startDate) throw new UserError("Indiquez la date de début.", { cause: "startDate" });
  if (endDate! < startDate) throw new UserError("La fin doit suivre le début.", { cause: "endDate" });
  const reason = oneOf(fd, "reason", UNAVAILABILITY_REASONS, "autre");
  const customerId = reason === "client_pro" ? str(fd, "customerId") : null;
  if (reason === "client_pro" && !customerId) throw new UserError("Choisissez le client professionnel.", { cause: "customerId" });
  await db.insert(schema.vehicleUnavailability).values({ vehicleId, startDate, endDate: endDate!, reason, customerId, note: str(fd, "note"), createdBy: user.id });
  await audit(user.id, "vehicle.unavailability_add", "vehicle", vehicleId, { startDate, endDate, reason });
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${vehicleId}`);
  return { ok: true, message: "Période d'indisponibilité enregistrée." };
});

export const deleteUnavailability = buttonAction("vehicles.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [row] = await db.delete(schema.vehicleUnavailability).where(eq(schema.vehicleUnavailability.id, id)).returning();
  if (!row) throw new UserError("Période introuvable.");
  await audit(user.id, "vehicle.unavailability_delete", "vehicle", row.vehicleId);
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${row.vehicleId}`);
  return { ok: true, message: "Période supprimée." };
});

/** Mise en ligne par la direction d'un véhicule soumis à validation. */
export const approveVehiclePublication = buttonAction("vehicles.publish", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [v] = await db.select().from(schema.vehicles).where(eq(schema.vehicles.id, id)).limit(1);
  if (!v) throw new UserError("Véhicule introuvable.");
  const linked = await db.$count(schema.contracts, and(eq(schema.contracts.vehicleId, id), inArray(schema.contracts.status, ["signe", "actif"]), eq(schema.contracts.type, CONTRACT_FOR_OWNERSHIP[v.ownership])));
  if (!linked) throw new UserError(`Avant publication, rattachez ce véhicule à un contrat signé ou actif de type « ${contractTypeLabel(CONTRACT_FOR_OWNERSHIP[v.ownership])} ».`);
  await db.update(schema.vehicles).set({ publicationStatus: "publie", updatedAt: new Date() }).where(eq(schema.vehicles.id, id));
  await audit(user.id, "vehicle.publish_approve", "vehicle", id);
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${id}`);
  return { ok: true, message: "Véhicule validé et publié sur le site." };
});

export const uploadVehicleImages = adminAction("vehicles.manage", async (user, fd) => {
  const db = await getDb();
  const vehicleId = req(fd, "vehicleId", "Le véhicule");
  const files = fd.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) throw new UserError("Sélectionnez au moins une photo.", { cause: "images" });
  if (files.length > 8) throw new UserError("8 photos maximum par envoi.", { cause: "images" });
  for (const f of files) {
    const err = validateFile(f, { imagesOnly: true });
    if (err) throw new UserError(err, { cause: "images" });
  }
  const [v] = await db.select().from(schema.vehicles).where(eq(schema.vehicles.id, vehicleId)).limit(1);
  if (!v) throw new UserError("Véhicule introuvable.");
  const [{ maxOrder }] = await db
    .select({ maxOrder: sql<number>`coalesce(max(${schema.vehicleImages.sortOrder}), 0)::int` })
    .from(schema.vehicleImages)
    .where(eq(schema.vehicleImages.vehicleId, vehicleId));
  await db.transaction(async (tx) => {
    let order = maxOrder;
    let firstUrl: string | null = null;
    for (const f of files) {
      const fid = await storeFile(tx, f, { isPublic: true, entityType: "vehicle", entityId: vehicleId, uploadedBy: user.id });
      const url = fileUrl(fid);
      firstUrl ??= url;
      await tx.insert(schema.vehicleImages).values({ vehicleId, url, alt: `${v.brand} ${v.model}`, sortOrder: ++order });
    }
    if (!v.coverImage && firstUrl) await tx.update(schema.vehicles).set({ coverImage: firstUrl }).where(eq(schema.vehicles.id, vehicleId));
  });
  await audit(user.id, "vehicle.images_add", "vehicle", vehicleId, { count: files.length });
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${vehicleId}`);
  return { ok: true, message: `${files.length} photo(s) ajoutée(s).` };
});

export const setVehicleCover = buttonAction("vehicles.manage", async (user, fd) => {
  const db = await getDb();
  const vehicleId = String(fd.get("vehicleId"));
  const url = String(fd.get("url"));
  const [img] = await db
    .select()
    .from(schema.vehicleImages)
    .where(and(eq(schema.vehicleImages.vehicleId, vehicleId), eq(schema.vehicleImages.url, url)))
    .limit(1);
  const [v] = await db.select({ cover: schema.vehicles.coverImage }).from(schema.vehicles).where(eq(schema.vehicles.id, vehicleId));
  if (!img && v?.cover !== url) throw new UserError("Image introuvable.");
  await db.update(schema.vehicles).set({ coverImage: url, updatedAt: new Date() }).where(eq(schema.vehicles.id, vehicleId));
  await audit(user.id, "vehicle.cover", "vehicle", vehicleId);
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${vehicleId}`);
  return { ok: true, message: "Photo principale mise à jour." };
});

export const deleteVehicleImage = buttonAction("vehicles.manage", async (user, fd) => {
  const db = await getDb();
  const imageId = String(fd.get("imageId"));
  const [img] = await db.select().from(schema.vehicleImages).where(eq(schema.vehicleImages.id, imageId)).limit(1);
  if (!img) throw new UserError("Image introuvable.");
  await db.transaction(async (tx) => {
    await tx.delete(schema.vehicleImages).where(eq(schema.vehicleImages.id, imageId));
    const fileId = img.url.match(/^\/api\/files\/([0-9a-f-]{36})$/)?.[1];
    if (fileId) await tx.delete(schema.files).where(eq(schema.files.id, fileId));
    const [v] = await tx.select({ cover: schema.vehicles.coverImage }).from(schema.vehicles).where(eq(schema.vehicles.id, img.vehicleId));
    if (v?.cover === img.url) {
      const [next] = await tx.select({ url: schema.vehicleImages.url }).from(schema.vehicleImages).where(eq(schema.vehicleImages.vehicleId, img.vehicleId)).limit(1);
      await tx.update(schema.vehicles).set({ coverImage: next?.url ?? null }).where(eq(schema.vehicles.id, img.vehicleId));
    }
  });
  await audit(user.id, "vehicle.image_delete", "vehicle", img.vehicleId);
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${img.vehicleId}`);
  return { ok: true, message: "Photo supprimée." };
});

export const archiveVehicle = buttonAction("vehicles.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  await db.update(schema.vehicles).set({ publicationStatus: "archive", featured: false, updatedAt: new Date() }).where(eq(schema.vehicles.id, id));
  await audit(user.id, "vehicle.archive", "vehicle", id);
  revalidateCatalog();
  revalidatePath(`/admin/vehicules/${id}`);
  return { ok: true, message: "Véhicule archivé et retiré du site." };
});

/* ───────── Catégories & équipements ───────── */

export const saveCategory = adminAction("catalog.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const name = req(fd, "name", "Le nom");
  const data = {
    name,
    description: str(fd, "description"),
    sortOrder: int(fd, "sortOrder") ?? 0,
    isActive: id ? bool(fd, "isActive") : true,
    parentId: str(fd, "parentId"),
  };
  if (data.parentId) {
    if (data.parentId === id) throw new UserError("Une catégorie ne peut pas être sa propre famille.", { cause: "parentId" });
    const [p] = await db.select({ parentId: schema.categories.parentId }).from(schema.categories).where(eq(schema.categories.id, data.parentId));
    if (!p) throw new UserError("Famille introuvable.", { cause: "parentId" });
    if (p.parentId) throw new UserError("Choisissez une famille principale (deux niveaux au plus).", { cause: "parentId" });
    if (id && (await db.$count(schema.categories, eq(schema.categories.parentId, id))) > 0)
      throw new UserError("Cette catégorie a des sous-catégories : elle doit rester une famille.", { cause: "parentId" });
  }
  const image = fd.get("image");
  let imageUrl: string | undefined;
  if (image instanceof File && image.size > 0) {
    const err = validateFile(image, { imagesOnly: true });
    if (err) throw new UserError(err, { cause: "image" });
    imageUrl = fileUrl(await storeFile(db, image, { isPublic: true, entityType: "content", uploadedBy: user.id }));
  }
  if (id) {
    await db.update(schema.categories).set({ ...data, ...(imageUrl ? { image: imageUrl } : {}) }).where(eq(schema.categories.id, id));
  } else {
    await db.insert(schema.categories).values({ ...data, slug: await uniqueSlug(schema.categories, name), image: imageUrl ?? null });
  }
  await audit(user.id, id ? "category.update" : "category.create", "category", id);
  revalidateCatalog();
  revalidatePath("/admin/categories");
  return { ok: true, message: id ? "Catégorie mise à jour." : "Catégorie créée." };
});

export const deleteCategory = buttonAction("catalog.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const used = await db.$count(schema.vehicles, eq(schema.vehicles.categoryId, id));
  if (used > 0) throw new UserError(`Cette catégorie est utilisée par ${used} véhicule(s). Désactivez-la plutôt.`);
  const subs = await db.$count(schema.categories, eq(schema.categories.parentId, id));
  if (subs > 0) throw new UserError(`Cette famille contient ${subs} sous-catégorie(s). Déplacez-les ou supprimez-les d'abord.`);
  await db.delete(schema.categories).where(eq(schema.categories.id, id));
  await audit(user.id, "category.delete", "category", id);
  revalidateCatalog();
  revalidatePath("/admin/categories");
  return { ok: true, message: "Catégorie supprimée." };
});

export const saveFeature = adminAction("catalog.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const name = req(fd, "name", "Le nom");
  const group = oneOf(fd, "group", FEATURE_GROUPS, "confort");
  const icon = str(fd, "icon");
  if (id) await db.update(schema.features).set({ name, group, ...(icon ? { icon } : {}), sortOrder: int(fd, "sortOrder") ?? 0 }).where(eq(schema.features.id, id));
  else await db.insert(schema.features).values({ name, group, icon, slug: await uniqueSlug(schema.features, name), sortOrder: int(fd, "sortOrder") ?? 0 });
  await audit(user.id, id ? "feature.update" : "feature.create", "feature", id);
  revalidateCatalog();
  revalidatePath("/admin/equipements");
  return { ok: true, message: id ? "Équipement mis à jour." : "Équipement ajouté." };
});

export const deleteFeature = buttonAction("catalog.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  await db.delete(schema.features).where(eq(schema.features.id, id));
  await audit(user.id, "feature.delete", "feature", id);
  revalidateCatalog();
  revalidatePath("/admin/equipements");
  return { ok: true, message: "Équipement supprimé." };
});

/* ───────── Maintenance ───────── */

export const saveMaintenance = adminAction("maintenance.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const status = oneOf(fd, "status", MAINTENANCE_STATUSES, "planifie");
  const today = new Date().toISOString().slice(0, 10);
  const supplierId = str(fd, "supplierId");
  let provider = str(fd, "provider");
  if (supplierId && !provider) provider = (await db.select({ name: schema.suppliers.name }).from(schema.suppliers).where(eq(schema.suppliers.id, supplierId)))[0]?.name ?? null;
  const data = {
    vehicleId: req(fd, "vehicleId", "Le véhicule"),
    type: oneOf(fd, "type", MAINTENANCE_TYPES),
    status,
    scheduledDate: dateOrNull(fd, "scheduledDate"),
    dueMileage: int(fd, "dueMileage"),
    completedDate: dateOrNull(fd, "completedDate") ?? (status === "termine" ? today : null),
    cost: int(fd, "cost"),
    provider,
    supplierId,
    notes: str(fd, "notes"),
  };
  if (!data.scheduledDate && data.dueMileage === null) throw new UserError("Indiquez une date prévue ou un kilométrage d'échéance.", { cause: "scheduledDate" });
  if (data.cost !== null && data.cost < 0) throw new UserError("Coût invalide.", { cause: "cost" });
  const before = id ? (await db.select().from(schema.maintenance).where(eq(schema.maintenance.id, id)))[0] : undefined;
  if (id && !before) throw new UserError("Intervention introuvable.");
  const recordExpense = status === "termine" && !!data.cost && data.cost > 0 && bool(fd, "recordExpense");
  if (recordExpense && !before?.expenseId) await assertPeriodOpen(db, data.completedDate!);
  const label = `${maintenanceTypeLabel(data.type)}${data.provider ? ` — ${data.provider}` : ""}`;

  const result = await db.transaction(async (tx) => {
    const mid = id ?? (await tx.insert(schema.maintenance).values(data).returning({ id: schema.maintenance.id }))[0].id;
    let unavailabilityId = before?.unavailabilityId ?? null;
    let expenseId = before?.expenseId ?? null;
    // Planning : l'intervention en cours bloque le véhicule ; terminée ou annulée, le blocage s'arrête.
    if (status === "en_cours") {
      const start = data.scheduledDate && data.scheduledDate <= today ? data.scheduledDate : today;
      const end = new Date(Date.parse(start) + 7 * 86_400_000).toISOString().slice(0, 10);
      if (unavailabilityId) await tx.update(schema.vehicleUnavailability).set({ vehicleId: data.vehicleId }).where(eq(schema.vehicleUnavailability.id, unavailabilityId));
      else
        unavailabilityId = (
          await tx
            .insert(schema.vehicleUnavailability)
            .values({ vehicleId: data.vehicleId, startDate: start, endDate: end, reason: "maintenance", note: `${label} (fin à confirmer)`, createdBy: user.id })
            .returning({ id: schema.vehicleUnavailability.id })
        )[0].id;
    } else if (unavailabilityId) {
      if (status === "termine") await tx.update(schema.vehicleUnavailability).set({ endDate: data.completedDate!, note: label }).where(eq(schema.vehicleUnavailability.id, unavailabilityId));
      else {
        await tx.delete(schema.vehicleUnavailability).where(eq(schema.vehicleUnavailability.id, unavailabilityId));
        unavailabilityId = null;
      }
    }
    // Comptabilité : le coût d'une intervention terminée devient une dépense « entretien » du véhicule,
    // à justifier par la facture du garage.
    let expenseNote: string | null = null;
    if (recordExpense && !expenseId) {
      expenseId = (
        await tx
          .insert(schema.expenses)
          .values({
            category: "entretien",
            vehicleId: data.vehicleId,
            supplierId: data.supplierId,
            supplier: data.provider,
            label,
            amountHt: data.cost!,
            taxAmount: 0,
            amountTtc: data.cost!,
            spentAt: data.completedDate!,
            paidBy: user.fullName,
            paymentMethod: oneOf(fd, "paymentMethod", PAYMENT_METHODS, "especes"),
            status: "sans_justificatif",
            notes: "Créée depuis la maintenance : joignez la facture du garage depuis Finances pour régulariser.",
            createdBy: user.id,
          })
          .returning({ id: schema.expenses.id })
      )[0].id;
      expenseNote = "created";
    } else if (expenseId && data.cost && before?.cost !== data.cost) {
      const [e] = await tx.select({ status: schema.expenses.status, spentAt: schema.expenses.spentAt }).from(schema.expenses).where(eq(schema.expenses.id, expenseId));
      if (e && e.status !== "validee") {
        await assertPeriodOpen(tx, e.spentAt);
        await tx.update(schema.expenses).set({ amountHt: data.cost, taxAmount: 0, amountTtc: data.cost }).where(eq(schema.expenses.id, expenseId));
      } else if (e) expenseNote = "locked";
    }
    await tx.update(schema.maintenance).set({ ...data, unavailabilityId, expenseId }).where(eq(schema.maintenance.id, mid));
    if (bool(fd, "updateVehicleStatus")) {
      if (status === "en_cours") await tx.update(schema.vehicles).set({ technicalStatus: "en_maintenance", updatedAt: new Date() }).where(eq(schema.vehicles.id, data.vehicleId));
      else if (status === "termine") {
        const stillOpen = await tx.$count(schema.maintenance, and(eq(schema.maintenance.vehicleId, data.vehicleId), eq(schema.maintenance.status, "en_cours"), ne(schema.maintenance.id, mid)));
        if (stillOpen === 0) await tx.update(schema.vehicles).set({ technicalStatus: "operationnel", updatedAt: new Date() }).where(eq(schema.vehicles.id, data.vehicleId));
      }
    }
    return { mid, expenseNote };
  });
  await audit(user.id, id ? "maintenance.update" : "maintenance.create", "maintenance", result.mid, { status, cost: data.cost, expense: result.expenseNote });
  revalidatePath("/admin/maintenance");
  revalidatePath(`/admin/vehicules/${data.vehicleId}`);
  revalidatePath("/admin/finances");
  revalidatePath("/admin/comptabilite");
  revalidateCatalog();
  if (result.expenseNote === "created") return { ok: true, message: "Intervention enregistrée. Son coût est passé en dépense « entretien », à justifier par la facture du garage." };
  if (result.expenseNote === "locked") return { ok: true, message: "Intervention enregistrée. La dépense liée est déjà validée : corrigez son montant depuis Finances." };
  return { ok: true, message: "Intervention enregistrée." };
});

export const deleteMaintenance = buttonAction("maintenance.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [m] = await db.select().from(schema.maintenance).where(eq(schema.maintenance.id, id));
  if (!m) return { ok: false, message: "Intervention introuvable." };
  await db.transaction(async (tx) => {
    await tx.delete(schema.maintenance).where(eq(schema.maintenance.id, id));
    if (m.unavailabilityId && m.status !== "termine") await tx.delete(schema.vehicleUnavailability).where(eq(schema.vehicleUnavailability.id, m.unavailabilityId));
  });
  await audit(user.id, "maintenance.delete", "maintenance", id);
  revalidatePath("/admin/maintenance");
  revalidatePath(`/admin/vehicules/${m.vehicleId}`);
  revalidateCatalog();
  return { ok: true, message: m.expenseId ? "Intervention supprimée. La dépense liée reste en Finances." : "Intervention supprimée." };
});

/* ───────── Chauffeurs ───────── */

export const saveDriver = adminAction("drivers.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const email = str(fd, "email")?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("E-mail invalide.", { cause: "email" });
  let userId: string | null = null;
  if (email) {
    const [u] = await db.select({ id: schema.users.id, role: schema.users.role }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
    if (u && u.role === "chauffeur") userId = u.id;
  }
  const data = {
    fullName: req(fd, "fullName", "Le nom"),
    phone: str(fd, "phone"),
    email,
    licenseNumber: str(fd, "licenseNumber"),
    licenseExpiry: dateOrNull(fd, "licenseExpiry"),
    languages: str(fd, "languages"),
    status: oneOf(fd, "status", DRIVER_STATUSES, "actif"),
    notes: str(fd, "notes"),
    userId,
    updatedAt: new Date(),
  };
  if (userId) {
    const clash = await db
      .select({ id: schema.drivers.id })
      .from(schema.drivers)
      .where(id ? and(eq(schema.drivers.userId, userId), ne(schema.drivers.id, id)) : eq(schema.drivers.userId, userId))
      .limit(1);
    if (clash.length) throw new UserError("Ce compte chauffeur est déjà rattaché à une autre fiche.", { cause: "email" });
  }
  let did = id;
  if (id) await db.update(schema.drivers).set(data).where(eq(schema.drivers.id, id));
  else did = (await db.insert(schema.drivers).values(data).returning({ id: schema.drivers.id }))[0].id;
  await audit(user.id, id ? "driver.update" : "driver.create", "driver", did);
  const access = !id && !userId ? await autoSpaceAccess("chauffeur", did!, user.id) : null;
  revalidatePath("/admin/chauffeurs");
  return {
    ok: true,
    message: access ? "Chauffeur créé, avec son accès à l'espace chauffeur." : "Fiche chauffeur enregistrée.",
    redirectTo: id ? undefined : `/admin/chauffeurs/${did}`,
  };
});
