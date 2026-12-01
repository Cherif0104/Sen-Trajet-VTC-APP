import "server-only";
import { and, eq, isNull, sum } from "drizzle-orm";
import { schema, type DB } from "./db";
import { UserError, str } from "./admin/util";

type Conn = DB | Parameters<Parameters<DB["transaction"]>[0]>[0];
export type DepositInput = { pct: number | null; amount: number | null };

export function parseDepositInput(fd: FormData): DepositInput {
  const kind = str(fd, "depositKind");
  const raw = str(fd, "depositValue");
  if (!kind || kind === "aucun" || !raw) return { pct: null, amount: null };
  if (kind === "pct") {
    const pct = Number(raw.replace(/\s/g, "").replace("%", "").replace(",", "."));
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) throw new UserError("Acompte invalide : indiquez un pourcentage entre 0 et 100.", { cause: "depositValue" });
    return { pct: Math.round(pct * 100) / 100, amount: null };
  }
  const amount = Number(raw.replace(/\D/g, ""));
  if (!amount) throw new UserError("Acompte invalide : indiquez un montant en FCFA.", { cause: "depositValue" });
  return { pct: null, amount };
}

/** Montant TTC de l'acompte demandé ; un pourcentage suit le total du devis s'il est modifié. */
export function depositOf(total: number, d: DepositInput) {
  if (d.pct) return { pct: d.pct, amount: Math.round((total * d.pct) / 100) };
  return { pct: null, amount: d.amount ?? 0 };
}

/** Acomptes reçus sur un devis ; par défaut, seulement ceux qui ne sont pas encore reportés sur une facture. */
export async function quoteDepositsReceived(conn: Conn, quoteId: string, opts: { includeInvoiced?: boolean } = {}) {
  const where = opts.includeInvoiced ? eq(schema.payments.quoteId, quoteId) : and(eq(schema.payments.quoteId, quoteId), isNull(schema.payments.invoiceId));
  const [{ v }] = await conn.select({ v: sum(schema.payments.amount) }).from(schema.payments).where(where);
  return Number(v ?? 0);
}

/** Reporte les acomptes du devis sur la facture qui en découle : ils comptent alors comme règlements. */
export async function attachQuoteDeposits(conn: Conn, quoteId: string | null, invoiceId: string) {
  if (!quoteId) return;
  await conn.update(schema.payments).set({ invoiceId }).where(and(eq(schema.payments.quoteId, quoteId), isNull(schema.payments.invoiceId)));
}
