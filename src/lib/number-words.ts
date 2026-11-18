const UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
const TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

/** 0–99. `final` : le nombre termine l'expression (accord de « quatre-vingts »). */
function below100(n: number, final: boolean): string {
  if (n <= 16) return UNITS[n];
  if (n < 20) return `dix-${UNITS[n - 10]}`;
  const ten = Math.floor(n / 10);
  const unit = n % 10;
  if (ten <= 6) {
    if (unit === 0) return TENS[ten];
    if (unit === 1) return `${TENS[ten]} et un`;
    return `${TENS[ten]}-${UNITS[unit]}`;
  }
  if (ten === 7) return n === 71 ? "soixante et onze" : `soixante-${below100(n - 60, final)}`;
  if (n === 80) return final ? "quatre-vingts" : "quatre-vingt";
  return `quatre-vingt-${below100(n - 80, final)}`;
}

/** 0–999. */
function below1000(n: number, final: boolean): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h === 0) return below100(rest, final);
  const hundred = h === 1 ? "cent" : `${UNITS[h]} cent${rest === 0 && final ? "s" : ""}`;
  return rest === 0 ? hundred : `${hundred} ${below100(rest, final)}`;
}

/** Montant entier en toutes lettres (orthographe traditionnelle), ex. 1 250 000 → « un million deux cent cinquante mille ». */
export function numberToFrenchWords(value: number): string {
  let n = Math.round(Math.abs(value));
  if (n === 0) return "zéro";
  const parts: string[] = [];
  const scales: [number, string, string][] = [
    [1_000_000_000, "milliard", "milliards"],
    [1_000_000, "million", "millions"],
  ];
  for (const [size, one, many] of scales) {
    const q = Math.floor(n / size);
    if (q > 0) {
      parts.push(`${below1000(q, true)} ${q > 1 ? many : one}`);
      n %= size;
    }
  }
  const thousands = Math.floor(n / 1000);
  if (thousands > 0) {
    parts.push(thousands === 1 ? "mille" : `${below1000(thousands, false)} mille`);
    n %= 1000;
  }
  if (n > 0) parts.push(below1000(n, true));
  return (value < 0 ? "moins " : "") + parts.join(" ");
}
