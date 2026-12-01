/**
 * Arrondi identique à `round()` de Python (valeur binaire exacte, égalité vers le pair),
 * nécessaire à la parité exacte avec le moteur de référence engine/guitarea/levels.
 */
export function pyRound(x: number, ndigits = 0): number {
  if (!Number.isFinite(x)) return x;
  const exact = Math.abs(x).toFixed(Math.min(100, ndigits + 60));
  const dot = exact.indexOf('.');
  const tail = exact.slice(dot + 1 + ndigits);
  let r = Number.parseFloat(Math.abs(x).toFixed(ndigits));
  if (/^50*$/.test(tail)) {
    // égalité exacte : toFixed arrondit vers le haut, Python vers le chiffre pair
    const kept = exact.slice(0, dot + 1 + ndigits).replace('.', '');
    const last = Number(kept[kept.length - 1]);
    if (last % 2 === 0) r = Number.parseFloat(exact.slice(0, ndigits > 0 ? dot + 1 + ndigits : dot));
  }
  const out = x < 0 ? -r : r;
  return out === 0 ? 0 : out;
}

/** `bisect.bisect_right` de Python. */
export function bisectRight(a: readonly number[], x: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (x < a[mid]) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** `statistics.median` de Python. */
export function median(values: number[]): number {
  const d = [...values].sort((a, b) => a - b);
  const n = d.length;
  const i = Math.floor(n / 2);
  return n % 2 === 1 ? d[i] : (d[i - 1] + d[i]) / 2;
}

/** Modulo positif (`%` de Python sur des entiers). */
export function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

/** Comparaison lexicographique de tuples (nombres, booléens, chaînes) comme Python. */
export function cmpTuple(a: readonly (number | boolean | string)[], b: readonly (number | boolean | string)[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = typeof a[i] === 'boolean' ? Number(a[i]) : a[i];
    const y = typeof b[i] === 'boolean' ? Number(b[i]) : b[i];
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return a.length - b.length;
}
