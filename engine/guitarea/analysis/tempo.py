"""Tempo, temps et premiers temps de mesure — F-ANA-02.

Backend par défaut : librosa (suivi de temps par programmation dynamique), BPM affiné par
régression linéaire sur les temps détectés, mesure supposée en 4/4 et phase des premiers
temps choisie par nouveauté harmonique + énergie grave. madmom (RNN + DBN) si installé.
"""

from __future__ import annotations

import importlib.util
import logging
from dataclasses import dataclass
from pathlib import Path

import librosa
import numpy as np

from .common import HOP, beat_boundaries, sync_features

log = logging.getLogger(__name__)


@dataclass
class BeatGrid:
    bpm: float
    beats: np.ndarray
    downbeats: np.ndarray
    beats_per_bar: int = 4
    backend: str = "librosa"

    @property
    def time_signature(self) -> str:
        return f"{self.beats_per_bar}/4"


def _refine_bpm(beats: np.ndarray, fallback: float) -> float:
    if len(beats) < 4:
        return float(fallback)
    slope = np.polyfit(np.arange(len(beats)), beats, 1)[0]
    return float(60.0 / slope) if slope > 0 else float(fallback)


def _downbeat_phase(y_harm: np.ndarray, sr: int, beats: np.ndarray, onset_env: np.ndarray,
                    duration: float, beats_per_bar: int) -> int:
    """Phase (0..n-1) des premiers temps : là où l'harmonie change et où le grave frappe."""
    if len(beats) < 2 * beats_per_bar:
        return 0
    chroma = librosa.feature.chroma_cqt(y=y_harm, sr=sr, hop_length=HOP)
    bounds = np.concatenate([beats, [duration]])
    sync = sync_features(chroma, bounds, sr)
    sync /= np.linalg.norm(sync, axis=0, keepdims=True) + 1e-9
    novelty = np.r_[0.0, 1.0 - np.sum(sync[:, 1:] * sync[:, :-1], axis=0)]
    frames = np.clip(librosa.time_to_frames(beats, sr=sr, hop_length=HOP), 0, len(onset_env) - 1)
    strength = onset_env[frames] / (onset_env[frames].max() + 1e-9)
    score = novelty / (novelty.max() + 1e-9) + 0.5 * strength
    phases = [score[p::beats_per_bar].mean() for p in range(beats_per_bar)]
    return int(np.argmax(phases))


def _madmom_grid(wav: Path) -> BeatGrid | None:  # pragma: no cover - extra optionnel
    try:
        from madmom.features.downbeats import DBNDownBeatTrackingProcessor, RNNDownBeatProcessor

        act = RNNDownBeatProcessor()(str(wav))
        res = DBNDownBeatTrackingProcessor(beats_per_bar=[3, 4], fps=100)(act)
    except Exception:
        log.exception("madmom a échoué : repli sur librosa")
        return None
    beats, pos = res[:, 0], res[:, 1].astype(int)
    bpb = int(pos.max()) if len(pos) else 4
    return BeatGrid(_refine_bpm(beats, 120.0), beats, beats[pos == 1], bpb, "madmom")


def estimate_beats(y_rhythm: np.ndarray, y_harm: np.ndarray, sr: int, duration: float,
                   wav_for_madmom: Path | None = None) -> BeatGrid:
    """`y_rhythm` : batterie (ou mix) ; `y_harm` : partie harmonique pour la phase de mesure."""
    if wav_for_madmom is not None and importlib.util.find_spec("madmom") is not None:
        grid = _madmom_grid(wav_for_madmom)
        if grid is not None and len(grid.beats) >= 4:
            return grid
    onset_env = librosa.onset.onset_strength(y=y_rhythm, sr=sr, hop_length=HOP, aggregate=np.median)
    tempo, beats = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr, hop_length=HOP,
                                           units="time", trim=False)
    beats = np.asarray(beats, dtype=float)
    beats = beats[(beats >= 0) & (beats < duration)]
    bpm = _refine_bpm(beats, float(np.atleast_1d(tempo)[0]) or 120.0)
    if len(beats) < 2:
        period = 60.0 / bpm
        beats = np.arange(0.0, duration, period)
    phase = _downbeat_phase(y_harm, sr, beats, onset_env, duration, 4)
    return BeatGrid(bpm=bpm, beats=beats, downbeats=beats[phase::4], beats_per_bar=4)


def bar_boundaries(grid: BeatGrid, duration: float) -> np.ndarray:
    """Bornes des mesures [début, premiers temps..., fin]."""
    return beat_boundaries(grid.downbeats, duration)
