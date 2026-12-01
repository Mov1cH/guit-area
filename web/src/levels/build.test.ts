import type { Level } from '@/lib/analysis';
import fixture from '../../../fixtures/analysis.sample.json';
import { buildLevels, transposeLevel } from './index';
import { clearCaches } from './harmony';
import { makeDoc, song4min } from './testDocs';

function validate(lvl: Level) {
  expect(Object.keys(lvl).sort()).toEqual(['arpeggios', 'capo', 'chords', 'defaultTempoPct', 'rhythm', 'transpose', 'warnings']);
  expect([60, 75, 90, 100]).toContain(lvl.defaultTempoPct);
  for (const c of lvl.chords) {
    expect(c.end).toBeGreaterThan(c.start);
    if (c.shape === null) expect(c.symbol).toBe('N');
    else expect(c.shape.frets).toHaveLength(6);
  }
  for (const r of lvl.rhythm) expect(r.pattern).toHaveLength(r.subdivision);
  for (const a of lvl.arpeggios) for (const n of a.notes) expect(['p', 'i', 'm', 'a']).toContain(n.finger);
}

describe('buildLevels', () => {
  it('fixture : forme du résultat et contenu attendu', () => {
    const levels = buildLevels(fixture);
    Object.values(levels).forEach(validate);
    expect(levels.beginner.chords.map((c) => c.symbol)).toEqual(['G', 'D', 'Em', 'C', 'G', 'D', 'C', 'D']);
    expect(levels.intermediate.rhythm[0].name).toBe('Folk de base : B B H H B H');
    expect(levels.advanced.chords[1].symbol).toBe('D/F#');
  });

  it('pur et déterministe', () => {
    const before = JSON.stringify(fixture);
    expect(buildLevels(fixture)).toEqual(buildLevels(JSON.parse(before)));
    expect(JSON.stringify(fixture)).toBe(before);
  });

  it('documents vides ou sans grille', () => {
    for (const doc of [{}, { chords: [] }, { chords: [{ start: 0, end: 2, symbol: 'C' }] }]) Object.values(buildLevels(doc)).forEach(validate);
    expect(buildLevels({ chords: [{ start: 0, end: 2, symbol: 'C' }] }).beginner.warnings).toContain('no_beat_grid');
  });

  it('rhythm[].style = arpeggio : arpège proposé en Intermédiaire et Avancé seulement', () => {
    const doc = makeDoc(['G', 'C'], {
      rhythm: [{ sectionIndex: 0, subdivision: 8, pattern: 'D-DU-UDU', accents: [0], style: 'arpeggio' }],
      arpeggios: [{ sectionIndex: 0, pickingPattern: 'p-i-m-a-m-i' }],
    });
    const levels = buildLevels(doc);
    expect(levels.intermediate.rhythm[0]).toMatchObject({ style: 'arpeggio' });
    expect(levels.advanced.rhythm[0]).toMatchObject({ style: 'arpeggio' });
    expect(levels.beginner.rhythm[0]).not.toHaveProperty('style');
    expect(levels.intermediate.arpeggios[0].picking).toBe('p-i-m-a-m-i');
    const strum = buildLevels(makeDoc(['G'], { rhythm: [{ sectionIndex: 0, subdivision: 8, pattern: 'D-D-D-D-', accents: [], style: 'strum' }] }));
    expect(strum.advanced.rhythm[0]).not.toHaveProperty('style');
  });

  it('transposeLevel avec et sans doc', () => {
    const lvl = buildLevels(fixture).beginner;
    const up = transposeLevel(lvl, 1, fixture);
    expect(up.capo).toBe(1);
    expect(up.chords.slice(0, 4).map((c) => c.soundingSymbol)).toEqual(['Ab', 'Eb', 'Fm', 'Db']);
    const down = transposeLevel(lvl, -2);
    expect(down.warnings).toContain('arpeggios_need_doc');
    expect(down.chords[0].soundingSymbol).toBe('F');
    expect(() => transposeLevel(lvl, 7)).toThrow(RangeError);
  });

  it('performance : < 50 ms pour 4 minutes (caches vidés)', () => {
    const doc = song4min();
    buildLevels(doc);
    let best = Infinity;
    for (let i = 0; i < 5; i++) {
      clearCaches();
      const t0 = performance.now();
      const levels = buildLevels(doc);
      best = Math.min(best, performance.now() - t0);
      Object.values(levels).forEach(validate);
    }
    expect(best).toBeLessThan(50);
  });
});
