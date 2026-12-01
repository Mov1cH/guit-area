"""Motif rythmique — F-RYT-01.

Attaques détectées sur la guitare (ou la partie harmonique HPSS du mix), quantifiées sur une
grille de doubles croches par mesure, motif par consensus case par case dans chaque section.
Convention du balancier : temps et contretemps = `D`, « e » et « a » des doubles = `U`.
Si le motif retenu n'a aucune double croche impaire, il est réduit à la croche (subdivision 8 :
temps = `D`, « et » = `U`). Attaque très bruitée (planéité spectrale élevée) = `x` (étouffé).
"""

from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass

import librosa
import numpy as np

from .common import HOP

STEPS_PER_BEAT = 4
TOLERANCE = 0.4  # écart maximal à la case de grille, en fraction de pas
ACCENT_RATIO = 1.2  # attaque accentuée : force ≥ 1,2 × médiane
MUTED_FLATNESS = 0.35


@dataclass
class Onsets:
    times: np.ndarray
    strengths: np.ndarray
    muted: np.ndarray


def detect_onsets(y: np.ndarray, sr: int) -> Onsets:
    env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=HOP)
    frames = librosa.onset.onset_detect(onset_envelope=env, sr=sr, hop_length=HOP, backtrack=False)
    if len(frames) == 0:
        return Onsets(np.array([]), np.array([]), np.array([], dtype=bool))
    flat = librosa.feature.spectral_flatness(y=y, hop_length=HOP)[0]
    f2 = np.clip(frames + 1, 0, len(flat) - 1)
    return Onsets(librosa.frames_to_time(frames, sr=sr, hop_length=HOP), env[frames], flat[f2] > MUTED_FLATNESS)


def _bar_grid(beats: np.ndarray, start_idx: int, beats_per_bar: int) -> np.ndarray | None:
    """Temps des beats_per_bar+1 bornes de la mesure (extrapolées en fin de morceau)."""
    if start_idx + 1 >= len(beats):
        return None
    period = float(np.median(np.diff(beats))) if len(beats) > 1 else 0.5
    idx = np.arange(start_idx, start_idx + beats_per_bar + 1)
    known = beats[idx[idx < len(beats)]]
    extra = known[-1] + period * np.arange(1, beats_per_bar + 2 - len(known))
    return np.concatenate([known, extra])[: beats_per_bar + 1]


def quantize_bar(onsets: Onsets, grid: np.ndarray) -> dict[int, tuple[float, bool]]:
    """Case (0..16) → (force, étouffé) pour une mesure délimitée par `grid` (temps)."""
    n_steps = (len(grid) - 1) * STEPS_PER_BEAT
    half = (grid[1] - grid[0]) / STEPS_PER_BEAT / 2
    hits: dict[int, tuple[float, bool]] = {}
    mask = (onsets.times >= grid[0] - half) & (onsets.times < grid[-1] - half)
    for t, s, m in zip(onsets.times[mask], onsets.strengths[mask], onsets.muted[mask]):
        beat = int(np.clip(np.searchsorted(grid, t, side="right") - 1, 0, len(grid) - 2))
        pos = (beat + (t - grid[beat]) / (grid[beat + 1] - grid[beat])) * STEPS_PER_BEAT
        step = round(pos)
        ok = abs(pos - step) <= TOLERANCE and 0 <= step < n_steps
        if ok and (step not in hits or s > hits[step][0]):
            hits[step] = (float(s), bool(m))
    return hits


CONSENSUS = 0.5


def pattern_from_bars(bars: list[dict[int, tuple[float, bool]]], n_steps: int) -> dict | None:
    """Motif d'un ensemble de mesures par consensus case par case (format du contrat, sans sectionIndex).

    Une case est gardée si elle est jouée dans au moins CONSENSUS des mesures non vides.
    """
    played = [b for b in bars if b]
    if not played:
        return None
    count = Counter(s for b in played for s in b if 0 <= s < n_steps)
    need = max(1, math.ceil(CONSENSUS * len(played) - 1e-9))
    best = sorted(s for s, c in count.items() if c >= need)
    if not best:
        top = max(count.values())
        best = sorted(s for s, c in count.items() if c == top)
    strength = {s: float(np.mean([b[s][0] for b in played if s in b])) for s in best}
    muted = {s: np.mean([b[s][1] for b in played if s in b]) > 0.5 for s in best}
    sixteenth = any(s % 2 for s in best)
    factor = 1 if sixteenth else 2
    subdivision = n_steps // factor
    chars = ["-"] * subdivision
    for s in best:
        i = s // factor
        chars[i] = "x" if muted[s] else ("D" if i % 2 == 0 else "U")
    median = float(np.median(list(strength.values())))
    accents = sorted(s // factor for s, v in strength.items() if v >= ACCENT_RATIO * median)
    return {"subdivision": subdivision, "pattern": "".join(chars), "accents": accents}


def extract_rhythm(onsets: Onsets, beats: np.ndarray, downbeats: np.ndarray,
                   sections: list[dict], beats_per_bar: int = 4) -> list[dict]:
    beat_index = {round(float(b), 4): i for i, b in enumerate(beats)}
    bars: list[tuple[float, dict]] = []
    for d in downbeats:
        grid = _bar_grid(beats, beat_index[round(float(d), 4)], beats_per_bar)
        if grid is not None:
            bars.append((float(d), quantize_bar(onsets, grid)))
    out = []
    for i, sec in enumerate(sections):
        in_sec = [hits for t, hits in bars if sec["start"] - 1e-3 <= t < sec["end"]]
        pat = pattern_from_bars(in_sec, beats_per_bar * STEPS_PER_BEAT)
        if pat:
            out.append({"sectionIndex": i, **pat})
    return out
