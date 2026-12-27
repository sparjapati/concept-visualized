/** 1234567 → "1.2 M", 45000 → "45 k". */
export function lines(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} k`;
  return `${Math.round(n)}`;
}

/** Seconds as "45 s" or, from two minutes, "2.5 min". */
export const secs = (s: number) => (s >= 120 ? `${(s / 60).toFixed(1)} min` : s < 10 ? `${s.toFixed(1)} s` : `${Math.round(s)} s`);
