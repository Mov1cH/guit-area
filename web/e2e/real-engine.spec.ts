import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { expect, test } from '@playwright/test';
import { blurAll, expectActive, tid } from './helpers';

/**
 * Vérification du vrai moteur navigateur sur un morceau synthétique réaliste (guitare Karplus-Strong,
 * basse, batterie), généré hors dépôt par engine/bench/synth.py avec ses vérités terrain :
 *
 *   python -m bench.synth --n 1 --out <dossier>
 *   E2E_REAL_WAV=<dossier>/synth00.wav [E2E_SHOTS=<dossier captures>] npx playwright test real-engine
 *
 * Sans E2E_REAL_WAV, le test est ignoré (aucun fichier audio dans le dépôt).
 */
const WAV = process.env.E2E_REAL_WAV;
const SHOTS = process.env.E2E_SHOTS;

/** « A:min7 » (Harte) → racine en demi-tons et famille (maj/min) pour une comparaison tolérante. */
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function rootOf(s: string): number | null {
  const m = /^([A-G])([#b]?)/.exec(s);
  if (!m) return null;
  return (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? 11 : 0)) % 12;
}
const harteMinor = (s: string) => /:(min|dim|hdim)/.test(s);
const symbolMinor = (s: string) => /^[A-G][#b]?(m(?!aj)|dim|°|ø)/.test(s);

test.describe('Moteur réel dans le navigateur', () => {
  test.skip(!WAV, 'E2E_REAL_WAV non défini');
  test.setTimeout(300_000);

  test('analyse un morceau synthétique : accords et tempo réels, niveaux, lecture', async ({ page, baseURL }) => {
    const wavPath = WAV!;
    const truth = JSON.parse(readFileSync(wavPath.replace(/\.wav$/, '.json'), 'utf8')) as { bpm: number; durationSec: number };
    const lab = readFileSync(wavPath.replace(/\.wav$/, '.lab'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => l.split('\t'))
      .map(([s, e, label]) => ({ start: Number(s), end: Number(e), label }))
      .filter((c) => c.label !== 'N');

    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    const external: string[] = [];
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (url.protocol.startsWith('http') && url.origin !== new URL(baseURL!).origin) external.push(r.url());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/v8-home-1440.png` });

    const name = basename(wavPath, '.wav');
    await tid(page, 'file-input').setInputFiles(wavPath);
    await tid(page, 'consent-checkbox').click();
    const t0 = Date.now();
    await tid(page, 'analyze-button').click();
    await expect(page).toHaveURL(/\/analysis\//);
    await expect(tid(page, 'analysis-progress')).toBeVisible();
    if (SHOTS) {
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${SHOTS}/v8-analysis-1440.png` });
    }
    await expect(page).toHaveURL(/\/learn\/[0-9a-f]{64}$/, { timeout: 280_000 });
    const elapsed = (Date.now() - t0) / 1000;
    await expect(tid(page, 'current-chord')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);

    // Document réel, lu dans IndexedDB.
    const hash = page.url().split('/').pop()!;
    const doc = await page.evaluate(
      (key) =>
        new Promise<{ tempo: { bpm: number }; chords: { start: number; end: number; symbol: string }[]; meta: { engineVersion: string } }>(
          (resolve, reject) => {
            const open = indexedDB.open('guitarea');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const get = open.result.transaction('docs').objectStore('docs').get(key);
              get.onsuccess = () => resolve(get.result);
              get.onerror = () => reject(get.error);
            };
          },
        ),
      hash,
    );
    expect(doc.meta.engineVersion).not.toBe('stub-0');

    // Accord estimé au milieu de chaque segment de la vérité terrain.
    let roots = 0;
    let exact = 0;
    for (const c of lab) {
      const mid = (c.start + c.end) / 2;
      const got = doc.chords.find((d) => d.start <= mid && mid < d.end)?.symbol ?? 'N';
      if (rootOf(got) === rootOf(c.label.split(':')[0])) {
        roots++;
        if (symbolMinor(got) === harteMinor(c.label)) exact++;
      }
    }
    const bpm = doc.tempo.bpm;
    const tempoOk = [1, 2, 0.5].some((k) => Math.abs(bpm - truth.bpm * k) / (truth.bpm * k) < 0.04);
    const report = {
      file: name,
      durationSec: truth.durationSec,
      analysisSec: Number(elapsed.toFixed(1)),
      realtimeFactor: Number((truth.durationSec / elapsed).toFixed(1)),
      bpm: { truth: truth.bpm, estimated: bpm },
      chords: { segments: lab.length, rootMatch: roots, rootAndQualityMatch: exact },
      estimated: doc.chords.map((c) => `${c.start.toFixed(1)} ${c.symbol}`).join(' · '),
    };
    test.info().annotations.push({ type: 'mesure', description: JSON.stringify(report) });
    console.log(JSON.stringify(report, null, 2));
    expect(tempoOk, `tempo ${bpm} vs ${truth.bpm}`).toBe(true);
    expect(roots / lab.length).toBeGreaterThanOrEqual(0.75);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/v8-learn-intermediate-1440.png` });

    // Niveaux : débutant puis avancé.
    await tid(page, 'level-beginner').click();
    await expectActive(tid(page, 'level-beginner'));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/v8-learn-beginner-1440.png` });
    await tid(page, 'level-advanced').click();
    await expectActive(tid(page, 'level-advanced'));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/v8-learn-advanced-1440.png` });

    // Lecture de l'audio d'origine (IndexedDB → blob:) : l'accord en cours avance.
    const current = tid(page, 'current-chord');
    const first = (await current.innerText()).trim();
    await blurAll(page);
    await page.keyboard.press('Space');
    await expectActive(tid(page, 'play-button'));
    await expect.poll(async () => (await current.innerText()).trim(), { timeout: 30_000 }).not.toBe(first);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/v8-learn-playing-1440.png` });
    await page.keyboard.press('Space');

    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });
});
