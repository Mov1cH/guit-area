import { describe, expect, it } from 'vitest';
import { patternFromBars, quantizeBar, roundHalfEven, extractRhythm } from '../analysis/rhythm';
import { labelSpans, segment } from '../analysis/sections';
import { classify, sectionStyles } from '../analysis/style';
import { Matrix } from '../dsp/matrix';
import { encodeWav16, parseWav } from '../wav';
import { runAnalysis, separationSupport, type ClientDeps, type WorkerLike } from '../client';
import { createWorkerHandler, type WorkerRequest, type WorkerResponse } from '../worker-core';
import { renderSong } from './synth';

describe('rythmique', () => {
  it('arrondi pair comme Python', () => {
    expect([0.5, 1.5, 2.5, -0.5, 2.4].map(roundHalfEven)).toEqual([0, 2, 2, -0, 2]);
  });

  it('quantifie une mesure en croches bas/haut avec accent', () => {
    const grid = [0, 0.5, 1, 1.5, 2];
    const times = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75];
    const onsets = { times, strengths: times.map((_, i) => (i === 0 ? 3 : 1)), muted: times.map(() => false) };
    const hits = quantizeBar(onsets, grid);
    expect([...hits.keys()]).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    expect(patternFromBars([hits, hits], 16)).toEqual({ subdivision: 8, pattern: 'DUDUDUDU', accents: [0] });
  });

  it('étouffés et doubles croches', () => {
    const grid = [0, 0.5, 1, 1.5, 2];
    const onsets = { times: [0, 0.125, 1], strengths: [1, 1, 1], muted: [false, false, true] };
    expect(patternFromBars([quantizeBar(onsets, grid)], 16)?.pattern).toBe('DU------x-------');
  });

  it('consensus par case : une mesure bruitée ne change pas le motif', () => {
    const grid = [0, 0.5, 1, 1.5, 2];
    const bar = (times: number[]) =>
      quantizeBar({ times, strengths: times.map(() => 1), muted: times.map(() => false) }, grid);
    const base = [0, 0.75, 1, 1.25, 1.75];
    const bars = [bar(base), bar([...base, 0.5]), bar(base.slice(1)), bar([...base, 0.25])];
    expect(patternFromBars(bars, 16)?.pattern).toBe('D--UDU-U');
  });

  it('motif par section', () => {
    const beats = Array.from({ length: 16 }, (_, i) => i * 0.5);
    const downbeats = beats.filter((_, i) => i % 4 === 0);
    const onsets = { times: beats, strengths: beats.map(() => 1), muted: beats.map(() => false) };
    const out = extractRhythm(onsets, beats, downbeats, [{ start: 0, end: 4 }, { start: 4, end: 8 }]);
    expect(out.map((r) => [r.sectionIndex, r.pattern])).toEqual([
      [0, 'D-D-D-D-'],
      [1, 'D-D-D-D-'],
    ]);
  });
});

describe('style grattage / arpège', () => {
  it('classe selon la médiane des hauteurs simultanées', () => {
    expect(classify([4, 5, 3, NaN])).toBe('strum');
    expect(classify([1, 1, 2])).toBe('arpeggio');
    expect(classify([5, NaN])).toBeNull();
    expect(sectionStyles([0, 1, 2, 5], [4, 4, 4, 1], [{ start: 0, end: 3 }, { start: 3, end: 6 }])).toEqual(['strum', null]);
  });
});

describe('sections', () => {
  it('étiquette refrain, couplet, intro et pont', () => {
    expect(labelSpans([0, 1, 2, 1, 2, 5, 2], [0.1, 0.3, 0.9, 0.3, 0.9, 0.5, 0.9])).toEqual(['intro', 'verse', 'chorus', 'verse', 'chorus', 'bridge', 'chorus']);
    expect(labelSpans([0], [1])).toEqual(['section']);
  });

  it('découpe deux blocs contrastés répétés', () => {
    const blocks = [0, 1, 0, 1];
    const n = blocks.length * 8;
    const f = new Matrix(2, n);
    const energy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const b = blocks[Math.floor(i / 8)];
      f.set(b, i, 1);
      energy[i] = b ? 0.4 : 0.1;
    }
    const bounds = Array.from({ length: n + 1 }, (_, i) => i * 2);
    const secs = segment(f, bounds, energy, n * 2);
    expect(secs.map((s) => s.start)).toEqual([0, 16, 32, 48]);
    expect(secs.map((s) => s.label)).toEqual(['verse', 'chorus', 'verse', 'chorus']);
  });
});

describe('WAV', () => {
  it('aller-retour 16 bits', () => {
    const ch = [Float32Array.from([0, 0.5, -0.5, 1]), Float32Array.from([0.25, -1, 0, 0])];
    const back = parseWav(encodeWav16(ch, 44100));
    expect(back.sampleRate).toBe(44100);
    back.channels.forEach((c, i) => c.forEach((v, j) => expect(v).toBeCloseTo(ch[i][j], 3)));
  });
});

/** Worker simulé : exécute le cœur du worker dans le même fil. */
function fakeWorker(): WorkerLike {
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    terminate: () => {},
    postMessage: (msg: WorkerRequest) => void handle(msg),
  };
  const handle = createWorkerHandler((m: WorkerResponse) => setTimeout(() => w.onmessage?.({ data: m } as MessageEvent<WorkerResponse>), 0));
  return w;
}

// jsdom : Blob.arrayBuffer absent.
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return new Promise<ArrayBuffer>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as ArrayBuffer);
      r.readAsArrayBuffer(this);
    });
  };
}

describe('client', () => {
  const song = renderSong([{ root: 0, minor: false }, { root: 7, minor: false }], 120, 8);
  const deps: ClientDeps = { decode: async () => ({ channels: [song.audio.slice()], sampleRate: song.sampleRate }), createWorker: fakeWorker };
  const file = new File([new Uint8Array([1, 2, 3])], 'Ma chanson.wav', { type: 'audio/wav' });

  it('décode, hache, analyse dans le worker et renvoie le fichier comme piste « other »', async () => {
    const seen = new Set<string>();
    const { doc, stems } = await runAnalysis(file, (s) => seen.add(s), undefined, {}, deps);
    expect(doc.song.id).toBe('sha256:039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81');
    expect(doc.song.title).toBe('Ma chanson');
    expect(stems.other).toBe(file);
    expect(Object.keys(stems)).toEqual(['other']);
    expect(seen.has('encode')).toBe(true);
  }, 60000);

  it('annulation', async () => {
    const ctrl = new AbortController();
    const run = runAnalysis(file, (s) => s === 'tempo' && ctrl.abort(), ctrl.signal, {}, deps);
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  }, 60000);

  it('séparation indisponible sans URL de modèle', () => {
    expect(separationSupport()).toEqual({ available: false, backend: null, modelSizeMb: null });
  });
});
