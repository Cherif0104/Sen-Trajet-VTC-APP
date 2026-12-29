"use server";

import { revalidatePath } from "next/cache";
import { invoiceOfMission } from "@/server/billing";
import { redirect } from "next/navigation";
import { and, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { conflictText, vehicleConflicts } from "../availability";
import { parseDocument, revisionOf } from "../documents";
import { depositOf, quoteDepositsReceived } from "../deposits";
import { markQuoteSent } from "../quotes";
import { customerAccessForSend } from "../access";
import { accessLines } from "@/lib/whatsapp";
import { getDb, schema } from "../db";
import { audit, markCustomerClient, nextReference, notifyUser, queueEmail } from "../core";
import { emailLayout, emailOutcomeText } from "../email";
import { getSettings } from "../settings";
import { adminAction, buttonAction, datetimeOrNull, dateOrNull, int, oneOf, req, str, UserError } from "../admin/util";
import { bumpVehicleMileage } from "../missions";
import { requireBalanceOnStart } from "../payments";
import { MISSION_KINDS, MISSION_STATUSES, QUOTE_STATUSES, REQUEST_STATUSES, requestStatusLabel } from "@/lib/domain";
import { fcfa } from "@/lib/format";
import { SITE_URL } from "@/lib/site";

/* ───────── Demandes ───────── */

export const changeRequestStatus = adminAction("requests.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "La demande");
  const status = oneOf(fd, "status", REQUEST_STATUSES);
  const note = str(fd, "note");
  const notifyClient = fd.get("notifyClient") === "on";
  const [r] = await db.select().from(schema.requests).where(eq(schema.requests.id, id)).limit(1);
  if (!r) throw new UserError("Demande introuvable.");
  if (r.status === status && !note) throw new UserError("Choisissez un nouveau statut ou ajoutez une note.");
  await db.transaction(async (tx) => {
    await tx.update(schema.requests).set({ status, updatedAt: new Date() }).where(eq(schema.requests.id, id));
    await tx.insert(schema.requestHistory).values({ requestId: id, fromStatus: r.status, toStatus: status, note, byUserId: user.id });
    if (notifyClient && r.userId)
      await notifyUser(tx, r.userId, `Demande ${r.reference} : ${requestStatusLabel(status)}`, note ?? undefined, `/espace/demandes/${r.id}`);
  });
  if (notifyClient) {
    await queueEmail(
      r.email,
      `Votre demande ${r.reference} — ${requestStatusLabel(status)}`,
      emailLayout(`Mise à jour de votre demande ${r.reference}`, [
        `Bonjour ${r.contactName},`,
        `Le statut de votre demande est désormais : ${requestStatusLabel(status)}.`,
        ...(note ? [note] : []),
      ], r.userId ? { label: "Suivre ma demande", url: `${SITE_URL}/espace/demandes/${r.id}` } : undefined),
    );
  }
  await audit(user.id, "request.status", "request", id, { from: r.status, to: status });
  revalidatePath(`/admin/demandes/${id}`);
  revalidatePath("/admin/demandes");
  revalidatePath("/espace", "layout");
  return { ok: true, message: "Statut mis à jour." };
});

export const updateRequestInternal = adminAction("requests.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "La demande");
  const assignedTo = str(fd, "assignedTo");
  if (assignedTo) {
    const [u] = await db.select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, assignedTo)).limit(1);
    if (!u || !["super_admin", "admin", "commercial", "flotte", "financier"].includes(u.role)) throw new UserError("Collaborateur invalide.", { cause: "assignedTo" });
  }
  await db
    .update(schema.requests)
    .set({ assignedTo, internalNotes: str(fd, "internalNotes"), updatedAt: new Date() })
    .where(eq(schema.requests.id, id));
  if (assignedTo && assignedTo !== user.id) {
    const [r] = await db.select({ reference: schema.requests.reference }).from(schema.requests).where(eq(schema.requests.id, id));
    await notifyUser(db, assignedTo, `Demande ${r?.reference} assignée`, `Par ${user.fullName}`, `/admin/demandes/${id}`);
  }
  await audit(user.id, "request.update", "request", id);
  revalidatePath(`/admin/demandes/${id}`);
});

export const attachRequestToCustomer = adminAction("requests.manage", async (user, fd) => {
  const db = await getDb();
  const id = req(fd, "id", "La demande");
  const customerId = req(fd, "customerId", "Le client");
  const [c] = await db.select().from(schema.customers).where(eq(schema.customers.id, customerId)).limit(1);
  if (!c) throw new UserError("Client introuvable.", { cause: "customerId" });
  await db.update(schema.requests).set({ customerId: c.id, userId: c.userId, updatedAt: new Date() }).where(eq(schema.requests.id, id));
  await audit(user.id, "request.attach_customer", "request", id, { customerId });
  revalidatePath(`/admin/demandes/${id}`);
  return { ok: true, message: "Demande rattachée au client." };
});

/* ───────── Devis ───────── */

export const saveQuote = adminAction("quotes.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const doc = parseDocument(fd);
  const data = {
    ...doc,
    validUntil: dateOrNull(fd, "validUntil"),
    notes: str(fd, "notes"),
    customerId: str(fd, "customerId"),
    updatedAt: new Date(),
  };
  if (id) {
    const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, id)).limit(1);
    if (!q) throw new UserError("Devis introuvable.");
    if (q.depositPct) Object.assign(data, { depositAmount: depositOf(data.total, { pct: q.depositPct, amount: null }).amount });
    if (q.status === "brouillon") {
      await db.update(schema.quotes).set(data).where(eq(schema.quotes.id, id));
      await audit(user.id, "quote.update", "quote", id);
      revalidatePath(`/admin/devis/${id}`);
      return { ok: true, message: "Devis enregistré." };
    }
    const [inv] = await db
      .select({ number: schema.invoices.number })
      .from(schema.invoices)
      .where(and(eq(schema.invoices.quoteId, id), ne(schema.invoices.status, "annulee")))
      .limit(1);
    if (inv) throw new UserError(`La facture ${inv.number} a été établie à partir de ce devis : modifiez la facture.`);
    if (!data.customerId) throw new UserError("Sélectionnez un client.", { cause: "customerId" });
    const revision = revisionOf(q, user, str(fd, "reason"));
    await db.update(schema.quotes).set({ ...data, revisions: [...q.revisions, revision] }).where(eq(schema.quotes.id, id));
    if (q.status === "accepte") await markCustomerClient(db, data.customerId);
    await audit(user.id, "quote.revise", "quote", id, { reason: revision.reason, before: q.total, after: data.total });
    revalidatePath(`/admin/devis/${id}`);
    revalidatePath("/espace", "layout");
    return { ok: true, message: q.status === "envoye" ? "Devis modifié. Renvoyez-le au client pour qu'il reçoive la nouvelle version." : "Devis modifié." };
  }
  const requestId = str(fd, "requestId");
  let customerId = data.customerId;
  const [linkedRequest] = requestId ? await db.select({ customerId: schema.requests.customerId, status: schema.requests.status }).from(schema.requests).where(eq(schema.requests.id, requestId)) : [];
  customerId = customerId ?? linkedRequest?.customerId ?? null;
  if (!customerId) throw new UserError("Sélectionnez un client.", { cause: "customerId" });
  const created = await db.transaction(async (tx) => {
    const number = await nextReference(tx, "quote");
    const [row] = await tx
      .insert(schema.quotes)
      .values({ ...data, customerId, number, requestId, createdBy: user.id })
      .returning({ id: schema.quotes.id });
    // La demande avance dès que son devis est en préparation.
    if (requestId && linkedRequest && ["nouvelle", "en_attente"].includes(linkedRequest.status)) {
      await tx.update(schema.requests).set({ status: "verification", updatedAt: new Date() }).where(eq(schema.requests.id, requestId));
      await tx.insert(schema.requestHistory).values({ requestId, fromStatus: linkedRequest.status, toStatus: "verification", note: `Devis ${number} en préparation.`, byUserId: user.id });
    }
    return row;
  });
  if (requestId) {
    revalidatePath(`/admin/demandes/${requestId}`);
    revalidatePath("/espace", "layout");
  }
  await audit(user.id, "quote.create", "quote", created.id);
  redirect(`/admin/devis/${created.id}`);
});

/** Conditions et remarques : modifiables à tout moment, le PDF les reprend aussitôt. */
export const saveQuoteNotes = adminAction("quotes.manage", async (user, fd) => {
  const id = req(fd, "id", "Le devis");
  const db = await getDb();
  const done = await db.update(schema.quotes).set({ notes: str(fd, "notes"), updatedAt: new Date() }).where(eq(schema.quotes.id, id)).returning({ id: schema.quotes.id });
  if (!done.length) throw new UserError("Devis introuvable.");
  await audit(user.id, "quote.notes", "quote", id);
  revalidatePath(`/admin/devis/${id}`);
  return { ok: true, message: "Conditions enregistrées : le PDF est à jour." };
});

export const sendQuote = buttonAction("quotes.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, id)).limit(1);
  if (!q || !["brouillon", "envoye", "negociation"].includes(q.status)) throw new UserError("Ce devis ne peut pas être envoyé.");
  const resend = q.status !== "brouillon";
  const [c] = q.customerId ? await db.select().from(schema.customers).where(eq(schema.customers.id, q.customerId)) : [];
  const r = q.requestId ? (await db.select().from(schema.requests).where(eq(schema.requests.id, q.requestId)))[0] : undefined;
  const email = c?.email ?? r?.email;
  await db.transaction((tx) => markQuoteSent(tx, q, user.id, { customer: c, request: r }));
  const access = email ? await customerAccessForSend(c?.id, user.id) : null;
  const hasAccount = Boolean(access ?? c?.userId ?? r?.userId);
  if (!email) {
    await audit(user.id, "quote.send", "quote", id, { channel: "hors_email" });
    revalidatePath(`/admin/devis/${id}`);
    return { ok: true, message: "Devis marqué comme envoyé. Le client n'a pas d'e-mail : transmettez-lui le PDF par WhatsApp ou en main propre." };
  }
  const sent = await queueEmail(
    email,
    `${resend ? "Devis mis à jour" : "Votre devis"} ${q.number} — SENTRAJET PREMIUM`,
    emailLayout(`${resend ? "Devis mis à jour" : "Votre devis"} ${q.number}`, [
      `Bonjour ${c?.fullName ?? r?.contactName ?? ""},`,
      `${resend ? "Suite à nos échanges, voici notre proposition mise à jour, pour un montant de" : "Nous avons le plaisir de vous adresser notre proposition pour un montant de"} ${fcfa(q.total)} TTC${q.validUntil ? `, valable jusqu'au ${q.validUntil}` : ""}.`,
      hasAccount
        ? "Vous pouvez le consulter, le télécharger en PDF, l'accepter ou proposer un autre montant depuis votre espace client."
        : "Répondez à ce message ou contactez-nous par téléphone pour le valider.",
      ...accessLines(access, "Votre espace client").filter(Boolean),
    ], hasAccount ? { label: "Voir mon devis", url: `${SITE_URL}/espace/devis/${q.id}` } : undefined),
  );
  await audit(user.id, "quote.send", "quote", id);
  revalidatePath(`/admin/devis/${id}`);
  if (q.requestId) revalidatePath(`/admin/demandes/${q.requestId}`);
  revalidatePath("/espace", "layout");
  return { ok: true, message: emailOutcomeText(sent, "Devis envoyé au client par e-mail.") };
});

export const setQuoteStatus = buttonAction("quotes.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const status = String(fd.get("status"));
  if (!QUOTE_STATUSES.some((s) => s.value === status) || status === "brouillon") throw new UserError("Statut invalide.");
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, id)).limit(1);
  if (!q || q.status === "brouillon") throw new UserError("Envoyez le devis avant de changer son statut.");
  if (q.status === "negociation" && status === "accepte") throw new UserError("Le client a fait une contre-proposition : acceptez-la ou répondez par une contre-proposition.");
  if (q.status !== "envoye" && q.status !== "negociation") throw new UserError("La réponse du client est déjà enregistrée. Pour reprendre l'offre, dupliquez le devis en nouveau brouillon.");
  if (status === "accepte" && q.validUntil && q.validUntil < new Date().toISOString().slice(0, 10))
    throw new UserError("Ce devis a dépassé sa date de validité : dupliquez-le pour envoyer une offre à jour.");
  await db.transaction(async (tx) => {
    const done = await tx.update(schema.quotes).set({ status, respondedAt: new Date(), updatedAt: new Date() }).where(and(eq(schema.quotes.id, id), eq(schema.quotes.status, q.status))).returning({ id: schema.quotes.id });
    if (!done.length) throw new UserError("Le devis vient de recevoir une réponse : rechargez la page.");
    if (status === "accepte") await markCustomerClient(tx, q.customerId);
    if (status === "accepte" && q.requestId) {
      const [r] = await tx.select().from(schema.requests).where(eq(schema.requests.id, q.requestId));
      if (r && !["acceptee", "confirmee", "en_cours", "terminee"].includes(r.status)) {
        await tx.update(schema.requests).set({ status: "acceptee", updatedAt: new Date() }).where(eq(schema.requests.id, r.id));
        await tx.insert(schema.requestHistory).values({ requestId: r.id, fromStatus: r.status, toStatus: "acceptee", note: `Devis ${q.number} accepté (saisi par l'équipe).`, byUserId: user.id });
      }
    }
  });
  await audit(user.id, "quote.status", "quote", id, { status });
  revalidatePath(`/admin/devis/${id}`);
  if (q.requestId) revalidatePath(`/admin/demandes/${q.requestId}`);
  revalidatePath("/espace", "layout");
});

export const duplicateQuote = buttonAction("quotes.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, id)).limit(1);
  if (!q) throw new UserError("Devis introuvable.");
  const settings = await getSettings();
  const row = await db.transaction(async (tx) => {
    const number = await nextReference(tx, "quote");
    const valid = new Date(Date.now() + settings.finance.quoteValidityDays * 86400000).toISOString().slice(0, 10);
    const [r] = await tx
      .insert(schema.quotes)
      .values({
        number,
        requestId: q.requestId,
        customerId: q.customerId,
        items: q.items,
        subtotal: q.subtotal,
        taxRate: q.taxRate,
        taxAmount: q.taxAmount,
        total: q.total,
        discountPct: q.discountPct,
        discountAmount: q.discountAmount,
        discountLabel: q.discountLabel,
        depositPct: q.depositPct,
        depositAmount: q.depositAmount,
        validUntil: valid,
        notes: q.notes,
        createdBy: user.id,
      })
      .returning({ id: schema.quotes.id });
    return r;
  });
  await audit(user.id, "quote.duplicate", "quote", row.id, { from: id });
  redirect(`/admin/devis/${row.id}`);
});

/* ───────── Missions ───────── */

const ACTIVE: string[] = ["planifiee", "en_cours"];

export const saveMission = adminAction("missions.manage", async (user, fd) => {
  const db = await getDb();
  const id = str(fd, "id");
  const startAt = datetimeOrNull(fd, "startAt");
  const endAt = datetimeOrNull(fd, "endAt");
  if (!startAt) throw new UserError("La date de début est obligatoire.", { cause: "startAt" });
  if (endAt && endAt < startAt) throw new UserError("La fin doit être postérieure au début.", { cause: "endAt" });
  const mileageStart = int(fd, "mileageStart");
  const mileageEnd = int(fd, "mileageEnd");
  if (mileageStart !== null && mileageEnd !== null && mileageEnd < mileageStart)
    throw new UserError("Kilométrage d'arrivée inférieur au départ.", { cause: "mileageEnd" });
  const status = oneOf(fd, "status", MISSION_STATUSES, "planifiee");
  const [cur] = id ? await db.select().from(schema.missions).where(eq(schema.missions.id, id)) : [];
  if (cur?.closedAt) throw new UserError("Mission clôturée : elle ne peut plus être modifiée.");
  if (status === "terminee" && cur?.status !== "terminee")
    throw new UserError("Pour terminer une mission, utilisez « Clôturer la mission » : le kilométrage et le bilan sont figés et la facture est générée.", { cause: "status" });
  if (cur?.status === "terminee" && status !== "terminee") {
    const inv = await invoiceOfMission(db, cur);
    if (inv) throw new UserError(`La facture ${inv.number} couvre cette mission : annulez-la avant de changer le statut.`, { cause: "status" });
  }
  const kind = oneOf(fd, "kind", MISSION_KINDS, "location");
  const contractId = kind === "mise_a_disposition" ? str(fd, "contractId") : null;
  const data = {
    kind,
    contractId,
    plannedKm: int(fd, "plannedKm"),
    expectedRevenue: int(fd, "expectedRevenue"),
    passengers: int(fd, "passengers"),
    requestId: str(fd, "requestId"),
    quoteId: str(fd, "quoteId"),
    customerId: str(fd, "customerId"),
    vehicleId: str(fd, "vehicleId"),
    driverId: str(fd, "driverId"),
    startAt,
    endAt,
    pickup: str(fd, "pickup"),
    destination: str(fd, "destination"),
    status,
    mileageStart,
    mileageEnd,
    notes: str(fd, "notes"),
    updatedAt: new Date(),
  };
  if (contractId && !data.customerId) {
    const [c] = await db.select({ customerId: schema.contracts.customerId }).from(schema.contracts).where(eq(schema.contracts.id, contractId));
    data.customerId = c?.customerId ?? null;
  }
  if (data.quoteId) {
    const [q] = await db.select({ customerId: schema.quotes.customerId, requestId: schema.quotes.requestId }).from(schema.quotes).where(eq(schema.quotes.id, data.quoteId));
    if (!q) throw new UserError("Devis introuvable.");
    if (data.customerId && q.customerId && data.customerId !== q.customerId) throw new UserError("Le client de la mission diffère de celui du devis.", { cause: "customerId" });
    data.customerId ??= q.customerId;
    data.requestId ??= q.requestId;
  }
  if (data.requestId && !data.customerId) {
    const [r] = await db.select({ customerId: schema.requests.customerId }).from(schema.requests).where(eq(schema.requests.id, data.requestId));
    data.customerId = r?.customerId ?? null;
  }
  const conflictsWarn: string[] = [];
  if (data.driverId || data.vehicleId) {
    const others = await db
      .select({ id: schema.missions.id, reference: schema.missions.reference, startAt: schema.missions.startAt, endAt: schema.missions.endAt, driverId: schema.missions.driverId, vehicleId: schema.missions.vehicleId })
      .from(schema.missions)
      .where(inArray(schema.missions.status, ["planifiee", "en_cours"]));
    const s = startAt.getTime();
    const e = (endAt ?? new Date(s + 4 * 3600000)).getTime();
    for (const o of others) {
      if (o.id === id || !o.startAt) continue;
      const os = o.startAt.getTime();
      const oe = (o.endAt ?? new Date(os + 4 * 3600000)).getTime();
      if (!(os < e && s < oe)) continue;
      if (data.vehicleId && o.vehicleId === data.vehicleId && ACTIVE.includes(status))
        throw new UserError(`Ce véhicule est déjà affecté à la mission ${o.reference} sur ce créneau. Choisissez un autre véhicule ou d'autres horaires.`, { cause: "vehicleId" });
      if ((data.driverId && o.driverId === data.driverId) || (data.vehicleId && o.vehicleId === data.vehicleId)) conflictsWarn.push(o.reference);
    }
    if (data.vehicleId && ACTIVE.includes(status)) {
      const blocks = (await vehicleConflicts(data.vehicleId, startAt.toISOString().slice(0, 10), new Date(e - 1).toISOString().slice(0, 10), { exceptMissionId: id ?? undefined })).filter(
        (c) => c.label !== "Mission planifiée",
      );
      const blocking = blocks.length
        ? await db
            .select({ customerId: schema.vehicleUnavailability.customerId, startDate: schema.vehicleUnavailability.startDate, endDate: schema.vehicleUnavailability.endDate })
            .from(schema.vehicleUnavailability)
            .where(and(eq(schema.vehicleUnavailability.vehicleId, data.vehicleId), lte(schema.vehicleUnavailability.startDate, new Date(e - 1).toISOString().slice(0, 10)), gte(schema.vehicleUnavailability.endDate, startAt.toISOString().slice(0, 10))))
        : [];
      // Une période réservée pour ce client précis ne bloque pas sa propre mission.
      const hard = blocking.filter((b) => !b.customerId || b.customerId !== data.customerId);
      if (hard.length)
        throw new UserError(`Ce véhicule est indisponible ${conflictText(hard.map((b) => ({ from: b.startDate, to: b.endDate, label: "" })))} (voir sa fiche, « Disponibilité et calendrier »).`, { cause: "vehicleId" });
    }
  }
  let missionId = id;
  if (id) {
    await db.update(schema.missions).set(data).where(eq(schema.missions.id, id));
    await bumpVehicleMileage(db, data.vehicleId, data.mileageEnd ?? data.mileageStart);
    await audit(user.id, "mission.update", "mission", id);
  } else {
    const row = await db.transaction(async (tx) => {
      const reference = await nextReference(tx, "mission");
      const [m] = await tx.insert(schema.missions).values({ ...data, reference }).returning();
      if (data.requestId) {
        const [r] = await tx.select().from(schema.requests).where(eq(schema.requests.id, data.requestId));
        if (r && ["acceptee", "nouvelle", "en_attente", "verification", "attente_client", "devis_envoye"].includes(r.status)) {
          await tx.update(schema.requests).set({ status: "confirmee", updatedAt: new Date() }).where(eq(schema.requests.id, r.id));
          await tx.insert(schema.requestHistory).values({ requestId: r.id, fromStatus: r.status, toStatus: "confirmee", note: `Mission ${reference} planifiée.`, byUserId: user.id });
          await notifyUser(tx, r.userId, `Réservation ${r.reference} confirmée`, undefined, `/espace/demandes/${r.id}`);
        }
      }
      return m;
    });
    missionId = row.id;
    await audit(user.id, "mission.create", "mission", row.id);
  }
  if (data.driverId) {
    const [d] = await db.select({ userId: schema.drivers.userId }).from(schema.drivers).where(eq(schema.drivers.id, data.driverId));
    if (d?.userId) await notifyUser(db, d.userId, id ? "Mission mise à jour" : "Nouvelle mission assignée", data.pickup ?? undefined, "/chauffeur");
  }
  let balance: Awaited<ReturnType<typeof requireBalanceOnStart>> = null;
  if (status === "en_cours" && cur?.status !== "en_cours" && missionId) {
    const [m] = await db.select().from(schema.missions).where(eq(schema.missions.id, missionId));
    if (m) balance = await db.transaction((tx) => requireBalanceOnStart(tx, m, user.id));
  }
  revalidatePath("/admin/missions");
  const message = [
    "Mission enregistrée.",
    conflictsWarn.length ? `Attention : chevauchement avec ${conflictsWarn.join(", ")}.` : "",
    balance ? `Prestation commencée : solde de ${fcfa(balance.rest)} demandé au client (${balance.doc} ${balance.number}).` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return { ok: true, message, redirectTo: id ? undefined : `/admin/missions/${missionId}` };
});

export const deleteQuote = buttonAction("quotes.manage", async (user, fd) => {
  const db = await getDb();
  const id = String(fd.get("id"));
  const [inv] = await db
    .select({ number: schema.invoices.number })
    .from(schema.invoices)
    .where(and(eq(schema.invoices.quoteId, id), ne(schema.invoices.status, "annulee")))
    .limit(1);
  if (inv) throw new UserError(`La facture ${inv.number} a été établie à partir de ce devis : annulez-la avant de supprimer le devis.`);
  const deposits = await quoteDepositsReceived(db, id);
  if (deposits) throw new UserError(`Ce devis a reçu ${fcfa(deposits)} d'acompte : supprimez ou remboursez l'acompte avant de supprimer le devis.`);
  const [q] = await db.delete(schema.quotes).where(eq(schema.quotes.id, id)).returning({ number: schema.quotes.number, status: schema.quotes.status, total: schema.quotes.total });
  if (q) await audit(user.id, "quote.delete", "quote", id, q);
  revalidatePath("/espace", "layout");
  redirect("/admin/devis");
});
