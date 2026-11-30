"""Tonalité — F-ANA-03.

Score de chaque tonalité (24) = corrélation du chroma moyen avec les profils de
Krumhansl-Schmuckler + indices tirés de la grille d'accords détectée (pondérée par la durée) :
part des accords diatoniques, part de l'accord de tonique, accord de départ sur la tonique,
cadences dominante 7 → tonique. Sans accords, seul le profil compte.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from itertools import pairwise
from typing import Protocol

import numpy as np

from .common import TONIC_NAMES

MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


# Degrés diatoniques → famille d'accord attendue (maj = maj/7/maj7, min = m/m7).
DIATONIC = {
    "major": {0: {"maj"}, 2: {"min"}, 4: {"min"}, 5: {"maj"}, 7: {"maj"}, 9: {"min"}},
    "minor": {0: {"min"}, 3: {"maj"}, 5: {"min"}, 7: {"min", "maj"}, 8: {"maj"}, 10: {"maj"}},
}
W_PROFILE, W_DIATONIC, W_TONIC, W_FIRST, W_CADENCE = 0.3, 1.0, 0.5, 0.2, 0.15


class ChordLike(Protocol):
    root: int  # -1 = pas d'accord
    quality: str
    duration: float


def _family(quality: str) -> str:
    return "min" if quality.startswith("m") and not quality.startswith("maj") else "maj"


@dataclass
class KeyEstimate:
    tonic_pc: int
    mode: str
    confidence: float

    @property
    def tonic(self) -> str:
        return TONIC_NAMES[self.tonic_pc]


def _profile_scores(chroma: np.ndarray) -> dict[tuple[int, str], float]:
    profile = chroma.mean(axis=1) if chroma.ndim == 2 else chroma
    if not np.any(profile > 0):
        return {(pc, m): 0.0 for m in ("major", "minor") for pc in range(12)}
    return {(pc, mode): float(np.nan_to_num(np.corrcoef(profile, np.roll(ref, pc))[0, 1]))
            for mode, ref in (("major", MAJOR), ("minor", MINOR)) for pc in range(12)}


def _chord_scores(chords: Sequence[ChordLike]) -> dict[tuple[int, str], float]:
    played = [c for c in chords if c.root >= 0 and c.duration > 0]
    total = sum(c.duration for c in played)
    scores = {(pc, m): 0.0 for m in ("major", "minor") for pc in range(12)}
    if total <= 0:
        return scores
    first = played[0]
    cadences = [(a, b) for a, b in pairwise(played) if a.quality == "7" and (a.root + 5) % 12 == b.root]
    for (pc, mode) in scores:
        degrees = DIATONIC[mode]
        tonic_family = "maj" if mode == "major" else "min"

        def is_tonic(c: ChordLike) -> bool:
            return c.root == pc and _family(c.quality) == tonic_family  # noqa: B023

        diatonic = sum(c.duration for c in played if _family(c.quality) in degrees.get((c.root - pc) % 12, ()))
        tonic = sum(c.duration for c in played if is_tonic(c))
        cadence = sum(is_tonic(b) for _, b in cadences) / max(len(played) - 1, 1)
        scores[(pc, mode)] = (W_DIATONIC * diatonic / total + W_TONIC * tonic / total
                              + W_FIRST * is_tonic(first) + W_CADENCE * min(1.0, 4 * cadence))
    return scores


def estimate_key(chroma: np.ndarray, chords: Sequence[ChordLike] = ()) -> KeyEstimate:
    """`chroma` : (12, T) ou (12,). Confiance = score normalisé × marge sur la 2e meilleure clé."""
    prof = _profile_scores(chroma)
    harm = _chord_scores(chords)
    has_chords = any(harm.values())
    if not has_chords and not any(prof.values()):
        return KeyEstimate(0, "major", 0.0)
    best_possible = W_PROFILE + W_DIATONIC + W_TONIC + W_FIRST + W_CADENCE if has_chords else 1.0
    weight = W_PROFILE if has_chords else 1.0
    ranked = sorted(((weight * prof[k] + harm[k]) / best_possible, k) for k in prof)[::-1]
    (best, (pc, mode)), (second, _) = ranked[0], ranked[1]
    confidence = float(np.clip(best, 0, 1) * np.clip(0.5 + (best - second) / 0.1, 0, 1))
    return KeyEstimate(pc, mode, round(confidence, 3))
