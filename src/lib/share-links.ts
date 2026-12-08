/** Un lien public de document (devis, facture, document officiel) reste valable un an après son envoi. */
export const SHARE_LINK_DAYS = 365;

export function shareLinkExpired(since: Date | string | null | undefined, now = Date.now()) {
  if (!since) return false;
  const t = typeof since === "string" ? Date.parse(since) : since.getTime();
  return Number.isFinite(t) && now - t > SHARE_LINK_DAYS * 86_400_000;
}

export const EXPIRED_LINK = "Ce lien a expiré. Retrouvez le document dans votre espace ou demandez-nous un nouveau lien.";
