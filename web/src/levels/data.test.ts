/** Les JSON de données sont partagés avec le moteur Python : copies identiques (npm run sync-levels-data). */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ENGINE_DATA = resolve(__dirname, '../../../engine/guitarea/levels/data');
const LOCAL_DATA = resolve(__dirname, 'data');
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

describe('données partagées avec engine/guitarea/levels/data', () => {
  it.each(['chord_shapes.json', 'strum_patterns.json'])('%s : somme SHA-256 identique (sinon npm run sync-levels-data)', (f) => {
    expect(sha(resolve(LOCAL_DATA, f))).toBe(sha(resolve(ENGINE_DATA, f)));
  });
});
