"""Sections : segmentation par regroupement agglomératif de mesures (chroma + MFCC),
puis étiquetage heuristique (refrain = groupe le plus répété et le plus énergique)."""

from __future__ import annotations

import librosa
import numpy as np

SECONDS_PER_SECTION = 20.0
MAX_SECTIONS = 10
SAME_GROUP_SIM = 0.92
MIN_BARS = 4  # une section fait au moins 4 mesures


def _k(duration: float, n_bars: int) -> int:
    return int(np.clip(round(duration / SECONDS_PER_SECTION), 1, min(MAX_SECTIONS, max(1, n_bars // 2))))


def segment(features: np.ndarray, bar_bounds: np.ndarray, energy: np.ndarray, duration: float) -> list[dict]:
    """`features` (d, n_bars) et `energy` (n_bars,) synchronisés sur les mesures `bar_bounds` (n_bars+1)."""
    n_bars = features.shape[1]
    if n_bars < 4:
        return [{"label": "section", "start": 0.0, "end": round(duration, 3)}]
    k = _k(duration, n_bars)
    starts = [0] if k == 1 else sorted(set(librosa.segment.agglomerative(features, k).tolist()) | {0})
    starts = _merge_short(starts, n_bars)
    spans = list(zip(starts, starts[1:] + [n_bars]))
    feats = np.array([features[:, a:b].mean(axis=1) for a, b in spans])
    feats /= np.linalg.norm(feats, axis=1, keepdims=True) + 1e-9
    groups = [-1] * len(spans)
    for i in range(len(spans)):
        if groups[i] < 0:
            groups[i] = i
            for j in range(i + 1, len(spans)):
                if groups[j] < 0 and feats[i] @ feats[j] >= SAME_GROUP_SIM:
                    groups[j] = i
    labels = _label(spans, groups, [float(energy[a:b].mean()) for a, b in spans])
    sections = []
    for (a, b), label in zip(spans, labels):
        start = 0.0 if a == 0 else float(bar_bounds[a])
        end = duration if b == n_bars else float(bar_bounds[b])
        sections.append({"label": label, "start": round(start, 3), "end": round(end, 3)})
    return sections


def _merge_short(starts: list[int], n_bars: int) -> list[int]:
    """Supprime les frontières qui créeraient des sections de moins de MIN_BARS mesures."""
    kept = [0]
    for b in starts[1:]:
        if b - kept[-1] >= MIN_BARS and n_bars - b >= MIN_BARS:
            kept.append(b)
    return kept


def _label(spans: list[tuple[int, int]], groups: list[int], energies: list[float]) -> list[str]:
    n = len(spans)
    if n == 1:
        return ["section"]
    counts = {g: groups.count(g) for g in set(groups)}
    repeated = sorted((g for g, c in counts.items() if c > 1),
                      key=lambda g: (counts[g], np.mean([e for e, gg in zip(energies, groups) if gg == g])),
                      reverse=True)
    names = {}
    if repeated:
        names[repeated[0]] = "chorus"
    if len(repeated) > 1:
        names[repeated[1]] = "verse"
    labels = []
    for i, g in enumerate(groups):
        if g in names:
            labels.append(names[g])
        elif counts[g] == 1 and i == 0 and n > 2:
            labels.append("intro")
        elif counts[g] == 1 and i == n - 1 and n > 2:
            labels.append("outro")
        elif counts[g] == 1 and repeated:
            labels.append("bridge")
        else:
            labels.append("verse" if "verse" not in names.values() else "section")
    return labels
