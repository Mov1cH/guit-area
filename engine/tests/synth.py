"""Audio synthétique pour les tests (aucun fichier audio n'est commité)."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import soundfile as sf

SR = 44100
PC = {"C": 0, "C#": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}
QUAL = {"": (0, 4, 7), "m": (0, 3, 7)}


def _midi_freq(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def _chord_midis(symbol: str) -> list[int]:
    root = symbol.rstrip("m")
    quality = "m" if symbol.endswith("m") else ""
    r = PC[root]
    bass = 36 + r  # octave 2
    mids = [48 + ((r + i) % 12) for i in QUAL[quality]]  # octave 3
    return [bass] + sorted(mids) + [mids[0] + 12]


def _tone(midi: int, n: int, amp: float) -> np.ndarray:
    t = np.arange(n) / SR
    f = _midi_freq(midi)
    out = sum(a * np.sin(2 * np.pi * f * h * t) for h, a in ((1, 1.0), (2, 0.5), (3, 0.3), (4, 0.15)))
    return amp * out


def render(
    path: Path,
    progression: list[str],
    bpm: float = 120.0,
    repeats: int = 4,
    strum: str = "D-DU-UDU",
    click: bool = True,
    seed: int = 0,
    arpeggio: str | None = None,
    parts: list[tuple[list[str], int, float]] | None = None,
) -> dict:
    """Une mesure 4/4 par accord, `strum` = motif sur 8 croches (attaques), clic sur chaque temps.

    `arpeggio` : au lieu de gratter, une note par pas, chiffre = index dans [basse, 3 notes, octave]
    (ex. "01232123"). `parts` : structure [(progression, répétitions, gain)] qui remplace
    progression × repeats (gain = volume relatif de la partie).
    """
    rng = np.random.default_rng(seed)
    beat = 60.0 / bpm
    bar = 4 * beat
    parts = parts or [(progression, repeats, 1.0)]
    chords = [c for prog, rep, _ in parts for c in prog * rep]
    gains = [g for prog, rep, g in parts for _ in prog * rep]
    total = int(SR * (bar * len(chords) + 0.5))
    y = np.zeros(total)
    step = bar / len(arpeggio or strum)
    for i, sym in enumerate(chords):
        bar_start = i * bar
        n_bar = int(bar * SR)
        if arpeggio:
            midis = _chord_midis(sym)
            for k, c in enumerate(arpeggio):
                a, n = int((bar_start + k * step) * SR), int(2 * step * SR)
                env = np.exp(-np.arange(n) / (0.3 * SR))
                seg = y[a:a + n]
                seg += (_tone(midis[int(c)], n, 0.3) * env)[: len(seg)] * gains[i]
            continue
        notes = sum(_tone(m, n_bar, 0.12) for m in _chord_midis(sym)) * gains[i]
        for k, c in enumerate(strum):
            if c == "-":
                continue
            a = int((bar_start + k * step) * SR)
            # l'attaque tient jusqu'à la suivante
            nxt = next((j for j in range(k + 1, len(strum)) if strum[j] != "-"), len(strum))
            n = int((nxt - k) * step * SR)
            env = np.exp(-np.arange(n) / (0.25 * SR)) * (1.0 if c == "D" else 0.7)
            off = a - int(bar_start * SR)
            m = min(n, len(y) - a, len(notes) - off)
            y[a:a + m] += notes[off:off + m] * env[:m]
    if click:
        n = int(0.03 * SR)
        burst = rng.standard_normal(n) * np.exp(-np.arange(n) / (0.005 * SR))
        for b in range(int(len(chords) * 4)):
            a = int(b * beat * SR)
            y[a:a + n] += burst[: len(y[a:a + n])] * (0.6 if b % 4 == 0 else 0.4)
    y /= np.abs(y).max() + 1e-9
    y *= 0.8
    sf.write(str(path), np.stack([y, y], axis=1), SR, subtype="PCM_16")
    return {"bpm": bpm, "bar": bar, "chords": chords, "duration": total / SR}
