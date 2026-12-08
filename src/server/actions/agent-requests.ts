"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../db";
import { audit } from "../core";
import { openApproval } from "../approvals";
import { adminAction, oneOf, req, str, UserError } from "../admin/util";
import { STAFF_ROLES } from "@/lib/domain";
import { can, type Permission } from "@/lib/permissions";

const KINDS = [
  { value: "quote_validation", permission: "quotes.manage" as Permission, verb: "Valider le devis" },
  { value: "billing_request", permission: "invoices.manage" as Permission, verb: "Établir la facture du devis" },
] as const;

/** Confie une étape à un agent : il la retrouve dans ses validations et reçoit une notification. */
export const requestAgent = adminAction("quotes.manage", async (user, fd) => {
  const kind = oneOf(fd, "kind", KINDS);
  const meta = KINDS.find((k) => k.value === kind)!;
  const quoteId = req(fd, "quoteId", "Le devis");
  const assigneeId = str(fd, "assigneeId");
  const note = str(fd, "note")?.slice(0, 1000) ?? null;
  const db = await getDb();
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId));
  if (!q) throw new UserError("Devis introuvable.");
  if (kind === "billing_request" && q.status !== "accepte") throw new UserError("Seul un devis accepté peut être facturé.");
  const [pending] = await db
    .select({ id: schema.approvals.id })
    .from(schema.approvals)
    .where(and(eq(schema.approvals.kind, kind), eq(schema.approvals.entityId, quoteId), eq(schema.approvals.status, "en_attente")));
  if (pending) throw new UserError("Une demande identique attend déjà une réponse.");
  let assignee: { userId: string; label: string } | null = null;
  if (assigneeId) {
    const [a] = await db.select().from(schema.users).where(and(eq(schema.users.id, assigneeId), eq(schema.users.status, "actif"), inArray(schema.users.role, STAFF_ROLES)));
    if (!a || !can(a.role as (typeof STAFF_ROLES)[number], meta.permission)) throw new UserError("Cet agent n'a pas les droits pour cette étape.", { cause: "assigneeId" });
    if (a.id === user.id) throw new UserError("Choisissez une autre personne que vous-même.", { cause: "assigneeId" });
    assignee = { userId: a.id, label: a.fullName };
  }
  const res = await db.transaction((tx) =>
    openApproval(tx, {
      kind,
      entityId: quoteId,
      title: `${meta.verb} ${q.number}`,
      amount: q.total,
      payload: { href: `/admin/devis/${quoteId}`, note },
      requester: user,
      assignee,
    }),
  );
  await audit(user.id, `agent.${kind}`, "quote", quoteId, { assignee: assignee?.userId ?? null });
  revalidatePath(`/admin/devis/${quoteId}`);
  revalidatePath("/admin/validations");
  revalidatePath("/admin/factures");
  return {
    ok: true,
    message: res.autoApproved ? (kind === "billing_request" ? "Facture en brouillon créée." : "Devis validé.") : `Demande transmise à ${res.approverLabel}.`,
  };
});
