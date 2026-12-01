/**
 * Filtres médians glissants (scipy.ndimage.median_filter, mode 'reflect' : d c b a | a b c d | d c b a).
 * Fenêtre triée maintenue par insertion / suppression : O(n × k).
 */

function reflectIndex(i: number, n: number): number {
  // reflect « demi-échantillon » de scipy
  while (i < 0 || i >= n) {
    if (i < 0) i = -i - 1;
    if (i >= n) i = 2 * n - i - 1;
  }
  return i;
}

function insertSorted(win: Float64Array, len: number, v: number): void {
  let lo = 0;
  let hi = len;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (win[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  win.copyWithin(lo + 1, lo, len);
  win[lo] = v;
}

function removeSorted(win: Float64Array, len: number, v: number): void {
  let lo = 0;
  let hi = len;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (win[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  win.copyWithin(lo, lo + 1, len);
}

/**
 * Médiane glissante de taille impaire `k` sur une suite lue par `get(i)` (0..n-1), écrite par `put(i, m)`.
 */
export function slidingMedian(n: number, k: number, get: (i: number) => number, put: (i: number, m: number) => void): void {
  const half = k >> 1;
  const win = new Float64Array(k);
  let len = 0;
  for (let j = -half; j <= half; j++) insertSorted(win, len++, get(reflectIndex(j, n)));
  put(0, win[half]);
  for (let i = 1; i < n; i++) {
    removeSorted(win, len--, get(reflectIndex(i - half - 1, n)));
    insertSorted(win, len++, get(reflectIndex(i + half, n)));
    put(i, win[half]);
  }
}
