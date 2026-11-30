"""Tonalité — F-ANA-03 : chroma moyen corrélé aux profils de Krumhansl-Schmuckler."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .common import TONIC_NAMES

MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


@dataclass
class KeyEstimate:
    tonic_pc: int
    mode: str
    confidence: float

    @property
    def tonic(self) -> str:
        return TONIC_NAMES[self.tonic_pc]


def estimate_key(chroma: np.ndarray) -> KeyEstimate:
    """`chroma` : (12, T) ou (12,). Confiance = corrélation × marge sur la 2e meilleure clé."""
    profile = chroma.mean(axis=1) if chroma.ndim == 2 else chroma
    if not np.any(profile > 0):
        return KeyEstimate(0, "major", 0.0)
    scores = []
    for mode, ref in (("major", MAJOR), ("minor", MINOR)):
        for pc in range(12):
            r = np.corrcoef(profile, np.roll(ref, pc))[0, 1]
            scores.append((float(np.nan_to_num(r)), pc, mode))
    scores.sort(reverse=True)
    best, second = scores[0][0], scores[1][0]
    confidence = float(np.clip(best, 0, 1) * np.clip(0.5 + (best - second) / 0.2, 0, 1))
    return KeyEstimate(scores[0][1], scores[0][2], round(confidence, 3))
