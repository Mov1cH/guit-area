import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { gotoLearnDemo, tid } from './helpers';

// NF-04 : WCAG 2.2 AA. Aucun défaut « serious » ou « critical » détecté automatiquement.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const PAGES: { name: string; open: (page: import('@playwright/test').Page) => Promise<void> }[] = [
  {
    name: 'accueil',
    open: async (page) => {
      await page.goto('/');
      await expect(tid(page, 'dropzone')).toBeVisible();
    },
  },
  { name: 'apprendre (démo)', open: gotoLearnDemo },
];

for (const { name, open } of PAGES) {
  test(`accessibilité : ${name} sans violation sérieuse ou critique`, async ({ page }) => {
    await open(page);
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const blocking = results.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.impact} ${v.id} (${v.nodes.length}) : ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).slice(0, 5).join('\n  ')}`);
    expect(blocking, blocking.join('\n')).toEqual([]);
  });
}
