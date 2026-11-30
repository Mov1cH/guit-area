import { barAt, beatsUntil, forSection, indexAt, mapRhythm, sectionIndexAt, stepAt } from './timeline';
import type { Tempo } from './analysis';

const tempo: Tempo = {
  bpm: 96,
  timeSignature: '4/4',
  beats: Array.from({ length: 32 }, (_, i) => i * 0.625),
  downbeats: [0, 2.5, 5, 7.5, 10, 12.5, 15, 17.5],
};

describe('mapRhythm', () => {
  it('croches : comptage « 1 et 2 et » et coups', () => {
    const steps = mapRhythm({ pattern: 'D-DU-UDU', subdivision: 8, accents: [0, 4] });
    expect(steps.map((s) => s.count)).toEqual(['1', 'et', '2', 'et', '3', 'et', '4', 'et']);
    expect(steps.map((s) => s.stroke)).toEqual(['down', 'rest', 'down', 'up', 'rest', 'up', 'down', 'up']);
    expect(steps.filter((s) => s.accent).map((s) => s.index)).toEqual([0, 4]);
    expect(steps.filter((s) => s.onBeat).length).toBe(4);
  });
  it('doubles croches : « 1 e et a », étouffés', () => {
    const steps = mapRhythm({ pattern: 'D---x-U--UD-D-U-', subdivision: 16, accents: [] });
    expect(steps.slice(0, 4).map((s) => s.count)).toEqual(['1', 'e', 'et', 'a']);
    expect(steps[4]).toMatchObject({ count: '2', stroke: 'mute' });
    expect(steps[6].stroke).toBe('up');
  });
  it('complète un motif trop court par des silences', () => {
    expect(mapRhythm({ pattern: 'D', subdivision: 4, accents: [] }).map((s) => s.stroke)).toEqual(['down', 'rest', 'rest', 'rest']);
  });
});

describe('positions', () => {
  it('barAt suit les premiers temps et extrapole', () => {
    expect(barAt(tempo, 3)).toMatchObject({ index: 1, start: 2.5, end: 5 });
    expect(barAt(tempo, 3.75).phase).toBeCloseTo(0.5);
    expect(barAt(tempo, 21).index).toBe(8);
  });
  it('stepAt donne le pas actif', () => {
    expect(stepAt(tempo, 8, 0)).toBe(0);
    expect(stepAt(tempo, 8, 0.32)).toBe(1);
    expect(stepAt(tempo, 16, 2.5 + 2.49)).toBe(15);
  });
  it('indexAt / sectionIndexAt', () => {
    const chords = [
      { start: 0, end: 2 },
      { start: 2, end: 4 },
      { start: 5, end: 6 },
    ];
    expect(indexAt(chords, 0)).toBe(0);
    expect(indexAt(chords, 2)).toBe(1);
    expect(indexAt(chords, 4.5)).toBe(-1);
    const sections = [
      { label: 'verse' as const, start: 0, end: 10 },
      { label: 'chorus' as const, start: 10, end: 20 },
    ];
    expect(sectionIndexAt(sections, 12)).toBe(1);
    expect(sectionIndexAt(sections, 25)).toBe(1);
  });
  it('beatsUntil compte les temps avant le changement', () => {
    expect(beatsUntil(tempo.beats, 0, 2.5)).toBe(4);
    expect(beatsUntil(tempo.beats, 1.3, 2.5)).toBe(2);
  });
  it('forSection retombe sur la section précédente', () => {
    const items = [{ sectionIndex: 0 }, { sectionIndex: 2 }];
    expect(forSection(items, 1)).toBe(items[0]);
    expect(forSection(items, 2)).toBe(items[1]);
    expect(forSection([], 0)).toBeNull();
  });
});
