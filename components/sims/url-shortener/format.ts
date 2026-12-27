const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** 3.2K / 56.8B / 3.5T, then 8.4 × 10¹⁷ past a thousand trillion. */
export function big(x: number): string {
  if (!Number.isFinite(x)) return "∞";
  if (x < 1000) return String(Math.round(x));
  if (x < 1e15) return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(x);
  const e = Math.floor(Math.log10(x));
  const exp = String(e).split("").map((d) => SUPERSCRIPT[Number(d)]).join("");
  return `${(x / 10 ** e).toFixed(1)} × 10${exp}`;
}

/** A probability as a percentage that stays readable when tiny or nearly certain. */
export function pct(p: number): string {
  if (p <= 0) return "0%";
  if (p >= 1) return "100%";
  if (p > 0.9999) return "≈100%";
  if (p < 1e-6) return "< 0.0001%";
  return `${Number((p * 100).toPrecision(2))}%`;
}

export function tries(x: number): string {
  if (!Number.isFinite(x)) return "∞";
  return x < 10 ? x.toFixed(2) : big(x);
}
