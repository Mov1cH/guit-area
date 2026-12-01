import { expect, test, type Page } from '@playwright/test';
import {
  blurAll,
  CHORD_RE,
  controlValue,
  expectActive,
  focusControl,
  gotoLearnDemo,
  LEVELS,
  tid,
} from './helpers';

// Écran d'apprentissage sur le morceau de démo (intégré au mode navigateur) :
// F-NIV-01/04/05 (niveaux, touches 1-4), F-LEC-01..05 (lecture, boucle, vitesse), F-ANA-08 (accord courant).

/** Ce qui doit changer d'un niveau à l'autre : capo, accord courant et suivant. */
async function levelSignature(page: Page): Promise<string> {
  const parts = await Promise.all(
    ['capo-indicator', 'current-chord', 'next-chord'].map(async (id) => {
      const el = tid(page, id);
      return (await el.count()) > 0 ? ((await el.first().innerText()).trim() || '∅') : '∅';
    }),
  );
  return parts.join(' | ');
}

test.describe('Écran Apprendre (démo)', () => {
  test.beforeEach(async ({ page }) => {
    await gotoLearnDemo(page);
  });

  test("l'accord en cours est affiché", async ({ page }) => {
    const current = tid(page, 'current-chord');
    await expect(current).toBeVisible();
    await expect(current).toHaveText(CHORD_RE);
    await expect(tid(page, 'next-chord')).toBeVisible();
    await expect(tid(page, 'capo-indicator')).toBeVisible();
  });

  test('changement de niveau au clavier (1-4) : le niveau actif et le capo/les accords se mettent à jour', async ({ page }) => {
    const signatures = new Set<string>();
    for (const [i, level] of LEVELS.entries()) {
      await blurAll(page);
      await page.keyboard.press(String(i + 1));
      await expectActive(tid(page, `level-${level}`));
      for (const other of LEVELS.filter((l) => l !== level)) {
        await expectActive(tid(page, `level-${other}`), false);
      }
      signatures.add(await levelSignature(page));
    }
    // Débutant et avancé ne peuvent pas afficher le même capo + les mêmes accords sur la démo
    // (G D/F# Em7 Cadd9 : les formes sont simplifiées en débutant).
    expect(signatures.size, [...signatures].join('\n')).toBeGreaterThan(1);
  });

  test('changement de niveau à la souris', async ({ page }) => {
    await tid(page, 'level-advanced').click();
    await expectActive(tid(page, 'level-advanced'));
    const advanced = await levelSignature(page);

    await tid(page, 'level-beginner').click();
    await expectActive(tid(page, 'level-beginner'));
    await expectActive(tid(page, 'level-advanced'), false);
    await expect.poll(() => levelSignature(page)).not.toBe(advanced);
  });

  test("Espace lance la lecture et l'accord en cours change", async ({ page }) => {
    const current = tid(page, 'current-chord');
    const first = (await current.innerText()).trim();
    await blurAll(page);
    await page.keyboard.press('Space');
    await expectActive(tid(page, 'play-button'));
    // Démo : décompte d'une mesure (~4 temps) puis un accord toutes les 2,5 s à 100 % (~4 s à 60 %).
    await expect.poll(async () => (await current.innerText()).trim(), { timeout: 20_000 }).not.toBe(first);

    await blurAll(page);
    await page.keyboard.press('Space');
    await expectActive(tid(page, 'play-button'), false);
  });

  test('L active puis désactive la boucle', async ({ page }) => {
    const loop = tid(page, 'loop-button');
    await expectActive(loop, false);
    await blurAll(page);
    await page.keyboard.press('l');
    await expectActive(loop);
    await blurAll(page);
    await page.keyboard.press('l');
    await expectActive(loop, false);
  });

  test('la vitesse se règle entre 50 % et 100 %', async ({ page }) => {
    const speed = tid(page, 'speed-control');
    await expect(speed).toBeVisible();
    const initial = await controlValue(speed);
    expect(initial).toBeGreaterThanOrEqual(50);
    expect(initial).toBeLessThanOrEqual(100);

    await focusControl(speed);
    await page.keyboard.press('Home');
    await expect.poll(() => controlValue(speed)).toBe(50);
    await page.keyboard.press('ArrowLeft'); // pas en dessous de 50 %
    await expect.poll(() => controlValue(speed)).toBe(50);

    await page.keyboard.press('End');
    await expect.poll(() => controlValue(speed)).toBe(100);
    await page.keyboard.press('ArrowRight'); // pas au-dessus de 100 %
    await expect.poll(() => controlValue(speed)).toBe(100);
  });
});
