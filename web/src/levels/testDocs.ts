/** Documents de test (équivalent de engine/tests/levels/conftest.py). */
export function makeDoc(
  symbols: string[],
  opts: { bpm?: number; beatsPerChord?: number; sig?: string; key?: unknown; rhythm?: unknown[]; arpeggios?: unknown[] } = {},
): Record<string, unknown> {
  const { bpm = 120, beatsPerChord = 4, sig = '4/4', key = null, rhythm = [], arpeggios = [] } = opts;
  const beat = 60 / bpm;
  const num = Number(sig.split('/')[0]);
  const nBeats = symbols.length * beatsPerChord;
  const beats = Array.from({ length: nBeats }, (_, i) => i * beat);
  const dur = nBeats * beat;
  return {
    schemaVersion: 1,
    song: { id: 'sha256:test', title: 'test', durationSec: dur },
    stems: [],
    tempo: { bpm, timeSignature: sig, beats, downbeats: beats.filter((_, i) => i % num === 0) },
    key,
    sections: [{ label: 'verse', start: 0, end: dur }],
    chords: symbols.map((s, i) => ({ start: i * beatsPerChord * beat, end: (i + 1) * beatsPerChord * beat, symbol: s,
      confidence: 0.9, userEdited: false })),
    rhythm,
    arpeggios,
    levels: {},
    meta: {},
  };
}

/** Morceau synthétique de 4 minutes (mêmes ordres de grandeur que le test Python). */
export function song4min(): Record<string, unknown> {
  const bpm = 96;
  const dur = 240;
  const beat = 60 / bpm;
  const beats = Array.from({ length: Math.floor(dur / beat) }, (_, i) => i * beat);
  const pool = ['G', 'D/F#', 'Em7', 'Cadd9', 'Am7', 'Bm', 'C', 'D', 'F#m7b5', 'B7', 'Ebmaj7', 'Fsus4', 'A9', 'Gm6'];
  const lens = [1, 2, 2, 4, 4, 8];
  const chords = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let t = 0; t < dur - 1e-6; ) {
    const d = beat * lens[Math.floor(rnd() * lens.length)];
    chords.push({ start: t, end: Math.min(dur, t + d), symbol: pool[Math.floor(rnd() * pool.length)] });
    t += d;
  }
  return {
    song: { durationSec: dur },
    tempo: { bpm, timeSignature: '4/4', beats, downbeats: beats.filter((_, i) => i % 4 === 0) },
    key: { tonic: 'G', mode: 'major' },
    sections: Array.from({ length: 8 }, (_, i) => ({ label: 'section', start: i * 30, end: i * 30 + 30 })),
    chords,
    rhythm: Array.from({ length: 8 }, (_, i) => ({ sectionIndex: i, subdivision: 16, pattern: 'D---D-U--UD-D-U-', accents: [0] })),
    arpeggios: [{ sectionIndex: 1, pickingPattern: 'p-i-m-a-m-i' }],
  };
}
