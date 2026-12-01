import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { synthWav, tid } from './helpers';

/**
 * Téléchargement consenti du modèle de séparation, puis analyse séparée, avec le faux modèle ONNX
 * des tests du moteur (sans poids). Demande une construction où la séparation est configurée :
 *
 *   VITE_ANALYSIS_MODE=browser VITE_SEPARATION_MODEL_URL=https://modeles.example/htdemucs.onnx \
 *     VITE_SEPARATION_MODEL_SIZE_MB=80 npx vite build --outDir <dossier>
 *   npx vite preview --outDir <dossier> --port 4199 --strictPort --host 127.0.0.1
 *   E2E_SEPARATION=1 E2E_BASE_URL=http://127.0.0.1:4199 npx playwright test separation-download
 *
 * L'hôte du modèle est simulé (page.route) avec les en-têtes CORS exigés par COEP require-corp.
 */
const MODEL_URL = 'https://modeles.example/htdemucs.onnx';
const SHOTS = process.env.E2E_SHOTS;

test.describe('Séparation : modèle téléchargé seulement après accord', () => {
  test.skip(!process.env.E2E_SEPARATION, 'construction avec VITE_SEPARATION_MODEL_URL requise');
  test.setTimeout(180_000);

  test('aucune requête avant le clic, puis modèle en cache et analyse séparée', async ({ page, baseURL }) => {
    const model = readFileSync(new URL('../src/engine/separation/fixtures/fake-htdemucs.onnx', import.meta.url));
    const modelRequests: string[] = [];
    const external: string[] = [];
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (url.protocol.startsWith('http') && url.origin !== new URL(baseURL!).origin && r.url() !== MODEL_URL) external.push(r.url());
    });
    await page.route(MODEL_URL, (route) => {
      modelRequests.push(route.request().method());
      return route.fulfill({
        status: 200,
        body: model,
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(model.length),
          'access-control-allow-origin': '*',
          'access-control-expose-headers': 'Content-Length',
        },
      });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const sw = page.getByRole('switch', { name: /Séparer les instruments/ });
    await expect(sw).not.toBeChecked();
    await sw.click();
    const download = page.getByRole('button', { name: 'Télécharger le modèle d’environ 80 Mo' });
    await expect(download).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/v8-home-separation-1440.png` });
    expect(modelRequests).toEqual([]);

    await download.click();
    await expect(page.getByText(/Modèle prêt/)).toBeVisible();
    expect(modelRequests).toEqual(['GET']);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/v8-home-model-ready-1440.png` });

    // Rechargement : le modèle est retrouvé en Cache Storage, sans nouvelle requête.
    await page.reload();
    await expect(page.getByText(/Modèle prêt/)).toBeVisible();
    expect(modelRequests).toEqual(['GET']);

    await tid(page, 'file-input').setInputFiles({ name: 'separe.wav', mimeType: 'audio/wav', buffer: synthWav(10) });
    await tid(page, 'consent-checkbox').click();
    await tid(page, 'analyze-button').click();
    await expect(page).toHaveURL(/\/learn\/[0-9a-f]{64}$/, { timeout: 150_000 });
    await expect(tid(page, 'current-chord')).toBeVisible();
    const hash = page.url().split('/').pop()!;
    const backend = await page.evaluate(
      (key) =>
        new Promise<string>((resolve, reject) => {
          const open = indexedDB.open('guitarea');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const get = open.result.transaction('docs').objectStore('docs').get(key);
            get.onsuccess = () => resolve(get.result.meta.backends.separation);
          };
        }),
      hash,
    );
    expect(backend).not.toBe('none');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/v8-learn-separated-1440.png` });

    expect(modelRequests).toEqual(['GET']);
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
  });
});
