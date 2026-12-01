/**
 * STFT / iSTFT à la manière de torch.stft/istft (fenêtre de Hann périodique, center=True,
 * pad « reflect », normalized=True) et pré/post-traitement spectral de HTDemucs
 * (demucs/htdemucs.py : _spec, _ispec, partie complexe en canaux « CaC »).
 */
import { RealFFT } from '../dsp/fft';
import { hann } from '../dsp/window';

export const NFFT = 4096;
export const HOP = 1024;
export const FREQS = NFFT / 2; // la dernière case de fréquence est retirée

/** Pad « reflect » (numpy/torch : sans répéter le bord). */
export function reflectPad(x: Float32Array, left: number, right: number): Float32Array {
  const n = x.length;
  const out = new Float32Array(n + left + right);
  for (let i = 0; i < out.length; i++) {
    let j = i - left;
    // réflexion répétée si le pad dépasse la longueur
    while (j < 0 || j >= n) j = j < 0 ? -j : 2 * (n - 1) - j;
    out[i] = x[j];
  }
  return out;
}

/** torch.stft(x, NFFT, HOP, hann, center=True, reflect, normalized=True) → (re, im) [freq][frame]. */
export function torchStft(x: Float32Array, nFft = NFFT, hop = HOP): { re: Float32Array[]; im: Float32Array[]; frames: number } {
  const padded = reflectPad(x, nFft / 2, nFft / 2);
  const frames = 1 + Math.floor(x.length / hop);
  const bins = nFft / 2 + 1;
  const w = hann(nFft);
  const fft = RealFFT.get(nFft);
  const scale = 1 / Math.sqrt(nFft);
  const re = Array.from({ length: bins }, () => new Float32Array(frames));
  const im = Array.from({ length: bins }, () => new Float32Array(frames));
  const buf = new Float64Array(nFft);
  for (let t = 0; t < frames; t++) {
    const o = t * hop;
    for (let i = 0; i < nFft; i++) buf[i] = padded[o + i] * w[i];
    const X = fft.forward(buf);
    for (let k = 0; k < bins; k++) {
      re[k][t] = X[2 * k] * scale;
      im[k][t] = X[2 * k + 1] * scale;
    }
  }
  return { re, im, frames };
}

/** torch.istft(normalized=True, center=True, length) avec normalisation par Σ fenêtre². */
export function torchIstft(re: Float32Array[], im: Float32Array[], length: number, nFft = NFFT, hop = HOP): Float32Array {
  const frames = re[0].length;
  const bins = nFft / 2 + 1;
  const w = hann(nFft);
  const fft = RealFFT.get(nFft);
  const total = nFft + hop * (frames - 1);
  const acc = new Float64Array(total);
  const wsum = new Float64Array(total);
  const half = new Float64Array(2 * bins);
  const frame = new Float64Array(nFft);
  const scale = Math.sqrt(nFft);
  for (let t = 0; t < frames; t++) {
    for (let k = 0; k < bins; k++) {
      half[2 * k] = re[k][t];
      half[2 * k + 1] = k === 0 || k === bins - 1 ? 0 : im[k][t];
    }
    fft.inverse(half, frame);
    const o = t * hop;
    for (let i = 0; i < nFft; i++) {
      acc[o + i] += frame[i] * scale * w[i];
      wsum[o + i] += w[i] * w[i];
    }
  }
  const out = new Float32Array(length);
  const start = nFft / 2;
  for (let i = 0; i < length; i++) {
    const j = start + i;
    if (j < total) out[i] = wsum[j] > 1e-11 ? acc[j] / wsum[j] : 0;
  }
  return out;
}

/** HTDemucs._spec : canaux (C) × T → tenseur CaC [2C, FREQS, le] aplati, avec le = ceil(T / HOP). */
export function specCac(channels: Float32Array[]): { data: Float32Array; frames: number } {
  const T = channels[0].length;
  const le = Math.ceil(T / HOP);
  const pad = (HOP / 2) * 3;
  const C = channels.length;
  const data = new Float32Array(2 * C * FREQS * le);
  channels.forEach((x, c) => {
    const z = torchStft(reflectPad(x, pad, pad + le * HOP - T));
    for (let part = 0; part < 2; part++) {
      const src = part === 0 ? z.re : z.im;
      const base = (2 * c + part) * FREQS * le;
      for (let f = 0; f < FREQS; f++) data.set(src[f].subarray(2, 2 + le), base + f * le);
    }
  });
  return { data, frames: le };
}

/** HTDemucs._ispec pour un tenseur CaC [2C, FREQS, le] (aplati, à partir de `offset`) → C canaux de `length` échantillons. */
export function ispecCac(data: Float32Array, offset: number, channelCount: number, frames: number, length: number): Float32Array[] {
  const pad = (HOP / 2) * 3;
  const le = HOP * Math.ceil(length / HOP) + 2 * pad;
  const out: Float32Array[] = [];
  for (let c = 0; c < channelCount; c++) {
    const re: Float32Array[] = [];
    const im: Float32Array[] = [];
    for (let part = 0; part < 2; part++) {
      const dst = part === 0 ? re : im;
      const base = offset + (2 * c + part) * FREQS * frames;
      for (let f = 0; f <= FREQS; f++) {
        const row = new Float32Array(frames + 4); // 2 trames nulles de chaque côté
        if (f < FREQS) row.set(data.subarray(base + f * frames, base + (f + 1) * frames), 2);
        dst.push(row);
      }
    }
    out.push(torchIstft(re, im, le).slice(pad, pad + length));
  }
  return out;
}
