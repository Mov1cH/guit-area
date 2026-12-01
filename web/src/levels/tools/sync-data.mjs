// Copie les données versionnées du moteur de référence (engine/guitarea/levels/data/) vers
// web/src/levels/data/. Source unique : ne jamais éditer les copies à la main.
// Usage : npm run sync-levels-data   (le test data.test.ts vérifie que les sommes SHA-256 sont identiques)
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DATA_FILES = ['chord_shapes.json', 'strum_patterns.json'];
const here = dirname(fileURLToPath(import.meta.url));
export const SOURCE_DIR = join(here, '../../../../engine/guitarea/levels/data');
export const TARGET_DIR = join(here, '../data');

mkdirSync(TARGET_DIR, { recursive: true });
for (const f of DATA_FILES) {
  copyFileSync(join(SOURCE_DIR, f), join(TARGET_DIR, f));
  console.log(`copié : ${f}`);
}
