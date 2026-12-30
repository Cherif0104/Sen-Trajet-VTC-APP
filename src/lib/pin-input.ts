/** Logique de saisie d'un code en cases séparées, indépendante de React pour être testée. */

export const PIN_LENGTHS = [4, 6] as const;
export type PinLength = (typeof PIN_LENGTHS)[number];

export type PinEdit = { digits: string[]; focus: number };

export function emptyPin(length: number): string[] {
  return Array.from({ length }, () => "");
}

export function onlyDigits(text: string): string {
  return text.replace(/\D/g, "");
}

/**
 * Saisie dans la case `index` : un chiffre avance d'une case ; plusieurs chiffres (collage,
 * remplissage automatique du clavier) remplissent les cases suivantes ; un texte vide efface la case.
 */
export function typeAt(digits: string[], index: number, text: string): PinEdit {
  const next = [...digits];
  const incoming = onlyDigits(text);
  if (!incoming) {
    next[index] = "";
    return { digits: next, focus: index };
  }
  // Un collage d'un code complet remplace tout, quelle que soit la case active.
  const start = incoming.length >= digits.length ? 0 : index;
  let i = start;
  for (const ch of incoming) {
    if (i >= next.length) break;
    next[i++] = ch;
  }
  return { digits: next, focus: Math.min(i, next.length - 1) };
}

/** Effacement arrière : vide la case active, ou la précédente si la case active est déjà vide. */
export function backspaceAt(digits: string[], index: number): PinEdit {
  const next = [...digits];
  if (next[index]) {
    next[index] = "";
    return { digits: next, focus: index };
  }
  const prev = Math.max(0, index - 1);
  next[prev] = "";
  return { digits: next, focus: prev };
}

export function moveFocus(index: number, delta: number, length: number): number {
  return Math.min(length - 1, Math.max(0, index + delta));
}

export function pinValue(digits: string[]): string {
  return digits.join("");
}

export function isComplete(digits: string[]): boolean {
  return digits.every((d) => /^\d$/.test(d));
}

/** Codes refusés : chiffres tous identiques, suites croissantes ou décroissantes, et quelques motifs connus. */
export function isTrivialPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  const steps = new Set<number>();
  for (let i = 1; i < pin.length; i++) steps.add((Number(pin[i]) - Number(pin[i - 1]) + 10) % 10);
  if (steps.size === 1 && (steps.has(1) || steps.has(9))) return true;
  return ["1212", "2580", "0852", "1122", "121212", "112233", "123123", "102030"].includes(pin);
}
