import { describe, expect, it } from 'vitest';
import { analyzeAudio } from '../analyze';
import type { StepName } from '../types';
import { majminAccuracy, renderSong, type SynthChord } from './synth';

const C = (root: number, minor = false): SynthChord => ({ root, minor });

describe('analyse de bout en bout sur audio synthétique', () => {
  const cases: { name: string; prog: SynthChord[]; bpm: number; tonic: string; mode: string }[] = [
    { name: 'Sol majeur 100 BPM', prog: [C(7), C(2), C(4, true), C(0)], bpm: 100, tonic: 'G', mode: 'major' },
    { name: 'La mineur 126 BPM', prog: [C(9, true), C(5), C(0), C(4)], bpm: 126, tonic: 'A', mode: 'minor' },
  ];
  for (const c of cases) {
    it(c.name, async () => {
      const song = renderSong(c.prog, c.bpm, 16, c.bpm);
      const steps: StepName[] = [];
      const doc = await analyzeAudio({ channels: [song.audio], sampleRate: song.sampleRate, title: c.name, fileHash: 'abc' }, (s) => {
        if (steps.at(-1) !== s) steps.push(s);
      });
      expect(steps).toEqual(['decode', 'separate', 'tempo', 'key', 'chords', 'rhythm', 'arpeggios', 'levels', 'encode']);
      expect(Math.abs(doc.tempo.bpm - c.bpm) / c.bpm).toBeLessThan(0.02);
      expect(majminAccuracy(song.chords, doc.chords)).toBeGreaterThanOrEqual(70);
      expect(doc.key.tonic).toBe(c.tonic);
      expect(doc.key.mode).toBe(c.mode);
      expect(doc.levels).toEqual({});
      expect(doc.song.id).toBe('sha256:abc');
      expect(doc.sections.length).toBeGreaterThan(0);
      expect(doc.rhythm.length).toBeGreaterThan(0);
      expect(doc.meta.backends.separation).toBe('none');
    }, 60000);
  }

  it('annulation via AbortSignal', async () => {
    const song = renderSong([C(0)], 120, 4);
    const ctrl = new AbortController();
    const run = analyzeAudio({ channels: [song.audio], sampleRate: song.sampleRate, title: 't', fileHash: 'h' }, (s) => {
      if (s === 'tempo') ctrl.abort();
    }, ctrl.signal);
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });
});
