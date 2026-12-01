import { defineConfig, devices } from '@playwright/test';

/**
 * Tests de bout en bout de Guit Area (lot 4).
 * Serveur : `vite preview` sur un build de production en mode navigateur (VITE_ANALYSIS_MODE=browser,
 * lot 8 : analyse dans le navigateur, aucun moteur ; le morceau de démo reste servi par /learn/demo).
 * Mêmes en-têtes COOP/COEP que vercel.json (vite.config.ts).
 * - En local : `npx playwright test` construit puis sert l'appli.
 * - En CI : le build est fait avant (E2E_SKIP_BUILD=1), on ne lance que `npm run preview`.
 */
const PORT = Number(process.env.E2E_PORT ?? 4173);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const preview = `npm run preview -- --port ${PORT} --strictPort --host 127.0.0.1`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'fr-FR',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Lecture audio sans geste préalable (Web Audio / Tone.js) en headless.
        launchOptions: {
          args: ['--autoplay-policy=no-user-gesture-required'],
          // Navigateur déjà installé (ex. version de Playwright différente) : E2E_CHROMIUM_PATH=/chemin/chrome
          executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
        },
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: process.env.E2E_SKIP_BUILD ? preview : `npm run build && ${preview}`,
        url: BASE_URL,
        env: { VITE_ANALYSIS_MODE: 'browser', VITE_USE_FIXTURE: '0' },
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        stdout: 'pipe',
      },
});
