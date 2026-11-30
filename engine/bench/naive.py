"""Analyseur témoin naïf (librosa) : sert à vérifier que l'audio synthétique est réaliste et
que le banc discrimine (ni 0 %, ni 100 %). Ce n'est PAS le moteur de Guit Area (lot 1).

`python -m bench.run --only-synth --analyzer bench.naive:naive_analyzer`
"""

from __future__ import annotations

import numpy as np

from bench.labels import KEY_NAMES

QUALITIES = {"": (0, 4, 7), "m": (0, 3, 7), "7": (0, 4, 7, 10), "maj7": (0, 4, 7, 11), "m7": (0, 3, 7, 10)}
# Profils de Krumhansl-Kessler
KK_MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
KK_MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def _templates() -> tuple[np.ndarray, list[str]]:
    mats, names = [], []
    for root in range(12):
        for suffix, ivs in QUALITIES.items():
            v = np.zeros(12)
            for iv in ivs:
                v[(root + iv) % 12] = 1.0
            v[root] += 0.5  # la fondamentale pèse un peu plus
            mats.append(v / np.linalg.norm(v))
            names.append(KEY_NAMES[root] + suffix)
    return np.array(mats), names


def naive_analyzer(path, title=None, progress=None, use_separation=None) -> dict:
    import librosa

    y, sr = librosa.load(path, sr=22050, mono=True)
    duration = len(y) / sr
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    beats = librosa.frames_to_time(beat_frames, sr=sr)
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    bounds = np.concatenate([[0], beat_frames, [chroma.shape[1]]]).astype(int)
    bounds = np.unique(np.clip(bounds, 0, chroma.shape[1]))
    sync = librosa.util.sync(chroma, bounds, aggregate=np.median)
    times = librosa.frames_to_time(bounds, sr=sr)
    times[-1] = duration
    templ, names = _templates()
    norm = sync / np.maximum(1e-9, np.linalg.norm(sync, axis=0, keepdims=True))
    scores = templ @ norm
    best = scores.argmax(axis=0)
    energy = np.linalg.norm(sync, axis=0)
    chords = []
    for i, k in enumerate(best[: len(times) - 1]):
        sym = names[k] if energy[i] > 0.1 * energy.max() else "N"
        start, end = float(times[i]), float(times[i + 1])
        if chords and chords[-1]["symbol"] == sym:
            chords[-1]["end"] = end
        else:
            chords.append({"start": start, "end": end, "symbol": sym, "confidence": 0.5, "userEdited": False})
    profile = chroma.sum(axis=1)
    cands = [(np.corrcoef(profile, np.roll(p, t))[0, 1], KEY_NAMES[t], mode)
             for t in range(12) for p, mode in ((KK_MAJOR, "major"), (KK_MINOR, "minor"))]
    _, tonic, mode = max(cands)
    bpm = float(np.atleast_1d(tempo)[0])
    return {
        "schemaVersion": 1,
        "song": {"id": "sha256:naive", "title": title or "", "durationSec": duration},
        "stems": [],
        "tempo": {"bpm": bpm, "timeSignature": "4/4", "beats": beats.tolist(), "downbeats": beats[::4].tolist()},
        "key": {"tonic": tonic, "mode": mode, "confidence": 0.5},
        "sections": [],
        "chords": [c for c in chords if c["symbol"] != "N"],
        "rhythm": [],
        "arpeggios": [],
        "levels": {},
        "meta": {"engineVersion": "naive", "analysisSec": 0.0, "backends": {"chords": "naive-templates"}},
    }
