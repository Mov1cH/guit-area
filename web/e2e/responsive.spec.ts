import { expect, test, type Page } from '@playwright/test';
import { gotoLearnDemo, tid } from './helpers';

// Mobile 375 px : aucun défilement horizontal de la page.
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => {
    const root = document.documentElement;
    return Math.max(root.scrollWidth, document.body.scrollWidth) - root.clientWidth;
  });
}

test('accueil à 375 px : pas de défilement horizontal', async ({ page }) => {
  await page.goto('/');
  await expect(tid(page, 'dropzone')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('apprendre (démo) à 375 px : pas de défilement horizontal', async ({ page }) => {
  await gotoLearnDemo(page);
  // < 768 px : panneaux en onglets (lot 3), on ne vérifie que l'absence de débordement.
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});
