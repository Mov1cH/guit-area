"""Accords — F-ANA-04.

Chroma CQT synchronisé sur les temps, gabarits maj / min / 7 / m7 (48 accords) + `N`,
lissage HMM par Viterbi (forte probabilité de rester sur le même accord).
Confiance d'un accord = probabilité moyenne (softmax) de l'état retenu sur ses temps.
"""

from __future__ import annotations

import librosa
import numpy as np

QUALITIES: dict[str, tuple[tuple[int, float], ...]] = {
    "": ((0, 1.0), (4, 1.0), (7, 1.0)),
    "m": ((0, 1.0), (3, 1.0), (7, 1.0)),
    "7": ((0, 1.0), (4, 1.0), (7, 1.0), (10, 0.8)),
    "m7": ((0, 1.0), (3, 1.0), (7, 1.0), (10, 0.8)),
}
SEVENTH_PENALTY = 0.03  # préférer la triade en cas d'ambiguïté
BETA = 25.0  # netteté du softmax des scores
SELF_PROB = 0.85  # probabilité de rester sur l'accord d'un temps à l'autre
SILENCE_RATIO = 0.08  # énergie relative en dessous de laquelle on vote `N`


def _templates() -> tuple[np.ndarray, list[tuple[int, str]]]:
    rows, labels = [], []
    for quality, notes in QUALITIES.items():
        for root in range(12):
            t = np.zeros(12)
            for interval, w in notes:
                t[(root + interval) % 12] = w
            rows.append(t / np.linalg.norm(t))
            labels.append((root, quality))
    return np.array(rows), labels


TEMPLATES, LABELS = _templates()


def symbol(root: int, quality: str, names: tuple[str, ...]) -> str:
    return f"{names[root]}{quality}"


def chord_probabilities(chroma: np.ndarray, energy: np.ndarray) -> np.ndarray:
    """(49, n) : probabilités par temps ; dernière ligne = `N`."""
    norm = chroma / (np.linalg.norm(chroma, axis=0, keepdims=True) + 1e-9)
    scores = TEMPLATES @ norm  # (48, n), cosinus
    penalties = np.array([SEVENTH_PENALTY if q in ("7", "m7") else 0.0 for _, q in LABELS])
    scores -= penalties[:, None]
    rel = energy / (np.percentile(energy, 90) + 1e-9) if energy.size else energy
    n_score = np.where(rel < SILENCE_RATIO, 1.2, 0.55)
    scores = np.vstack([scores, n_score[None, :]])
    z = np.exp(BETA * (scores - scores.max(axis=0, keepdims=True)))
    return z / z.sum(axis=0, keepdims=True)


def recognize(chroma: np.ndarray, energy: np.ndarray, bounds: np.ndarray,
              names: tuple[str, ...]) -> list[dict]:
    """`chroma` (12, n) et `energy` (n,) synchronisés sur les n segments de `bounds` (n+1)."""
    n = chroma.shape[1]
    if n == 0:
        return []
    prob = chord_probabilities(chroma, energy)
    transition = librosa.sequence.transition_loop(prob.shape[0], SELF_PROB)
    path = librosa.sequence.viterbi(prob, transition)
    chords: list[dict] = []
    start = 0
    for i in range(1, n + 1):
        if i == n or path[i] != path[start]:
            state = int(path[start])
            label = "N" if state == len(LABELS) else symbol(*LABELS[state], names)
            conf = float(prob[state, start:i].mean())
            chords.append({"start": round(float(bounds[start]), 3), "end": round(float(bounds[i]), 3),
                           "symbol": label, "confidence": round(min(max(conf, 0.0), 1.0), 3),
                           "userEdited": False})
            start = i
    return chords
