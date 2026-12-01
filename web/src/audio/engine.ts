/**
 * Moteur audio de l'écran d'apprentissage (Web Audio + Tone.js).
 *
 * - Une horloge unique (TransportClock) dont la source est AudioContext.currentTime corrigé
 *   de la latence de sortie : affichage et son partagent la même base de temps, d'où un
 *   décalage curseur/son de l'ordre d'une image (< 20 ms).
 * - Une piste = Tone.GrainPlayer (ralenti 50-100 % sans changer la hauteur, transposition
 *   par detune) → Tone.Channel (volume, muet, solo).
 * - Métronome ordonnancé à l'avance sur les temps détectés (suit la vitesse et la boucle).
 * - Sans fichiers audio (démo) ou sans Web Audio, l'horloge tourne seule sur performance.now().
 */
import type { StemName, Tempo } from '@/lib/analysis';
import { beatsInWindow, TransportClock, type LoopRange, type TickResult } from '@/lib/transport';
import { beatsPerBar } from '@/lib/timeline';

type ToneModule = typeof import('tone');
type Listener = (t: TickResult) => void;

const START_DELAY = 0.06; // marge d'ordonnancement (s)
const LOOKAHEAD = 0.2; // fenêtre d'anticipation du métronome (s d'horloge)

interface StemNode {
  player: import('tone').GrainPlayer;
  channel: import('tone').Channel;
}

/**
 * Secours sans modèle de séparation (morceau complet, stéréo) : « vocals » garde le centre du mix
 * filtré sur le registre de la voix (220-3 800 Hz) ; « novocals » retire le centre (effet karaoké)
 * en gardant les graves. Approximatif : tout ce qui est au centre suit la voix.
 */
export type VoiceFocus = 'off' | 'vocals' | 'novocals';

export interface MixerState {
  volume: number; // 0..1
  muted: boolean;
  solo: boolean;
}

const perfNow = () => performance.now() / 1000;

export class AudioEngine {
  readonly clock: TransportClock;
  private tone: ToneModule | null = null;
  private ctx: AudioContext | null = null;
  private stems = new Map<StemName, StemNode>();
  private listeners = new Set<Listener>();
  private raf = 0;
  private lastTick: TickResult = { position: 0, wrapped: false, ended: false };
  private metronomeOn = false;
  private clickSynth: import('tone').Synth | null = null;
  private lastScheduledBeat = -Infinity;
  private detuneCents = 0;
  private bus: import('tone').Gain | null = null;
  private focusGains: Record<'direct' | 'vocals' | 'side' | 'bass', GainNode> | null = null;
  private focus: VoiceFocus = 'off';

  constructor(
    duration: number,
    private tempo: Tempo,
  ) {
    this.clock = new TransportClock(perfNow, duration);
  }

  /* ───── Initialisation (sur geste utilisateur) ───── */

  private tonePromise: Promise<ToneModule> | null = null;

  /** Charge Tone.js (sans démarrer l'AudioContext : possible avant tout geste). */
  private ensureTone(): Promise<ToneModule> {
    this.tonePromise ??= import('tone').then((Tone) => (this.tone = Tone));
    return this.tonePromise;
  }

  /** Démarre l'AudioContext (à appeler sur un geste utilisateur). Renvoie false si Web Audio est indisponible. */
  async init(): Promise<boolean> {
    try {
      const Tone = await this.ensureTone();
      await Tone.start();
      if (!this.ctx) {
        const ctx = Tone.getContext().rawContext as AudioContext;
        this.ctx = ctx;
        const latency = () => ctx.outputLatency || ctx.baseLatency || 0;
        this.clock.setSource(() => ctx.currentTime - latency());
        this.clickSynth = new Tone.Synth({
          oscillator: { type: 'square' },
          envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 },
          volume: -10,
        }).toDestination();
      }
      return true;
    } catch {
      return false;
    }
  }

  get audioReady() {
    return this.ctx !== null;
  }

  /** Charge les pistes (URL → buffer décodé). Les pistes absentes sont ignorées. */
  async loadStems(urls: Partial<Record<StemName, string>>, mixer: Record<StemName, MixerState>): Promise<StemName[]> {
    const Tone = await this.ensureTone();
    const loaded: StemName[] = [];
    await Promise.all(
      (Object.entries(urls) as [StemName, string][]).map(async ([name, url]) => {
        const buffer = await Tone.ToneAudioBuffer.fromUrl(url);
        const channel = new Tone.Channel().connect(this.stemBus(Tone));
        const player = new Tone.GrainPlayer({ url: buffer, grainSize: 0.1, overlap: 0.05 }).connect(channel);
        player.playbackRate = this.clock.rate;
        player.detune = this.detuneCents;
        this.stems.set(name, { player, channel });
        this.applyMixer(name, mixer[name]);
        loaded.push(name);
      }),
    );
    return loaded;
  }

  /** Bus des pistes → traitement « voix » → sortie (construit une fois). */
  private stemBus(Tone: ToneModule) {
    if (this.bus) return this.bus;
    const ctx = Tone.getContext().rawContext as AudioContext;
    const bus = new Tone.Gain();
    const input = ctx.createGain();
    const out = ctx.createGain();
    Tone.connect(bus, input);
    Tone.connect(out, Tone.getDestination());
    const gain = (v: number) => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);
    input.connect(split);
    const mid = ctx.createGain();
    const side = ctx.createGain();
    const [lm, rm, ls, rs] = [gain(0.5), gain(0.5), gain(0.5), gain(-0.5)];
    split.connect(lm, 0).connect(mid);
    split.connect(rm, 1).connect(mid);
    split.connect(ls, 0).connect(side);
    split.connect(rs, 1).connect(side);
    const direct = gain(1);
    input.connect(direct).connect(out);
    // Voix en avant : centre filtré, sur les deux canaux.
    const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 220, Q: 0.7 });
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 3800, Q: 0.7 });
    const vocals = gain(0);
    mid.connect(hp).connect(lp).connect(vocals);
    vocals.connect(merge, 0, 0);
    vocals.connect(merge, 0, 1);
    // Sans voix : côtés (L-R) en opposition de phase, plus les graves du centre.
    const sideG = gain(0);
    const inv = gain(-1);
    side.connect(sideG);
    sideG.connect(merge, 0, 0);
    sideG.connect(inv).connect(merge, 0, 1);
    const bassLp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 150, Q: 0.7 });
    const bass = gain(0);
    mid.connect(bassLp).connect(bass);
    bass.connect(merge, 0, 0);
    bass.connect(merge, 0, 1);
    merge.connect(out);
    this.focusGains = { direct, vocals, side: sideG, bass };
    this.bus = bus;
    this.applyFocus();
    return bus;
  }

  /** Voix en avant / sans voix (secours approximatif sans séparation). */
  setVoiceFocus(mode: VoiceFocus) {
    this.focus = mode;
    this.applyFocus();
  }

  private applyFocus() {
    const g = this.focusGains;
    if (!g) return;
    const t = g.direct.context.currentTime;
    const set = (node: GainNode, v: number) => node.gain.setTargetAtTime(v, t, 0.03);
    set(g.direct, this.focus === 'off' ? 1 : 0);
    set(g.vocals, this.focus === 'vocals' ? 1.6 : 0);
    set(g.side, this.focus === 'novocals' ? 1.4 : 0);
    set(g.bass, this.focus === 'novocals' ? 1 : 0);
  }

  /* ───── Abonnement image par image ───── */

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  get position() {
    return this.lastTick.position;
  }

  private loop = () => {
    const t = this.clock.tick();
    this.lastTick = t;
    if (t.wrapped) this.lastScheduledBeat = (this.clock.loop?.a ?? 0) - 1e-3;
    if (t.ended) this.stopPlayers();
    this.scheduleClicks();
    this.listeners.forEach((l) => l(t));
    if (this.clock.playing) this.raf = requestAnimationFrame(this.loop);
    else this.raf = 0;
  };

  private kick() {
    if (!this.raf) this.raf = requestAnimationFrame(this.loop);
  }

  /** Émet l'état courant sans attendre une image (après seek en pause, etc.). */
  private emit() {
    this.lastTick = { position: this.clock.position, wrapped: false, ended: false };
    this.listeners.forEach((l) => l(this.lastTick));
  }

  /* ───── Transport ───── */

  /** Lance la lecture ; `countInBars` > 0 joue d'abord une mesure de décompte. */
  async play(countInBars = 0) {
    await this.init();
    if (this.clock.playing) return;
    const now = this.clock.clockNow();
    const beat = 60 / (this.tempo.bpm * this.clock.rate);
    const n = countInBars * beatsPerBar(this.tempo.timeSignature);
    const startAt = now + START_DELAY + n * beat;
    for (let i = 0; i < n; i++) this.click(now + START_DELAY + i * beat, i === 0);
    this.clock.play(startAt);
    this.lastScheduledBeat = this.clock.position - 1e-3;
    this.startPlayers(startAt, this.clock.position);
    this.kick();
  }

  pause() {
    this.clock.pause();
    this.stopPlayers();
    this.emit();
  }

  seek(pos: number) {
    this.clock.seek(pos);
    this.lastScheduledBeat = this.clock.position - 1e-3;
    if (this.clock.playing) {
      this.stopPlayers();
      this.startPlayers(this.clock.clockNow() + START_DELAY, this.clock.position);
      this.clock.play(); // déjà en lecture : no-op
    }
    this.emit();
  }

  setRate(rate: number) {
    this.clock.setRate(rate);
    for (const { player } of this.stems.values()) player.playbackRate = this.clock.rate;
  }

  setLoop(loop: LoopRange | null) {
    const before = this.clock.position;
    this.clock.setLoop(loop);
    const l = this.clock.loop;
    for (const { player } of this.stems.values()) {
      player.loop = !!l;
      if (l) {
        player.loopStart = l.a;
        player.loopEnd = l.b;
      }
    }
    if (this.clock.position !== before) this.seek(this.clock.position);
    else this.emit();
  }

  setMetronome(on: boolean) {
    this.metronomeOn = on;
    this.lastScheduledBeat = this.clock.position - 1e-3;
  }

  /** Transposition de l'audio en demi-tons (sans changer la vitesse). */
  setTranspose(semitones: number) {
    this.detuneCents = semitones * 100;
    for (const { player } of this.stems.values()) player.detune = this.detuneCents;
  }

  applyMixer(name: StemName, s: MixerState | undefined) {
    const node = this.stems.get(name);
    if (!node || !s || !this.tone) return;
    node.channel.volume.value = s.volume <= 0 ? -Infinity : this.tone.gainToDb(s.volume);
    node.channel.mute = s.muted;
    node.channel.solo = s.solo;
  }

  /* ───── Interne ───── */

  private startPlayers(at: number, offset: number) {
    const l = this.clock.loop;
    for (const { player } of this.stems.values()) {
      player.loop = !!l;
      if (l) {
        player.loopStart = l.a;
        player.loopEnd = l.b;
      }
      player.start(Math.max(at, this.ctx?.currentTime ?? 0), offset);
    }
  }

  private stopPlayers() {
    for (const { player } of this.stems.values()) {
      if (player.state === 'started') player.stop();
    }
  }

  private click(at: number, accent: boolean) {
    if (!this.clickSynth || !this.ctx) return;
    this.clickSynth.triggerAttackRelease(accent ? 'A5' : 'E5', 0.03, Math.max(at, this.ctx.currentTime));
  }

  private scheduleClicks() {
    if (!this.metronomeOn || !this.clock.playing || !this.clickSynth) return;
    const pos = this.clock.position;
    const rate = this.clock.rate;
    const startsIn = this.clock.startsIn;
    let to = pos + Math.max(0, LOOKAHEAD - startsIn) * rate;
    const l = this.clock.loop;
    if (l) to = Math.min(to, l.b - 1e-3);
    if (to <= this.lastScheduledBeat) return;
    const now = this.clock.clockNow();
    const downbeats = new Set(this.tempo.downbeats.map((d) => d.toFixed(3)));
    for (const b of beatsInWindow(this.tempo.beats, this.lastScheduledBeat, to)) {
      this.click(now + startsIn + (b - pos) / rate, downbeats.has(b.toFixed(3)));
    }
    this.lastScheduledBeat = to;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.stopPlayers();
    for (const { player, channel } of this.stems.values()) {
      player.dispose();
      channel.dispose();
    }
    this.stems.clear();
    this.bus?.dispose();
    this.bus = null;
    this.focusGains = null;
    this.clickSynth?.dispose();
    this.listeners.clear();
  }
}
