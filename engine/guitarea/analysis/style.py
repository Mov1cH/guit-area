"""Style de jeu par section — F-ARP-01 : grattage (`strum`) ou arpège (`arpeggio`).

Principe : un coup de médiator fait sonner plusieurs cordes à la fois (plusieurs classes de hauteur
gagnent de l'énergie à la même attaque), un arpège n'en ajoute qu'une (parfois deux avec les
harmoniques). On mesure donc, pour chaque attaque, le nombre de classes de hauteur dont l'énergie
(CQT log, non normalisée) augmente nettement, puis on prend la médiane par section.
Avec Basic Pitch, on compte directement les notes simultanées par attaque.
"""

from __future__ import annotations

from collections.abc import Sequence

import librosa
import numpy as np

from .arpeggios import Note, note_groups
from .chords import BINS_PER_OCTAVE, FMIN, LOG_GAIN, TREBLE_OCTAVE
from .common import HOP

STRUM_MIN_PCS = 2.5  # médiane de classes de hauteur nouvelles par attaque au-delà de laquelle on gratte
RISE_RATIO = 0.4  # une classe « monte » si sa hausse ≥ 40 % de la plus forte hausse de l'attaque
MIN_ONSETS = 3
PRE_FRAMES, POST_FRAMES = 3, 4  # fenêtres avant / après l'attaque (~70 / 90 ms à 22 050 Hz)


def pitch_class_energy(y: np.ndarray, sr: int) -> np.ndarray:
    """Énergie (12, T) par classe de hauteur à partir de Do3, CQT log non normalisée."""
    # bins centrés sur chaque demi-ton : départ un tiers de demi-ton sous Do3
    lo = FMIN * 2**TREBLE_OCTAVE * 2 ** (-1 / BINS_PER_OCTAVE)
    n_bins = (7 - TREBLE_OCTAVE) * BINS_PER_OCTAVE
    cqt = np.abs(librosa.cqt(y, sr=sr, hop_length=HOP, fmin=lo, n_bins=n_bins, bins_per_octave=BINS_PER_OCTAVE))
    cqt = np.log1p(LOG_GAIN * cqt / (cqt.max() + 1e-9))
    folded = cqt.reshape(-1, 12, BINS_PER_OCTAVE // 12, cqt.shape[1]).sum(axis=(0, 2))
    return folded


def onset_polyphony(energy: np.ndarray, onset_times: np.ndarray, sr: int) -> np.ndarray:
    """Nombre de classes de hauteur qui montent à chaque attaque."""
    frames = librosa.time_to_frames(onset_times, sr=sr, hop_length=HOP)
    out = np.zeros(len(frames))
    for i, f in enumerate(frames):
        if f - PRE_FRAMES < 0 or f + POST_FRAMES >= energy.shape[1]:
            out[i] = np.nan
            continue
        before = energy[:, f - PRE_FRAMES:f].mean(axis=1)
        after = energy[:, f + 1:f + 1 + POST_FRAMES].max(axis=1)
        rise = np.clip(after - before, 0, None)
        out[i] = np.nan if rise.max() <= 1e-6 else float(np.sum(rise >= RISE_RATIO * rise.max()))
    return out


def classify(polyphony: Sequence[float]) -> str | None:
    values = np.asarray([p for p in polyphony if not np.isnan(p)])
    if len(values) < MIN_ONSETS:
        return None
    return "strum" if float(np.median(values)) >= STRUM_MIN_PCS else "arpeggio"


def section_styles(onset_times: np.ndarray, polyphony: np.ndarray, sections: list[dict]) -> list[str | None]:
    styles = []
    for sec in sections:
        mask = (onset_times >= sec["start"]) & (onset_times < sec["end"])
        styles.append(classify(polyphony[mask]))
    return styles


def styles_from_notes(notes: list[Note], sections: list[dict]) -> list[str | None]:
    """Variante Basic Pitch : taille des groupes de notes simultanées."""
    styles = []
    for sec in sections:
        groups = note_groups([n for n in notes if sec["start"] <= n.start < sec["end"]])
        styles.append(classify([float(len(g)) for g in groups]))
    return styles
