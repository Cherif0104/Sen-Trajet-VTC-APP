"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit, nextReference } from "../core";
import { adminAction, int, oneOf, req, str, UserError } from "../admin/util";
import { storeFile, validateFile } from "../files";
import { assertOpen, missionForActor } from "../missions";
import { assertPeriodOpen } from "../accounting";
import { PARCEL_PAYMENT_STATUSES, PARCEL_STATUSES, PAYMENT_METHODS } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { townOf } from "@/lib/senegal-towns";
import { normalizePhone } from "@/lib/request-parser";

const phone = (fd: FormData, key: string, label: string, required: boolean) => {
  const raw = str(fd, key);
  if (!raw) {
    if (required) throw new UserError(`${label} : numéro obligatoire.`, { cause: key });
    return null;
  }
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.replace(/\D/g, "").length < 7) throw new UserError(`${label} : numéro invalide.`, { cause: key });
  return normalizePhone(digits);
};

const photoOf = (fd: FormData, key: string) => {
  const raw = fd.get(key);
  const file = raw instanceof File && raw.size > 0 ? raw : null;
  const err = validateFile(file, { imagesOnly: true });
  if (err) throw new UserError(err, { cause: key });
  return file;
};

function refresh(missionId: string) {
  revalidatePath(`/admin/missions/${missionId}`);
  revalidatePath(`/chauffeur/missions/${missionId}`);
  revalidatePath(`/chauffeur/route/${missionId}`);
  revalidatePath("/admin/colis");
}

/**
 * Enregistrement rapide d'un colis sur un départ : téléphones obligatoires, noms facultatifs,
 * photo du colis. Le prix payé au départ devient une recette du trajet ; la commission versée à
 * l'intermédiaire devient une dépense du trajet, tracée par la fiche colis.
 */
export const createParcel = adminAction("self.service", async (user, fd) => {
  const db = await getDb();
  const { mission } = await missionForActor(db, user, req(fd, "missionId", "Le départ"));
  assertOpen(mission);
  await assertPeriodOpen(db, new Date().toISOString().slice(0, 10));
  const senderPhone = phone(fd, "senderPhone", "Expéditeur", true)!;
  const recipientPhone = phone(fd, "recipientPhone", "Destinataire", true)!;
  const destinationCity = req(fd, "destinationCity", "La ville de destination");
  const price = int(fd, "price") ?? 0;
  if (price < 0) throw new UserError("Prix invalide.", { cause: "price" });
  const paymentStatus = oneOf(fd, "paymentStatus", PARCEL_PAYMENT_STATUSES, "paye");
  if (paymentStatus !== "offert" && price === 0) throw new UserError("Indiquez le prix du colis (ou choisissez « Gratuit »).", { cause: "price" });
  const paymentMethod = oneOf(fd, "paymentMethod", PAYMENT_METHODS, "especes");
  const paymentReference = str(fd, "paymentReference");
  if (paymentStatus === "paye" && paymentMethod !== "especes" && !paymentReference) throw new UserError("Paiement électronique : indiquez la référence.", { cause: "paymentReference" });
  const commission = int(fd, "intermediaryCommission") ?? 0;
  if (commission < 0) throw new UserError("Commission invalide.", { cause: "intermediaryCommission" });
  const intermediaryName = str(fd, "intermediaryName");
  const intermediaryPhone = phone(fd, "intermediaryPhone", "Intermédiaire", false);
  if (commission > 0 && !intermediaryName && !intermediaryPhone) throw new UserError("Commission : indiquez le nom ou le téléphone de l'intermédiaire.", { cause: "intermediaryName" });
  const photo = photoOf(fd, "photo");
  const town = townOf(destinationCity);
  const pieces = Math.max(1, int(fd, "pieces") ?? 1);

  const reference = await db.transaction(async (tx) => {
    const reference = await nextReference(tx, "parcel");
    const [p] = await tx
      .insert(schema.parcels)
      .values({
        reference,
        missionId: mission.id,
        senderName: str(fd, "senderName"),
        senderPhone,
        recipientName: str(fd, "recipientName"),
        recipientPhone,
        pickupPoint: str(fd, "pickupPoint") ?? mission.pickup,
        destinationCity: town?.name ?? destinationCity,
        destinationDetail: str(fd, "destinationDetail"),
        destLat: town?.lat ?? null,
        destLng: town?.lng ?? null,
        description: str(fd, "description"),
        pieces,
        price,
        paymentStatus,
        paymentMethod,
        intermediaryName,
        intermediaryPhone,
        intermediaryCommission: commission,
        status: mission.status === "en_cours" ? "en_transit" : "enregistre",
        notes: str(fd, "notes"),
        createdBy: user.id,
      })
      .returning();
    if (photo) {
      const fileId = await storeFile(tx, photo, { entityType: "parcel", entityId: p.id, uploadedBy: user.id });
      await tx.update(schema.parcels).set({ photoFileId: fileId }).where(eq(schema.parcels.id, p.id));
    }
    await tx.insert(schema.parcelEvents).values({ parcelId: p.id, status: p.status, note: `Enregistré${p.pickupPoint ? ` à ${p.pickupPoint}` : ""}`, byUserId: user.id });
    if (paymentStatus === "paye" && price > 0)
      await tx.insert(schema.missionRevenues).values({
        missionId: mission.id,
        parcelId: p.id,
        kind: "colis",
        label: `${reference} → ${p.destinationCity}`,
        quantity: 1,
        unitPrice: price,
        amount: price,
        paymentMethod,
        paymentReference,
        collectedBy: user.fullName,
        createdBy: user.id,
      });
    if (commission > 0)
      await tx.insert(schema.expenses).values({
        category: "commission_intermediaire",
        missionId: mission.id,
        parcelId: p.id,
        vehicleId: mission.vehicleId,
        label: `Commission colis ${reference} · ${intermediaryName ?? intermediaryPhone}`,
        amountHt: commission,
        taxAmount: 0,
        amountTtc: commission,
        spentAt: new Date().toISOString().slice(0, 10),
        paidBy: user.fullName,
        paymentMethod: "especes",
        status: "sans_justificatif",
        notes: `Déclarée sans justificatif : commission versée à ${[intermediaryName, intermediaryPhone].filter(Boolean).join(", ")} pour le colis ${reference}.`,
        createdBy: user.id,
      });
    return reference;
  });
  await audit(user.id, "parcel.create", "mission", mission.id, { reference, price, commission });
  refresh(mission.id);
  return { ok: true, message: `Colis ${reference} enregistré${price ? ` (${fcfa(price)})` : ""}.` };
});

export const updateParcelStatus = adminAction("self.service", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "parcelId", "Le colis");
  const [p] = await db.select().from(schema.parcels).where(eq(schema.parcels.id, id)).limit(1);
  if (!p) throw new UserError("Colis introuvable.");
  const { mission } = await missionForActor(db, user, p.missionId);
  assertOpen(mission);
  const status = oneOf(fd, "status", PARCEL_STATUSES);
  if (p.status === "livre") throw new UserError("Ce colis a déjà été remis.");
  const proof = photoOf(fd, "proof");
  const deliveredTo = str(fd, "deliveredTo");
  const collect = status === "livre" && p.paymentStatus === "a_destination";
  if (collect) await assertPeriodOpen(db, new Date().toISOString().slice(0, 10));
  const method = oneOf(fd, "paymentMethod", PAYMENT_METHODS, "especes");
  const reference = str(fd, "paymentReference");
  if (collect && method !== "especes" && !reference) throw new UserError("Paiement électronique : indiquez la référence.", { cause: "paymentReference" });
  const note = str(fd, "note");
  if (status === "incident" && !note) throw new UserError("Décrivez l'incident (perdu, abîmé…).", { cause: "note" });

  await db.transaction(async (tx) => {
    let proofFileId = p.proofFileId;
    if (proof) proofFileId = await storeFile(tx, proof, { entityType: "parcel", entityId: p.id, uploadedBy: user.id });
    await tx
      .update(schema.parcels)
      .set({
        status,
        proofFileId,
        ...(status === "livre" ? { deliveredAt: new Date(), deliveredTo: deliveredTo ?? p.recipientName ?? p.recipientPhone } : {}),
        ...(collect ? { paymentStatus: "paye", paymentMethod: method } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.parcels.id, p.id));
    await tx.insert(schema.parcelEvents).values({
      parcelId: p.id,
      status,
      note: [status === "livre" ? `Remis à ${deliveredTo ?? p.recipientName ?? p.recipientPhone}` : null, collect ? `Encaissé ${fcfa(p.price)}` : null, note].filter(Boolean).join(" · ") || null,
      byUserId: user.id,
    });
    if (collect && p.price > 0)
      await tx.insert(schema.missionRevenues).values({
        missionId: mission.id,
        parcelId: p.id,
        kind: "colis",
        label: `${p.reference} payé à la remise`,
        quantity: 1,
        unitPrice: p.price,
        amount: p.price,
        paymentMethod: method,
        paymentReference: reference,
        collectedBy: user.fullName,
        createdBy: user.id,
      });
  });
  await audit(user.id, `parcel.${status}`, "mission", mission.id, { reference: p.reference });
  refresh(mission.id);
  return { ok: true, message: `Colis ${p.reference} : statut mis à jour.` };
});
