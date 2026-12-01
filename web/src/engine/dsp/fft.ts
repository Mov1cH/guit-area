/** FFT réelle (fft.js, MIT) avec cache par taille. Convention numpy : X[k] = Σ x[n] e^{-2iπkn/N}. */
import FFT from 'fft.js';

const cache = new Map<number, RealFFT>();

export class RealFFT {
  readonly size: number;
  readonly bins: number;
  private readonly fft: FFT;
  private readonly out: Float64Array;
  private readonly full: Float64Array;
  private readonly tmp: Float64Array;

  private constructor(size: number) {
    this.size = size;
    this.bins = size / 2 + 1;
    this.fft = new FFT(size);
    this.out = new Float64Array(2 * size);
    this.full = new Float64Array(2 * size);
    this.tmp = new Float64Array(2 * size);
  }

  static get(size: number): RealFFT {
    let f = cache.get(size);
    if (!f) {
      f = new RealFFT(size);
      cache.set(size, f);
    }
    return f;
  }

  /** Spectre des `bins` premières fréquences, entrelacé (ré, im). Valable jusqu'au prochain appel. */
  forward(input: Float64Array): Float64Array {
    this.fft.realTransform(this.out, input);
    return this.out;
  }

  /** Inverse d'un demi-spectre entrelacé (bins valeurs complexes) → signal réel de taille `size`. */
  inverse(half: Float64Array, output: Float64Array): void {
    const n = this.size;
    const full = this.full;
    for (let k = 0; k < this.bins; k++) {
      full[2 * k] = half[2 * k];
      full[2 * k + 1] = half[2 * k + 1];
    }
    for (let k = this.bins; k < n; k++) {
      full[2 * k] = half[2 * (n - k)];
      full[2 * k + 1] = -half[2 * (n - k) + 1];
    }
    this.fft.inverseTransform(this.tmp, full);
    for (let i = 0; i < n; i++) output[i] = this.tmp[2 * i];
  }
}

export function nextPow2(n: number): number {
  return 2 ** Math.ceil(Math.log2(Math.max(1, n)));
}
