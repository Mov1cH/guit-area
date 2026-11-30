"""Jeu de référence synthétique déterministe (lot 4, cadrage §3 « Qualité et tests »).

Chaque morceau : guitare (Karplus-Strong, accords grattés), basse (synthèse additive),
batterie simple (grosse caisse, caisse claire, charleston). Les annotations sont exactes
par construction : accords horodatés (Harte), temps, premiers temps, tempo, tonalité.

Rien n'est commité : l'audio est écrit dans un cache gitignoré (data/bench/synth/ par défaut,
ou $GUITAREA_BENCH_CACHE). Usage : `python -m bench.synth --n 30`.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from dataclasses import asdict, dataclass, field
from pathlib import Path

import numpy as np

from bench import DATA_DIR
from bench.labels import KEY_NAMES, harte_to_contract, pitch_class

MINOR_KEY_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"]

GENERATOR_VERSION = 1
DEFAULT_SEED = 20261130
DEFAULT_COUNT = 30
SAMPLE_RATE = 22050

QUALITY_INTERVALS = {
    "maj": (0, 4, 7),
    "min": (0, 3, 7),
    "7": (0, 4, 7, 10),
    "maj7": (0, 4, 7, 11),
    "min7": (0, 3, 7, 10),
}

# (décalage en demi-tons depuis la tonique, qualité)
PROGRESSIONS = {
    "major": [
        [(0, "maj"), (7, "maj"), (9, "min"), (5, "maj")],  # I V vi IV
        [(0, "maj"), (5, "maj"), (7, "maj"), (0, "maj")],  # I IV V I
        [(2, "min7"), (7, "7"), (0, "maj7"), (9, "min7")],  # ii7 V7 Imaj7 vi7
        [(0, "maj"), (9, "min"), (5, "maj"), (7, "7")],  # I vi IV V7
        [(0, "maj7"), (5, "maj7"), (4, "min7"), (9, "min7")],  # Imaj7 IVmaj7 iii7 vi7
        [(0, "maj"), (5, "maj"), (0, "maj"), (7, "7")],  # I IV I V7
    ],
    "minor": [
        [(0, "min"), (8, "maj"), (3, "maj"), (10, "maj")],  # i VI III VII
        [(0, "min"), (5, "min"), (7, "min"), (0, "min")],  # i iv v i
        [(0, "min"), (5, "min"), (10, "maj"), (3, "maj")],  # i iv VII III
        [(0, "min"), (8, "maj"), (5, "min"), (7, "7")],  # i VI iv V7
        [(0, "min7"), (5, "min7"), (10, "7"), (3, "maj7")],  # im7 iv7 VII7 IIImaj7
    ],
}


@dataclass(frozen=True)
class SongSpec:
    id: str
    seed: int
    bpm: int
    beats_per_bar: int
    tonic: str
    mode: str
    chords: tuple[tuple[str, int], ...]  # (label Harte, durée en temps) pour une boucle
    loops: int
    lead_in: float  # silence initial (s)
    tail: float  # résonance finale (s)
    upstrokes: bool  # croches aller-retour à la guitare
    extra: dict = field(default_factory=dict, compare=False, hash=False)

    @property
    def beat_period(self) -> float:
        return 60.0 / self.bpm

    def spec_hash(self) -> str:
        payload = json.dumps([GENERATOR_VERSION, SAMPLE_RATE, asdict(self)], sort_keys=True)
        return hashlib.sha256(payload.encode()).hexdigest()[:16]


def make_specs(n: int = DEFAULT_COUNT, seed: int = DEFAULT_SEED) -> list[SongSpec]:
    """Spécifications déterministes. La i-ième ne dépend que de (seed, i) : --limit garde les mêmes."""
    specs = []
    for i in range(n):
        rng = np.random.default_rng([seed, i])
        mode = "minor" if i % 3 == 2 else "major"
        beats_per_bar = 3 if i % 4 == 3 else 4
        # tempos répartis sur 70-160 BPM (stratifié + gigue)
        lo = 70 + (i * 37) % 90
        bpm = int(min(160, lo + rng.integers(0, 4)))
        names = KEY_NAMES if mode == "major" else MINOR_KEY_NAMES
        tonic = names[(i * 7 + int(rng.integers(0, 12))) % 12]
        prog = PROGRESSIONS[mode][int(rng.integers(0, len(PROGRESSIONS[mode])))]
        if beats_per_bar == 4:
            chord_beats = int(rng.choice([2, 4, 4, 8]))
        else:
            chord_beats = int(rng.choice([3, 6]))
        tonic_pc = pitch_class(tonic)
        chords = tuple((f"{names[(tonic_pc + off) % 12]}:{q}", chord_beats) for off, q in prog)
        target = float(rng.uniform(20.0, 38.0))
        loop_sec = sum(b for _, b in chords) * 60.0 / bpm
        loops = max(1, int(np.ceil(target / loop_sec)))
        while loops > 1 and loops * loop_sec > 37.5:
            loops -= 1
        specs.append(
            SongSpec(
                id=f"synth{i:02d}",
                seed=int(rng.integers(0, 2**31)),
                bpm=bpm,
                beats_per_bar=beats_per_bar,
                tonic=tonic,
                mode=mode,
                chords=chords,
                loops=loops,
                lead_in=round(float(rng.uniform(0.2, 1.0)), 3),
                tail=1.5,
                upstrokes=bool(rng.random() < 0.5) and beats_per_bar == 4,
            )
        )
    return specs


# ---------------------------------------------------------------- synthèse


def midi_to_hz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def karplus_strong(freq: float, dur: float, rng: np.random.Generator, sr: int = SAMPLE_RATE,
                   decay: float = 0.996) -> np.ndarray:
    """Corde pincée (Karplus-Strong), vectorisée par période."""
    period = max(2, round(sr / freq - 0.5))  # le moyenneur ajoute une demi-période
    n = int(dur * sr)
    y = np.zeros(n + period + 1)
    burst = rng.uniform(-1.0, 1.0, period)
    burst = 0.6 * burst + 0.4 * np.roll(burst, 1)  # attaque un peu adoucie
    y[1 : period + 1] = burst - burst.mean()
    pos = period + 1
    while pos < len(y):
        end = min(pos + period, len(y))
        k = end - pos
        y[pos:end] = decay * 0.5 * (y[pos - period : pos - period + k] + y[pos - period - 1 : pos - period - 1 + k])
        pos = end
    return y[1 : n + 1]


def additive_bass(freq: float, dur: float, sr: int = SAMPLE_RATE) -> np.ndarray:
    t = np.arange(int(dur * sr)) / sr
    sig = sum(a * np.sin(2 * np.pi * freq * h * t) for h, a in ((1, 1.0), (2, 0.5), (3, 0.25), (4, 0.12)))
    env = np.exp(-t / 0.6) * np.minimum(1.0, t / 0.005)
    return sig * env


def drum_samples(sr: int = SAMPLE_RATE) -> dict[str, np.ndarray]:
    rng = np.random.default_rng(7)
    t = np.arange(int(0.3 * sr)) / sr
    f = 45 + 75 * np.exp(-t / 0.03)
    kick = np.sin(2 * np.pi * np.cumsum(f) / sr) * np.exp(-t / 0.12)
    ts = t[: int(0.2 * sr)]
    snare = rng.uniform(-1, 1, len(ts)) * np.exp(-ts / 0.05) * 0.6 + np.sin(2 * np.pi * 185 * ts) * np.exp(-ts / 0.03) * 0.4
    th = t[: int(0.06 * sr)]
    hat = np.diff(rng.uniform(-1, 1, len(th) + 1)) * np.exp(-th / 0.012) * 0.25
    return {"kick": kick, "snare": snare, "hat": hat}


def guitar_voicing(label: str) -> list[int]:
    root, _, quality = label.partition(":")
    root_pc = pitch_class(root)
    base = 40 + (root_pc - 4) % 12  # fondamentale entre Mi2 et Ré#3
    notes = sorted({base + iv + 12 * o for iv in QUALITY_INTERVALS[quality] for o in range(3)})
    return [m for m in notes if m <= base + 26][:6]


def _place(buf: np.ndarray, sig: np.ndarray, start: float, stop: float | None, gain: float, sr: int) -> None:
    """Ajoute `sig` à partir de `start` ; s'il y a un `stop`, étouffement en 30 ms."""
    i0 = round(start * sr)
    length = len(sig)
    cut = length
    if stop is not None:
        cut = max(0, int((stop - start) * sr))
        length = min(length, cut + int(0.03 * sr))
    length = min(length, len(buf) - i0)
    if i0 >= len(buf) or length <= 0:
        return
    seg = sig[:length] * gain
    if cut < length:
        seg[cut:] *= np.linspace(1.0, 0.0, length - cut)
    buf[i0 : i0 + length] += seg


def render(spec: SongSpec, sr: int = SAMPLE_RATE) -> tuple[np.ndarray, dict]:
    """Rend l'audio (float32 mono) et les annotations exactes."""
    rng = np.random.default_rng(spec.seed)
    bp = spec.beat_period
    timeline: list[tuple[str, float, float]] = []  # (label, début, fin)
    t = spec.lead_in
    for _ in range(spec.loops):
        for label, n_beats in spec.chords:
            timeline.append((label, t, t + n_beats * bp))
            t += n_beats * bp
    music_end = t
    duration = music_end + spec.tail
    n_beats_total = round((music_end - spec.lead_in) / bp)
    beats = [spec.lead_in + k * bp for k in range(n_beats_total)]
    downbeats = beats[:: spec.beats_per_bar]

    gtr = np.zeros(int(duration * sr) + sr)
    bass = np.zeros_like(gtr)
    drums = np.zeros_like(gtr)

    note_cache: dict[int, np.ndarray] = {}

    def pluck(m: int) -> np.ndarray:
        if m not in note_cache:
            note_cache[m] = karplus_strong(midi_to_hz(m), 2.5, np.random.default_rng([spec.seed, m]), sr)
        return note_cache[m]

    # guitare : un coup bas par temps (+ coups hauts en croches), étouffé au coup suivant
    strums: list[tuple[float, list[int], float, bool]] = []
    for label, start, end in timeline:
        voicing = guitar_voicing(label)
        k = 0
        while start + k * bp < end - 1e-6:
            tb = start + k * bp
            strums.append((tb, voicing, 1.0 if k % spec.beats_per_bar == 0 else 0.8, False))
            if spec.upstrokes:
                strums.append((tb + bp / 2, voicing[-4:], 0.5, True))
            k += 1
    strums.sort(key=lambda s: s[0])
    for idx, (ts, voicing, vel, up) in enumerate(strums):
        nxt = strums[idx + 1][0] if idx + 1 < len(strums) else duration
        order = list(reversed(voicing)) if up else voicing
        for j, m in enumerate(order):
            onset = ts + j * 0.008
            gain = vel * 0.22 * float(rng.uniform(0.85, 1.0))
            _place(gtr, pluck(m), onset, nxt + 0.005 if idx + 1 < len(strums) else None, gain, sr)

    # basse : fondamentale aux temps 1 (et 3 en 4/4)
    for label, start, end in timeline:
        root = label.split(":")[0]
        f = midi_to_hz(28 + (pitch_class(root) - 4) % 12)
        step = 2 if spec.beats_per_bar == 4 else 3
        k = 0
        while start + k * bp < end - 1e-6:
            ts = start + k * bp
            _place(bass, additive_bass(f, min(1.5, step * bp + 0.1), sr), ts, min(end, ts + step * bp), 0.5, sr)
            k += step

    # batterie
    kit = drum_samples(sr)
    for k, tb in enumerate(beats):
        pos = k % spec.beats_per_bar
        if pos == 0 or (spec.beats_per_bar == 4 and pos == 2):
            _place(drums, kit["kick"], tb, None, 0.8, sr)
        else:
            _place(drums, kit["snare"], tb, None, 0.45, sr)
        _place(drums, kit["hat"], tb, None, 0.5, sr)
        _place(drums, kit["hat"], tb + bp / 2, None, 0.3, sr)

    mix = gtr + 0.8 * bass + 0.6 * drums
    mix = mix[: round(duration * sr)]
    mix = (0.89 * mix / max(1e-9, float(np.max(np.abs(mix))))).astype(np.float32)

    chords = [{"start": 0.0, "end": round(spec.lead_in, 6), "label": "N", "symbol": "N"}]
    for i, (label, start, end) in enumerate(timeline):
        stop = duration if i == len(timeline) - 1 else end  # le dernier accord résonne jusqu'à la fin
        chords.append({"start": round(start, 6), "end": round(stop, 6), "label": label,
                       "symbol": harte_to_contract(label)})
    ann = {
        "id": spec.id,
        "source": "synth",
        "generatorVersion": GENERATOR_VERSION,
        "specHash": spec.spec_hash(),
        "sampleRate": sr,
        "durationSec": round(duration, 6),
        "bpm": float(spec.bpm),
        "timeSignature": f"{spec.beats_per_bar}/4",
        "key": {"tonic": spec.tonic, "mode": spec.mode},
        "beats": [round(b, 6) for b in beats],
        "downbeats": [round(b, 6) for b in downbeats],
        "chords": chords,
    }
    return mix, ann


# ---------------------------------------------------------------- fichiers


def write_lab(path: Path, chords: list[dict]) -> None:
    path.write_text("".join(f"{c['start']:.6f}\t{c['end']:.6f}\t{c['label']}\n" for c in chords))


def write_beats(path: Path, beats: list[float], beats_per_bar: int) -> None:
    path.write_text("".join(f"{b:.6f}\t{k % beats_per_bar + 1}\n" for k, b in enumerate(beats)))


def default_cache_dir() -> Path:
    import os

    env = os.environ.get("GUITAREA_BENCH_CACHE")
    return Path(env) if env else DATA_DIR / "synth"


def generate(cache_dir: Path | None = None, n: int = DEFAULT_COUNT, seed: int = DEFAULT_SEED,
             force: bool = False) -> list[Path]:
    """Écrit `<id>.wav`, `<id>.lab`, `<id>.beats`, `<id>.json` ; renvoie les chemins des .json.

    Un morceau déjà présent avec le même `specHash` n'est pas régénéré.
    """
    import soundfile as sf

    cache_dir = Path(cache_dir) if cache_dir else default_cache_dir()
    cache_dir.mkdir(parents=True, exist_ok=True)
    out = []
    for spec in make_specs(n, seed):
        jpath = cache_dir / f"{spec.id}.json"
        wav = cache_dir / f"{spec.id}.wav"
        if not force and jpath.exists() and wav.exists():
            try:
                if json.loads(jpath.read_text()).get("specHash") == spec.spec_hash():
                    out.append(jpath)
                    continue
            except (OSError, ValueError):
                pass
        audio, ann = render(spec)
        sf.write(wav, audio, ann["sampleRate"], subtype="PCM_16")
        write_lab(cache_dir / f"{spec.id}.lab", ann["chords"])
        write_beats(cache_dir / f"{spec.id}.beats", ann["beats"], spec.beats_per_bar)
        ann["audio"] = wav.name
        jpath.write_text(json.dumps(ann, indent=1))
        out.append(jpath)
    return out


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Génère le jeu de référence synthétique.")
    p.add_argument("--n", type=int, default=DEFAULT_COUNT)
    p.add_argument("--seed", type=int, default=DEFAULT_SEED)
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--force", action="store_true")
    a = p.parse_args(argv)
    paths = generate(a.out, a.n, a.seed, a.force)
    print(f"{len(paths)} morceaux dans {paths[0].parent if paths else a.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
