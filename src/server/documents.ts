import "server-only";
import { parseLines } from "@/lib/line-items";
import { computeDocTotals, type Discount } from "@/lib/totals";
import { UserError, int, str } from "@/server/admin/util";
import type { CurrentUser } from "@/server/auth";
import type { DocRevision, LineItem } from "@/server/db/schema";

export function parseDiscount(fd: FormData): Discount {
  const kind = str(fd, "discountKind");
  const label = str(fd, "discountLabel")?.slice(0, 120) ?? null;
  const raw = str(fd, "discountValue");
  if (!kind || kind === "aucune" || !raw) return { pct: null, amount: null, label: null };
  if (kind === "pct") {
    const pct = Number(raw.replace(/\s/g, "").replace("%", "").replace(",", "."));
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) throw new UserError("Remise invalide : indiquez un pourcentage entre 0 et 100.", { cause: "discountValue" });
    return { pct: Math.round(pct * 100) / 100, amount: null, label };
  }
  const amount = Number(raw.replace(/\D/g, ""));
  if (!amount) throw new UserError("Remise invalide : indiquez un montant en FCFA.", { cause: "discountValue" });
  return { pct: null, amount, label };
}

/** Lignes, TVA et remise d'un formulaire de devis ou de facture, avec les totaux à enregistrer. */
export function parseDocument(fd: FormData) {
  const { items, error } = parseLines(fd.getAll("item_label").map(String), fd.getAll("item_qty").map(String), fd.getAll("item_price").map(String));
  if (error) throw new UserError(error, { cause: "items" });
  const taxRate = int(fd, "taxRate") ?? 0;
  if (taxRate < 0 || taxRate > 100) throw new UserError("Taux de TVA invalide.", { cause: "taxRate" });
  const totals = computeDocTotals(items, taxRate, parseDiscount(fd));
  return { items: items as LineItem[], taxRate, ...totals };
}

export function revisionOf(
  doc: { items: LineItem[]; subtotal: number; discountAmount: number; taxRate: number; total: number; notes: string | null },
  user: CurrentUser,
  reason: string | null,
): DocRevision {
  return {
    at: new Date().toISOString(),
    by: user.id,
    byName: user.fullName,
    reason,
    previous: { items: doc.items, subtotal: doc.subtotal, discountAmount: doc.discountAmount, taxRate: doc.taxRate, total: doc.total, notes: doc.notes },
  };
}
