/** Partie harmonique par HPSS (librosa.effects.harmonic, noyaux médians 31, masque doux p = 2). */
import { slidingMedian } from './median';
import { magnitude, istft, stft } from './stft';

const KERNEL = 31;
const N_FFT = 2048;
const HOP = 512;

export function harmonic(y: Float32Array, margin = 2.0): Float32Array {
  const spec = stft(y, N_FFT, HOP, 'hann');
  const mag = magnitude(spec);
  const bins = mag.rows;
  const frames = mag.cols;
  const d = mag.data;
  const harm = new Float32Array(d.length);
  const perc = new Float32Array(d.length);
  for (let k = 0; k < bins; k++) {
    const off = k * frames;
    slidingMedian(frames, KERNEL, (i) => d[off + i], (i, m) => (harm[off + i] = m));
  }
  for (let t = 0; t < frames; t++) {
    slidingMedian(bins, KERNEL, (i) => d[i * frames + t], (i, m) => (perc[i * frames + t] = m));
  }
  const re = spec.re.data;
  const im = spec.im.data;
  for (let i = 0; i < d.length; i++) {
    const h = harm[i];
    const p = perc[i] * margin;
    const z = Math.max(h, p);
    let mask = 0;
    if (z > 1e-30) {
      const a = (h / z) ** 2;
      const b = (p / z) ** 2;
      mask = a / (a + b);
    }
    re[i] *= mask;
    im[i] *= mask;
  }
  return istft(spec, y.length);
}
