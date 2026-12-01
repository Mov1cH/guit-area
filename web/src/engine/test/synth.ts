/**
 * Synthèse minimale pour les tests (port réduit de engine/bench/synth.py) :
 * accords grattés en Karplus-Strong, basse additive, grosse caisse / caisse claire / charleston.
 */
export interface SynthChord {
  root: number; // classe de hauteur
  minor: boolean;
}

export interface SynthSong {
  audio: Float32Array;
  sampleRate: number;
  bpm: number;
  /** Accord de référence par mesure (4 temps). */
  chords: { start: number; end: number; root: number; minor: boolean }[];
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function pluck(freq: number, dur: number, sr: number, rand: () => number): Float32Array {
  const n = Math.floor(dur * sr);
  const period = Math.max(2, Math.round(sr / freq));
  const buf = Float32Array.from({ length: period }, () => rand() * 2 - 1);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = i % period;
    out[i] = buf[j];
    buf[j] = 0.996 * 0.5 * (buf[j] + buf[(j + 1) % period]);
  }
  return out;
}

function add(dst: Float32Array, src: Float32Array, at: number, gain: number) {
  for (let i = 0; i < src.length && at + i < dst.length; i++) if (at + i >= 0) dst[at + i] += gain * src[i];
}

export function renderSong(progression: SynthChord[], bpm: number, bars: number, seed = 1, sr = 22050): SynthSong {
  const rand = rng(seed);
  const beat = 60 / bpm;
  const total = Math.ceil(bars * 4 * beat * sr) + sr;
  const audio = new Float32Array(total);
  const chords: SynthSong['chords'] = [];
  const kick = Float32Array.from({ length: Math.floor(0.15 * sr) }, (_, i) => Math.sin(2 * Math.PI * 60 * (i / sr)) * Math.exp(-i / (0.03 * sr)));
  const noise = (len: number, decay: number) => Float32Array.from({ length: Math.floor(len * sr) }, (_, i) => (rand() * 2 - 1) * Math.exp(-i / (decay * sr)));
  for (let b = 0; b < bars; b++) {
    const c = progression[b % progression.length];
    const t0 = b * 4 * beat;
    chords.push({ start: t0, end: t0 + 4 * beat, root: c.root, minor: c.minor });
    const third = c.minor ? 3 : 4;
    const voicing = [40 + ((c.root - 4 + 12) % 12), 7, 12, 12 + third, 19, 24].map((v, i) => (i === 0 ? v : 40 + ((c.root - 4 + 12) % 12) + v));
    for (let s = 0; s < 8; s++) {
      // grattage en croches, bas / haut
      const at = t0 + (s * beat) / 2;
      const order = s % 2 === 0 ? voicing : [...voicing].reverse();
      order.forEach((m, k) => add(audio, pluck(hz(m), beat * 0.9, sr, rand), Math.round((at + k * 0.008) * sr), s % 2 === 0 ? 0.14 : 0.09));
    }
    const bass = Float32Array.from({ length: Math.floor(beat * 1.9 * sr) }, (_, i) => {
      const f = hz(28 + ((c.root - 4 + 12) % 12));
      return (Math.sin(2 * Math.PI * f * (i / sr)) + 0.3 * Math.sin(4 * Math.PI * f * (i / sr))) * Math.exp(-i / (0.6 * sr));
    });
    add(audio, bass, Math.round(t0 * sr), 0.25);
    add(audio, bass, Math.round((t0 + 2 * beat) * sr), 0.25);
    for (let q = 0; q < 4; q++) {
      const at = Math.round((t0 + q * beat) * sr);
      add(audio, q % 2 === 0 ? kick : noise(0.12, 0.03), at, q % 2 === 0 ? 0.6 : 0.3);
      add(audio, noise(0.04, 0.008), at, 0.1);
      add(audio, noise(0.04, 0.008), at + Math.round((beat / 2) * sr), 0.07);
    }
  }
  return { audio, sampleRate: sr, bpm, chords };
}

/** Recouvrement majmin (fondamentale + tierce) pondéré par la durée, en %. */
export function majminAccuracy(ref: SynthSong['chords'], est: { start: number; end: number; symbol: string }[]): number {
  const NAMES: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  let ok = 0;
  let total = 0;
  for (const r of ref) {
    for (let t = r.start; t < r.end; t += 0.05) {
      total++;
      const e = est.find((c) => c.start <= t && t < c.end);
      const m = e?.symbol.match(/^([A-G][#b]?)(m(?!aj))?/);
      if (m && NAMES[m[1]] === r.root && Boolean(m[2]) === r.minor) ok++;
    }
  }
  return (100 * ok) / Math.max(total, 1);
}
