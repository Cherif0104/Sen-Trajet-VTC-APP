import "server-only";
import { storeFile, validateFile } from "./files";
import { schema, type DB } from "./db";
import { str, UserError } from "./admin/util";

export type Proof = { file: File | null; reference: string | null; proofUrl: string | null };

/**
 * Aucune sortie d'argent sans preuve : une pièce (photo, scan, PDF) ou, pour un paiement
 * électronique, la référence ou le lien de la transaction. Les espèces exigent toujours une pièce.
 */
export function readProof(fd: FormData, method: string | null, opts: { fileField?: string; required?: boolean } = {}): Proof {
  const fileField = opts.fileField ?? "proof";
  const raw = fd.get(fileField);
  const file = raw instanceof File && raw.size > 0 ? raw : null;
  if (file) {
    const err = validateFile(file);
    if (err) throw new UserError(err, { cause: fileField });
  }
  const reference = str(fd, "paymentReference") ?? str(fd, "reference");
  const proofUrl = str(fd, "proofUrl");
  if (proofUrl && !/^https:\/\/\S+$/i.test(proofUrl)) throw new UserError("Le lien de transaction doit commencer par https://", { cause: "proofUrl" });
  if (opts.required === false) return { file, reference, proofUrl };
  if (method === "especes" && !file) throw new UserError("Paiement en espèces : joignez le reçu signé ou la photo de la pièce.", { cause: fileField });
  if (!file && !reference && !proofUrl)
    throw new UserError("Joignez un justificatif (photo, scan ou PDF) ou indiquez la référence ou le lien de la transaction.", { cause: fileField });
  return { file, reference, proofUrl };
}

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

export async function storeExpenseProof(tx: Tx, expenseId: string, file: File, userId: string, label = "Justificatif") {
  const fileId = await storeFile(tx, file, { entityType: "expense", entityId: expenseId, uploadedBy: userId });
  await tx.insert(schema.documents).values({ fileId, entityType: "expense", entityId: expenseId, docType: "facture", label, status: "valide", uploadedBy: userId });
}
