/**
 * Horloge de transport : position dans le morceau (secondes « morceau ») à partir d'une
 * source de temps réel (secondes « horloge », ex. AudioContext.currentTime).
 *
 *   position = ancre + (now() - départ) × vitesse
 *
 * Elle gère vitesse, boucle A-B et fin de morceau ; c'est elle qui pilote l'affichage
 * (accords, rythme, tablature) et sur laquelle se recalent les lecteurs audio.
 * Sans audio (mode démo), elle fonctionne seule avec performance.now().
 */

export interface LoopRange {
  a: number;
  b: number;
}

export interface TickResult {
  position: number;
  /** La boucle vient de revenir en A : les lecteurs audio doivent se recaler. */
  wrapped: boolean;
  /** Fin du morceau atteinte (hors boucle) : la lecture s'est arrêtée. */
  ended: boolean;
}

export const MIN_LOOP_SEC = 0.25;
export const SPEED_MIN = 0.5;
export const SPEED_MAX = 1;

export class TransportClock {
  private anchorPos = 0;
  private anchorTime = 0;
  private _playing = false;
  private _rate = 1;
  private _loop: LoopRange | null = null;

  constructor(
    private now: () => number,
    private _duration: number,
  ) {}

  get playing() {
    return this._playing;
  }
  get rate() {
    return this._rate;
  }
  get loop() {
    return this._loop;
  }
  get duration() {
    return this._duration;
  }

  setSource(now: () => number) {
    const pos = this.rawPosition();
    this.now = now;
    this.anchor(pos);
  }

  /** Position sans repli de boucle ni borne. */
  private rawPosition(): number {
    if (!this._playing) return this.anchorPos;
    const elapsed = this.now() - this.anchorTime;
    if (elapsed <= 0) return this.anchorPos; // départ programmé (décompte)
    return this.anchorPos + elapsed * this._rate;
  }

  /** Secondes d'horloge avant le départ effectif (décompte en cours), 0 sinon. */
  get startsIn(): number {
    if (!this._playing) return 0;
    return Math.max(0, this.anchorTime - this.now());
  }

  private anchor(pos: number) {
    this.anchorPos = pos;
    this.anchorTime = this.now();
  }

  get position(): number {
    return this.fold(this.rawPosition());
  }

  private fold(raw: number): number {
    const l = this._loop;
    if (l && raw >= l.b) {
      const len = l.b - l.a;
      return l.a + ((raw - l.a) % len);
    }
    return Math.max(0, Math.min(this._duration, raw));
  }

  /** À appeler à chaque image : applique boucle et fin, renvoie l'état. */
  tick(): TickResult {
    const raw = this.rawPosition();
    const l = this._loop;
    if (this._playing && l && raw >= l.b) {
      const pos = this.fold(raw);
      this.anchor(pos);
      return { position: pos, wrapped: true, ended: false };
    }
    if (this._playing && raw >= this._duration) {
      this._playing = false;
      this.anchorPos = this._duration;
      return { position: this._duration, wrapped: false, ended: true };
    }
    return { position: this.fold(raw), wrapped: false, ended: false };
  }

  /** Lance la lecture, éventuellement à un instant futur `at` (temps d'horloge) pour un décompte. */
  play(at?: number) {
    if (this._playing) return;
    let pos = this.anchorPos;
    if (pos >= this._duration) pos = this._loop ? this._loop.a : 0;
    this._playing = true;
    this.anchorPos = pos;
    this.anchorTime = at ?? this.now();
  }

  /** Temps d'horloge actuel de la source. */
  clockNow(): number {
    return this.now();
  }

  pause() {
    if (!this._playing) return;
    const pos = this.position;
    this._playing = false;
    this.anchorPos = pos;
  }

  seek(pos: number) {
    const p = Math.max(0, Math.min(this._duration, pos));
    this.anchor(p);
  }

  setRate(rate: number) {
    const r = Math.max(SPEED_MIN, Math.min(SPEED_MAX, rate));
    if (this.startsIn > 0) {
      this._rate = r; // décompte en cours : l'ancre reste programmée
      return;
    }
    const pos = this.rawPosition();
    this._rate = r;
    this.anchor(pos);
  }

  setLoop(loop: LoopRange | null) {
    if (loop) {
      const a = Math.max(0, Math.min(loop.a, loop.b));
      const b = Math.min(this._duration, Math.max(loop.a, loop.b));
      if (b - a < MIN_LOOP_SEC) return;
      this._loop = { a, b };
      const pos = this.position;
      if (pos < a || pos >= b) this.anchor(a);
    } else {
      this._loop = null;
    }
  }
}

/**
 * Machine à états du bouton boucle (touche L) : 1er appui = point A, 2e = point B (boucle active),
 * 3e = boucle effacée.
 */
export type LoopState = { kind: 'off' } | { kind: 'armed'; a: number } | { kind: 'on'; a: number; b: number };

export function nextLoopState(state: LoopState, position: number): LoopState {
  switch (state.kind) {
    case 'off':
      return { kind: 'armed', a: position };
    case 'armed':
      // B au même endroit que A (ex. deux appuis sur L à l'arrêt) : on annule.
      if (Math.abs(position - state.a) < MIN_LOOP_SEC) return { kind: 'off' };
      return { kind: 'on', a: Math.min(state.a, position), b: Math.max(state.a, position) };
    case 'on':
      return { kind: 'off' };
  }
}

/** Temps (battements) compris dans ]from, to] — pour le métronome à ordonnancement anticipé. */
export function beatsInWindow(beats: number[], from: number, to: number): number[] {
  const out: number[] = [];
  for (const b of beats) {
    if (b > from && b <= to) out.push(b);
    else if (b > to) break;
  }
  return out;
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
