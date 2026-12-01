/**
 * Écoute de l'onglet pendant que la vidéo joue dans le lecteur YouTube officiel.
 *
 * Garde-fous (docs/plan-import-youtube.md §3.3) : l'audio n'existe qu'en mémoire, le temps de
 * l'analyse ; il n'est jamais écrit dans IndexedDB, le cache ou un fichier, ni envoyé, ni exporté ;
 * pas de séparation des instruments sur ce son. Seul le document d'analyse est gardé.
 */

/** Durée maximale acceptée (s) : au-delà, la mémoire et le temps d'écoute deviennent déraisonnables. */
export const MAX_CAPTURE_SEC = 15 * 60;
/** Écart (s) entre la position attendue et celle du lecteur au-delà duquel on se recale (saut, pub). */
const RESYNC_SEC = 0.5;
/** Si le lecteur n'avance plus pendant ce temps (s) alors que du son arrive, on n'écrit plus (pub, attente). */
const STALL_SEC = 1;

/**
 * Tampon indexé sur le temps de la vidéo : chaque bloc capté est écrit à la position que le lecteur
 * indique, ce qui gère pauses, retours en arrière et sauts sans décaler la grille.
 */
export class CaptureBuffer {
  readonly data: Float32Array;
  private readonly covered: Uint8Array;
  private cursor: number | null = null;
  private lastVideoTime = -1;
  private samplesSinceAdvance = 0;

  constructor(
    readonly durationSec: number,
    readonly sampleRate: number,
  ) {
    this.data = new Float32Array(Math.ceil(durationSec * sampleRate));
    this.covered = new Uint8Array(Math.ceil(durationSec));
  }

  /** `videoTime` : position du lecteur à la réception du bloc ; `playing` : lecture normale à vitesse 1. */
  push(chunk: Float32Array, videoTime: number, playing: boolean) {
    if (!playing) {
      this.cursor = null;
      return;
    }
    if (videoTime !== this.lastVideoTime) {
      this.lastVideoTime = videoTime;
      this.samplesSinceAdvance = 0;
    } else {
      this.samplesSinceAdvance += chunk.length;
      if (this.samplesSinceAdvance > STALL_SEC * this.sampleRate) {
        this.cursor = null;
        return;
      }
    }
    const expected = Math.round(videoTime * this.sampleRate) - chunk.length;
    if (this.cursor === null || Math.abs(this.cursor - expected) > RESYNC_SEC * this.sampleRate) this.cursor = Math.max(0, expected);
    const start = this.cursor;
    const n = Math.min(chunk.length, this.data.length - start);
    if (n <= 0) return;
    this.data.set(n === chunk.length ? chunk : chunk.subarray(0, n), start);
    this.cursor = start + chunk.length;
    const s0 = Math.floor(start / this.sampleRate);
    const s1 = Math.min(this.covered.length - 1, Math.floor((start + n - 1) / this.sampleRate));
    for (let s = s0; s <= s1; s++) this.covered[s] = 1;
  }

  /** Part de la vidéo déjà écoutée (0..1). */
  get coverage(): number {
    if (!this.covered.length) return 0;
    let c = 0;
    for (const v of this.covered) c += v;
    return c / this.covered.length;
  }

  get coveredSec(): number {
    return this.coverage * this.durationSec;
  }
}

const WORKLET = `
class GuitAreaCapture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(4096); this.n = 0; }
  process(inputs) {
    const input = inputs[0];
    if (input && input.length) {
      const len = input[0].length;
      for (let i = 0; i < len; i++) {
        let v = 0;
        for (let c = 0; c < input.length; c++) v += input[c][i];
        this.buf[this.n++] = v / input.length;
        if (this.n === this.buf.length) {
          this.port.postMessage(this.buf, [this.buf.buffer]);
          this.buf = new Float32Array(4096);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('guitarea-capture', GuitAreaCapture);
`;

export type CaptureErrorCode = 'denied' | 'noAudio' | 'unsupported';

export class CaptureError extends Error {
  constructor(readonly code: CaptureErrorCode) {
    super(code);
  }
}

export interface TabCaptureHooks {
  /** Position du lecteur et état « lecture normale à vitesse 1 ». */
  read: () => { time: number; playing: boolean };
  /** L'utilisateur a arrêté le partage depuis le navigateur. */
  onEnded: () => void;
  onChunk?: () => void;
}

/** Démarre la capture de l'onglet (demande l'autorisation). Renvoie une fonction d'arrêt. */
export async function startTabCapture(buffer: CaptureBuffer | ((sampleRate: number) => CaptureBuffer), hooks: TabCaptureHooks) {
  if (!navigator.mediaDevices?.getDisplayMedia) throw new CaptureError('unsupported');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      systemAudio: 'exclude',
    } as DisplayMediaStreamOptions);
  } catch {
    throw new CaptureError('denied');
  }
  // La vidéo de l'écran n'est pas utilisée : on la coupe tout de suite.
  stream.getVideoTracks().forEach((t) => t.stop());
  const [track] = stream.getAudioTracks();
  if (!track) {
    stream.getTracks().forEach((t) => t.stop());
    throw new CaptureError('noAudio');
  }

  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const buf = typeof buffer === 'function' ? buffer(ctx.sampleRate) : buffer;
  const source = ctx.createMediaStreamSource(new MediaStream([track]));
  const node = new AudioWorkletNode(ctx, 'guitarea-capture', { numberOfOutputs: 1 });
  // Sortie muette : le son capté ne doit pas être rejoué (il serait capté à nouveau).
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(node).connect(mute).connect(ctx.destination);
  node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
    const { time, playing } = hooks.read();
    buf.push(data, time, playing);
    hooks.onChunk?.();
  };
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    node.port.onmessage = null;
    source.disconnect();
    node.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };
  track.addEventListener('ended', () => {
    stop();
    hooks.onEnded();
  });
  return { buffer: buf, stop };
}
