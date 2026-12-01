/** Matrice dense (lignes × colonnes) en Float32Array, rangée par ligne. */
export class Matrix {
  readonly rows: number;
  readonly cols: number;
  readonly data: Float32Array;

  constructor(rows: number, cols: number, data?: Float32Array) {
    this.rows = rows;
    this.cols = cols;
    this.data = data ?? new Float32Array(rows * cols);
  }

  get(r: number, c: number): number {
    return this.data[r * this.cols + c];
  }

  set(r: number, c: number, v: number): void {
    this.data[r * this.cols + c] = v;
  }

  row(r: number): Float32Array {
    return this.data.subarray(r * this.cols, (r + 1) * this.cols);
  }

  column(c: number): Float64Array {
    const out = new Float64Array(this.rows);
    for (let r = 0; r < this.rows; r++) out[r] = this.data[r * this.cols + c];
    return out;
  }

  /** Copie des colonnes [0, n). */
  sliceCols(n: number): Matrix {
    const m = new Matrix(this.rows, n);
    for (let r = 0; r < this.rows; r++) m.row(r).set(this.data.subarray(r * this.cols, r * this.cols + n));
    return m;
  }

  /** Copie des lignes [a, b). */
  sliceRows(a: number, b: number): Matrix {
    return new Matrix(b - a, this.cols, this.data.slice(a * this.cols, b * this.cols));
  }

  max(): number {
    let m = -Infinity;
    for (let i = 0; i < this.data.length; i++) if (this.data[i] > m) m = this.data[i];
    return m;
  }

  static vstack(parts: Matrix[]): Matrix {
    const cols = Math.min(...parts.map((p) => p.cols));
    const rows = parts.reduce((s, p) => s + p.rows, 0);
    const out = new Matrix(rows, cols);
    let r0 = 0;
    for (const p of parts) {
      for (let r = 0; r < p.rows; r++) out.row(r0 + r).set(p.data.subarray(r * p.cols, r * p.cols + cols));
      r0 += p.rows;
    }
    return out;
  }
}

/** Normalise chaque colonne (norme L2), comme `f / (‖f‖ + 1e-9)`. */
export function normalizeColumnsL2(m: Matrix): Matrix {
  const out = new Matrix(m.rows, m.cols, m.data.slice());
  for (let c = 0; c < m.cols; c++) {
    let s = 0;
    for (let r = 0; r < m.rows; r++) s += m.data[r * m.cols + c] ** 2;
    const n = Math.sqrt(s) + 1e-9;
    for (let r = 0; r < m.rows; r++) out.data[r * m.cols + c] /= n;
  }
  return out;
}

export function median(values: ArrayLike<number>): number {
  const a = Float64Array.from(values).sort();
  const n = a.length;
  if (n === 0) return NaN;
  return n % 2 ? a[(n - 1) / 2] : 0.5 * (a[n / 2 - 1] + a[n / 2]);
}

export function mean(values: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i];
  return values.length ? s / values.length : NaN;
}

/** Percentile linéaire (comme numpy.percentile). */
export function percentile(values: ArrayLike<number>, q: number): number {
  const a = Float64Array.from(values).sort();
  if (a.length === 0) return NaN;
  const pos = ((a.length - 1) * q) / 100;
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, a.length - 1);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

export function std(values: ArrayLike<number>, ddof = 0): number {
  const m = mean(values);
  let s = 0;
  for (let i = 0; i < values.length; i++) s += (values[i] - m) ** 2;
  return Math.sqrt(s / Math.max(values.length - ddof, 1));
}
