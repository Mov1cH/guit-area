/**
 * Rééchantillonnage polyphase par sinus cardinal fenêtré (Kaiser), rapport rationnel exact.
 * Remplace soxr_hq de librosa (qualité comparable : bande passante 95 %, réjection ~ -90 dB).
 */
import { besselI0 } from './window';

const ZEROS = 32; // passages par zéro de part et d'autre (à la fréquence la plus basse)
const ROLLOFF = 0.95;
const BETA = 9.0;

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

interface Kernel {
  up: number;
  down: number;
  half: number; // demi-longueur en échantillons d'entrée
  taps: Float64Array[]; // une table par phase
}

const kernels = new Map<string, Kernel>();

function kernel(up: number, down: number): Kernel {
  const key = `${up}/${down}`;
  const cached = kernels.get(key);
  if (cached) return cached;
  const cutoff = (ROLLOFF * 0.5) / Math.max(up, down); // en fraction de la fréquence suréchantillonnée
  const half = Math.ceil((ZEROS * Math.max(up, down)) / up); // en échantillons d'entrée
  const i0b = besselI0(BETA);
  const taps: Float64Array[] = [];
  for (let phase = 0; phase < up; phase++) {
    const t = new Float64Array(2 * half + 1);
    for (let j = -half; j <= half; j++) {
      // position (en échantillons suréchantillonnés) entre la sortie et l'entrée j
      const x = j * up - phase;
      const span = half * up;
      if (Math.abs(x) > span) continue;
      const arg = 2 * cutoff * x;
      const sinc = arg === 0 ? 1 : Math.sin(Math.PI * arg) / (Math.PI * arg);
      const r = x / span;
      const win = besselI0(BETA * Math.sqrt(Math.max(0, 1 - r * r))) / i0b;
      t[j + half] = 2 * cutoff * sinc * win * up;
    }
    taps.push(t);
  }
  const k = { up, down, half, taps };
  kernels.set(key, k);
  return k;
}

/** Rééchantillonne `y` de `srIn` vers `srOut` (longueur de sortie = ceil(n × srOut / srIn)). */
export function resample(y: Float32Array, srIn: number, srOut: number): Float32Array {
  if (srIn === srOut) return y.slice();
  const g = gcd(Math.round(srIn), Math.round(srOut));
  const up = Math.round(srOut) / g;
  const down = Math.round(srIn) / g;
  const k = kernel(up, down);
  const nOut = Math.ceil((y.length * up) / down);
  const out = new Float32Array(nOut);
  const n = y.length;
  for (let m = 0; m < nOut; m++) {
    const pos = m * down; // position suréchantillonnée
    const i = Math.floor(pos / up);
    const phase = pos - i * up;
    const taps = k.taps[phase];
    let acc = 0;
    const j0 = Math.max(-k.half, -i);
    const j1 = Math.min(k.half, n - 1 - i);
    // entrée i + j ; poids de l'écart (j*up - phase)
    for (let j = j0; j <= j1; j++) acc += y[i + j] * taps[j + k.half];
    out[m] = acc;
  }
  return out;
}

/** Moyenne des canaux (librosa.to_mono). */
export function toMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0].slice();
  const n = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(n);
  for (const c of channels) for (let i = 0; i < n; i++) out[i] += c[i];
  for (let i = 0; i < n; i++) out[i] /= channels.length;
  return out;
}
