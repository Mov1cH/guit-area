import { expect, type Locator, type Page } from '@playwright/test';

/** Identifiants de test du contrat agents (CONTRAT-AGENTS.md). */
export const tid = (page: Page, id: string): Locator => page.getByTestId(id);

export const LEVELS = ['beginner', 'easy', 'intermediate', 'advanced'] as const;
export type LevelName = (typeof LEVELS)[number];

/** Symbole d'accord du contrat : C, F#m, Bb7, Em7, D/F#, Cadd9, N... */
export const CHORD_RE = /\b([A-G][#b♯♭]?[a-zA-Z0-9+°ø()#b]*(?:\/[A-G][#b]?)?|N)\b/;

/**
 * Vrai si l'élément est dans l'état « actif / sélectionné ».
 * Accepte les conventions courantes (bouton bascule, onglet, radio, Radix) pour ne pas
 * dépendre d'un choix d'implémentation du lot 3.
 */
export async function isActive(el: Locator): Promise<boolean> {
  return el.evaluate((node) => {
    const attr = (n: string) => node.getAttribute(n);
    if (attr('aria-pressed') === 'true' || attr('aria-selected') === 'true' || attr('aria-checked') === 'true') {
      return true;
    }
    if (attr('aria-current') && attr('aria-current') !== 'false') return true;
    // Lot 3 : boucle `data-loop-state=off|armed|on`, lecture `aria-label` Lire/Pause.
    const loop = attr('data-loop-state');
    if (loop !== null) return loop === 'on' || loop === 'armed';
    if (attr('data-testid') === 'play-button' && /pause/i.test(attr('aria-label') ?? node.textContent ?? '')) return true;
    const state = attr('data-state');
    if (state === 'on' || state === 'active' || state === 'checked') return true;
    if (node instanceof HTMLInputElement && (node.type === 'radio' || node.type === 'checkbox')) return node.checked;
    const inner = node.querySelector('input[type=radio],input[type=checkbox]');
    return inner instanceof HTMLInputElement ? inner.checked : false;
  });
}

export async function expectActive(el: Locator, active = true): Promise<void> {
  await expect.poll(() => isActive(el), { message: `état actif attendu : ${active}` }).toBe(active);
}

/** Valeur numérique d'un contrôle : <input>, <select>, role=slider (aria-valuenow), ou enfant slider. */
export async function controlValue(el: Locator): Promise<number> {
  return el.evaluate((node) => {
    const pick = (n: Element): string | null => {
      if (n instanceof HTMLInputElement || n instanceof HTMLSelectElement) return n.value;
      return n.getAttribute('aria-valuenow');
    };
    let raw = pick(node);
    if (raw === null) {
      const inner = node.querySelector('input,select,[role=slider]');
      raw = inner ? pick(inner) : null;
    }
    if (raw === null) raw = node.textContent ?? '';
    const m = String(raw).match(/-?\d+(\.\d+)?/);
    if (!m) return Number.NaN;
    const v = Number(m[0]);
    return v <= 2 ? Math.round(v * 100) : v; // 0.5 -> 50 si exprimé en facteur
  });
}

/** Élément focalisable à l'intérieur d'un contrôle (lui-même s'il l'est déjà). */
export async function focusControl(el: Locator): Promise<void> {
  const inner = el.locator('input,select,[role=slider]').first();
  if ((await inner.count()) > 0) await inner.focus();
  else await el.focus();
}

/** Retire le focus des contrôles pour que les raccourcis globaux (Espace, L, 1-4) s'appliquent. */
export async function blurAll(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

/** Fichier MP3 minimal (en-tête ID3 + trames vides) : suffisant pour la validation côté client. */
export function fakeMp3(): Buffer {
  const id3 = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x64]);
  return Buffer.concat([id3, frame, frame, frame]);
}

export async function gotoLearnDemo(page: Page): Promise<void> {
  await page.goto('/learn/demo');
  await expect(tid(page, 'learn-screen')).toBeVisible();
}

/** WAV synthétique (sinus, PCM 16 bits mono) généré dans le test : aucun fichier audio dans le dépôt. */
export function synthWav(seconds = 3, sampleRate = 22050, freq = 196): Buffer {
  const n = Math.round(seconds * sampleRate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sampleRate, 24);
  b.writeUInt32LE(sampleRate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * freq * i) / sampleRate)), 44 + i * 2);
  return b;
}
