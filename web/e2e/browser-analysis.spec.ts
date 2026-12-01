import { expect, test } from '@playwright/test';
import { synthWav, tid } from './helpers';

// Lot 8 : analyse 100 % dans le navigateur (site statique). Aucun serveur d'analyse, rien n'est envoyé.
test.describe('Analyse dans le navigateur', () => {
  test('dépôt d’un WAV synthétique → analyse → écran Apprendre, sans requête sortante', async ({ page, baseURL }) => {
    const outgoing: string[] = [];
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (r.method() !== 'GET' || (url.protocol.startsWith('http') && url.origin !== new URL(baseURL!).origin)) outgoing.push(`${r.method()} ${r.url()}`);
    });

    await page.goto('/');
    // En-têtes COOP/COEP (comme vercel.json) : threads WebAssembly possibles.
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
    await expect(page.getByText(/se fait dans ton navigateur/)).toBeVisible();
    await expect(page.getByRole('switch', { name: /Séparer les instruments/ })).not.toBeChecked();

    await tid(page, 'file-input').setInputFiles({ name: 'sinus-sol.wav', mimeType: 'audio/wav', buffer: synthWav() });
    await tid(page, 'consent-checkbox').click();
    await tid(page, 'analyze-button').click();

    await expect(page).toHaveURL(/\/analysis\//);
    await expect(tid(page, 'analysis-progress')).toBeVisible();
    await expect(page).toHaveURL(/\/learn\/[0-9a-f]{64}$/, { timeout: 60_000 });
    await expect(tid(page, 'learn-screen')).toBeVisible();
    await expect(tid(page, 'current-chord')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('sinus-sol');

    // Rechargement : le morceau et son audio viennent d'IndexedDB.
    await page.reload();
    await expect(tid(page, 'current-chord')).toBeVisible();
    await expect(page.getByText(/n’a pas été gardé/)).toHaveCount(0);

    // Morceaux en cours, puis suppression.
    await page.goto('/');
    await expect(page.getByRole('link', { name: /sinus-sol/ })).toBeVisible();
    await page.getByRole('button', { name: 'Supprimer « sinus-sol »' }).click();
    await page.getByRole('button', { name: 'Oui, supprimer' }).click();
    await expect(page.getByRole('link', { name: /sinus-sol/ })).toHaveCount(0);

    expect(outgoing).toEqual([]);
  });

  test('le même fichier déposé deux fois est rouvert sans nouvelle analyse', async ({ page }) => {
    const wav = { name: 'deux-fois.wav', mimeType: 'audio/wav', buffer: synthWav(2) };
    for (let i = 0; i < 2; i++) {
      await page.goto('/');
      await tid(page, 'file-input').setInputFiles(wav);
      await tid(page, 'consent-checkbox').click();
      await tid(page, 'analyze-button').click();
      await expect(page).toHaveURL(/\/learn\/[0-9a-f]{64}$/, { timeout: 60_000 });
    }
    await page.goto('/');
    await expect(page.getByRole('link', { name: /deux-fois/ })).toHaveCount(1);
  });
});
