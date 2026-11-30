"""Outils partagés : noms de notes, chargement mono, synchronisation sur les temps."""

from __future__ import annotations

from pathlib import Path

import librosa
import numpy as np

from .. import config

SHARPS = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
FLATS = ("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")
# Orthographe la plus courante pour une tonique isolée.
TONIC_NAMES = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")
HOP = 512


def note_names_for_key(tonic_pc: int, mode: str) -> tuple[str, ...]:
    """Bémols pour les tonalités à bémols (F, Bb, Eb, Ab, Db, Gb majeur et relatives)."""
    major_pc = tonic_pc if mode == "major" else (tonic_pc + 3) % 12
    return FLATS if major_pc in (5, 10, 3, 8, 1, 6) else SHARPS


def load_mono(path: Path, sr: int = config.ANALYSIS_SR) -> np.ndarray:
    y, _ = librosa.load(str(path), sr=sr, mono=True)
    return y.astype(np.float32)


def mix_signals(paths: list[Path], sr: int = config.ANALYSIS_SR) -> np.ndarray:
    signals = [load_mono(p, sr) for p in paths]
    n = min(len(s) for s in signals)
    return np.sum([s[:n] for s in signals], axis=0)


def beat_boundaries(beats: np.ndarray, duration: float) -> np.ndarray:
    """Bornes des segments [0, temps..., fin], strictement croissantes."""
    bounds = np.concatenate([[0.0], beats[(beats > 0.05) & (beats < duration - 0.05)], [duration]])
    return np.unique(bounds)


def sync_features(feat: np.ndarray, bounds: np.ndarray, sr: int, aggregate=np.median) -> np.ndarray:
    """Agrège des trames (d, T) sur les segments définis par `bounds` (secondes)."""
    frames = librosa.time_to_frames(bounds, sr=sr, hop_length=HOP)
    frames = np.clip(frames, 0, feat.shape[1])
    out = np.zeros((feat.shape[0], len(bounds) - 1), dtype=float)
    for i in range(len(bounds) - 1):
        a, b = frames[i], max(frames[i + 1], frames[i] + 1)
        seg = feat[:, a:min(b, feat.shape[1])]
        if seg.shape[1]:
            out[:, i] = aggregate(seg, axis=1)
    return out
