import { expect, test } from '@playwright/test';
import { fakeMp3, tid } from './helpers';

// Accueil / import (F-IMP-01, F-IMP-02, conformité : déclaration d'usage personnel).
test.describe('Accueil et import', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(tid(page, 'dropzone')).toBeVisible();
  });

  test("le bouton Analyser reste désactivé tant que la case d'usage personnel n'est pas cochée", async ({ page }) => {
    const analyze = tid(page, 'analyze-button');
    const consent = tid(page, 'consent-checkbox');
    await expect(analyze).toBeDisabled();

    await tid(page, 'file-input').setInputFiles({ name: 'ma-chanson.mp3', mimeType: 'audio/mpeg', buffer: fakeMp3() });
    await expect(analyze).toBeDisabled();

    await consent.click(); // case Radix (role=checkbox)
    await expect(consent).toBeChecked();
    await expect(analyze).toBeEnabled();

    await consent.click();
    await expect(analyze).toBeDisabled();
  });

  test('un fichier .txt est refusé', async ({ page }) => {
    await tid(page, 'consent-checkbox').click();
    await expect(tid(page, 'consent-checkbox')).toBeChecked();
    await tid(page, 'file-input').setInputFiles({
      name: 'paroles.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('ceci n’est pas un fichier audio'),
    });
    await expect(tid(page, 'analyze-button')).toBeDisabled();
    // Message d'erreur visible (texte libre côté lot 3 : on cherche une alerte ou un message de format).
    const message = page
      .getByRole('alert')
      .or(page.getByText(/format|non (pris en charge|support[ée]|accept[ée])|refus|invalide/i))
      .first();
    await expect(message).toBeVisible();
  });
});
