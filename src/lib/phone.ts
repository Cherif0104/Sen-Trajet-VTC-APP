/** Lien WhatsApp : les numéros sénégalais à 9 chiffres reçoivent l'indicatif 221. */
export function whatsappHref(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const intl = digits.length === 9 ? `221${digits}` : digits.replace(/^00/, "");
  return `https://wa.me/${intl}`;
}
