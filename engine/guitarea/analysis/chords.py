"""Accords — F-ANA-04.

Caractéristiques : CQT log-compressée, chroma « aigu » (à partir de Do3) et chroma « grave »
(Do1–Si3). Score d'un accord = cosinus chroma aigu / gabarit (maj, m, 7, m7, maj7 ; 60 accords)
+ bonus si sa fondamentale domine le grave ; état `N` sur les passages silencieux.
Lissage HMM par Viterbi (forte probabilité de rester sur le même accord), synchronisé sur les temps.
Confiance d'un accord = probabilité moyenne (softmax) de l'état retenu sur ses temps.
Réglages mesurés sur le banc synthétique (bench/) : voir docs/qualite.md.
"""

from __future__ import annotations

from dataclasses import dataclass

import librosa
import numpy as np

from .common import HOP

QUALITIES: dict[str, tuple[int, ...]] = {
    "": (0, 4, 7),
    "m": (0, 3, 7),
    "7": (0, 4, 7, 10),
    "m7": (0, 3, 7, 10),
    "maj7": (0, 4, 7, 11),
}
SEVENTH_WEIGHT = 0.8  # poids de la 7e dans le gabarit
PENALTY = {"7": 0.03, "m7": 0.03, "maj7": 0.08}  # préférer la triade en cas d'ambiguïté
BASS_BONUS = 0.3  # bonus quand la fondamentale domine le chroma grave
LOG_GAIN = 100.0  # compression log de la CQT : log1p(gain × C / max)
BETA = 25.0  # netteté du softmax des scores
SELF_PROB = 0.85  # probabilité de rester sur l'accord d'un temps à l'autre
SILENCE_RATIO = 0.08  # énergie relative en dessous de laquelle on vote `N`
BINS_PER_OCTAVE = 36
FMIN = librosa.note_to_hz("C1")
TREBLE_OCTAVE = 2  # le chroma aigu commence à Do3


def _templates() -> tuple[np.ndarray, list[tuple[int, str]]]:
    rows, labels = [], []
    for quality, intervals in QUALITIES.items():
        for root in range(12):
            t = np.zeros(12)
            for k, interval in enumerate(intervals):
                t[(root + interval) % 12] = SEVENTH_WEIGHT if k == 3 else 1.0
            rows.append(t / np.linalg.norm(t))
            labels.append((root, quality))
    return np.array(rows), labels


TEMPLATES, LABELS = _templates()
ROOTS = np.array([r for r, _ in LABELS])
PENALTIES = np.array([PENALTY.get(q, 0.0) for _, q in LABELS])


def symbol(root: int, quality: str, names: tuple[str, ...]) -> str:
    return f"{names[root]}{quality}"


def chord_features(y: np.ndarray, sr: int) -> tuple[np.ndarray, np.ndarray]:
    """(chroma aigu, chroma grave), chacun (12, T), au pas HOP."""
    cqt = np.abs(librosa.cqt(y, sr=sr, hop_length=HOP, fmin=FMIN, n_bins=7 * BINS_PER_OCTAVE,
                             bins_per_octave=BINS_PER_OCTAVE))
    cqt = np.log1p(LOG_GAIN * cqt / (cqt.max() + 1e-9))
    split = TREBLE_OCTAVE * BINS_PER_OCTAVE
    kw = {"sr": sr, "hop_length": HOP, "bins_per_octave": BINS_PER_OCTAVE}
    treble = librosa.feature.chroma_cqt(C=cqt[split:], fmin=FMIN * 2**TREBLE_OCTAVE, **kw)
    bass = librosa.feature.chroma_cqt(C=cqt[: split + BINS_PER_OCTAVE], fmin=FMIN, **kw)
    return treble, bass


def chord_probabilities(treble: np.ndarray, energy: np.ndarray, bass: np.ndarray | None = None) -> np.ndarray:
    """(61, n) : probabilités par temps ; dernière ligne = `N`."""
    norm = treble / (np.linalg.norm(treble, axis=0, keepdims=True) + 1e-9)
    scores = TEMPLATES @ norm - PENALTIES[:, None]  # cosinus pénalisé
    if bass is not None:
        scores += BASS_BONUS * (bass / (bass.max(axis=0, keepdims=True) + 1e-9))[ROOTS]
    rel = energy / (np.percentile(energy, 90) + 1e-9) if energy.size else energy
    n_score = np.where(rel < SILENCE_RATIO, scores.max() + 1.0, 0.0)
    scores = np.vstack([scores, n_score[None, :]])
    z = np.exp(BETA * (scores - scores.max(axis=0, keepdims=True)))
    return z / z.sum(axis=0, keepdims=True)


@dataclass
class ChordSegment:
    start: float
    end: float
    root: int  # classe de hauteur, -1 pour `N`
    quality: str
    confidence: float

    @property
    def duration(self) -> float:
        return self.end - self.start


def decode(treble: np.ndarray, energy: np.ndarray, bounds: np.ndarray,
           bass: np.ndarray | None = None) -> list[ChordSegment]:
    """Chromas (12, n) et `energy` (n,) synchronisés sur les n segments de `bounds` (n+1)."""
    n = treble.shape[1]
    if n == 0:
        return []
    prob = chord_probabilities(treble, energy, bass)
    transition = librosa.sequence.transition_loop(prob.shape[0], SELF_PROB)
    path = librosa.sequence.viterbi(prob, transition)
    segments: list[ChordSegment] = []
    start = 0
    for i in range(1, n + 1):
        if i == n or path[i] != path[start]:
            state = int(path[start])
            root, quality = (-1, "N") if state == len(LABELS) else LABELS[state]
            conf = min(max(float(prob[state, start:i].mean()), 0.0), 1.0)
            segments.append(ChordSegment(float(bounds[start]), float(bounds[i]), root, quality, conf))
            start = i
    return segments


def to_contract(segments: list[ChordSegment], names: tuple[str, ...]) -> list[dict]:
    """Segments → accords du contrat, orthographiés selon `names` (dièses ou bémols)."""
    return [{"start": round(s.start, 3), "end": round(s.end, 3),
             "symbol": "N" if s.root < 0 else symbol(s.root, s.quality, names),
             "confidence": round(s.confidence, 3), "userEdited": False} for s in segments]


def recognize(treble: np.ndarray, energy: np.ndarray, bounds: np.ndarray,
              names: tuple[str, ...], bass: np.ndarray | None = None) -> list[dict]:
    return to_contract(decode(treble, energy, bounds, bass), names)
