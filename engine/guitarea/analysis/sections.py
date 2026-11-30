"""Sections — F-ANA-05 : segmentation en blocs de mesures puis étiquetage.

1. Frontières : nouveauté (noyau en damier) d'une matrice d'auto-similarité des mesures qui mêle
   timbre/harmonie (cosinus chroma + MFCC) et niveau sonore (écart en dB) ; pics séparés d'au
   moins MIN_BARS mesures.
2. Regroupement : deux blocs dont les caractéristiques moyennes se ressemblent (cosinus ≥ seuil)
   et de niveau voisin (≤ SAME_GROUP_DB) sont des répétitions ; deux blocs consécutifs du même
   groupe sont fusionnés.
3. Étiquettes :
   - refrain (`chorus`) : groupe répété qui maximise répétitions + énergie (le plus répété et le plus fort) ;
   - couplet (`verse`) : autre groupe répété apparaissant le plus tôt ;
   - `intro` / `outro` : bloc unique en tête / en fin (au moins 3 blocs) ;
   - `bridge` : bloc unique après le premier refrain ;
   - `section` : le reste (pré-refrain, autres répétitions, morceau sans structure claire).
"""

from __future__ import annotations

import numpy as np

MIN_BARS = 4  # une section fait au moins 4 mesures
KERNEL_HALF = 4  # demi-largeur du noyau en damier, en mesures
ENERGY_DB_SCALE = 3.0  # similarité de niveau = exp(-|écart dB| / 3)
W_ENERGY_SSM = 0.5  # part du niveau sonore dans l'auto-similarité
SAME_GROUP_DB = 3.0
PEAK_STD = 0.5  # seuil des pics : moyenne + 0,5 écart-type de la nouveauté
SAME_GROUP_SIM = 0.95
W_REPEAT, W_ENERGY = 1.0, 1.0


def to_db(energy: np.ndarray) -> np.ndarray:
    return 20 * np.log10(np.maximum(np.asarray(energy, dtype=float), 1e-6))


def similarity(features: np.ndarray, energy_db: np.ndarray | None = None) -> np.ndarray:
    f = features / (np.linalg.norm(features, axis=0, keepdims=True) + 1e-9)
    ssm = f.T @ f
    if energy_db is not None:
        level = np.exp(-np.abs(energy_db[:, None] - energy_db[None, :]) / ENERGY_DB_SCALE)
        ssm = (1 - W_ENERGY_SSM) * ssm + W_ENERGY_SSM * level
    return ssm


def novelty(features: np.ndarray, energy_db: np.ndarray | None = None, half: int = KERNEL_HALF) -> np.ndarray:
    """Courbe de nouveauté (n,) : changement entre les `half` mesures avant et après chaque frontière."""
    ssm = similarity(features, energy_db)
    n = ssm.shape[0]
    sign = np.r_[-np.ones(half), np.ones(half)]
    kernel = np.outer(sign, sign)  # + à l'intérieur de chaque bloc, − entre les deux blocs
    out = np.zeros(n)
    for i in range(half, n - half + 1):
        out[i] = float(np.sum(kernel * ssm[i - half:i + half, i - half:i + half]))
    return out


def boundaries(features: np.ndarray, energy_db: np.ndarray | None = None, min_bars: int = MIN_BARS) -> list[int]:
    """Indices de mesures où commence chaque section (0 inclus)."""
    n = features.shape[1]
    nov = novelty(features, energy_db, min(KERNEL_HALF, max(1, n // 4)))
    inner = nov[min_bars:n - min_bars + 1] if n >= 2 * min_bars else np.array([])
    if inner.size == 0:
        return [0]
    threshold = inner.mean() + PEAK_STD * inner.std()
    candidates = [i for i in range(min_bars, n - min_bars + 1)
                  if nov[i] > threshold and nov[i] >= nov[max(i - 1, 0)] and nov[i] >= nov[min(i + 1, n - 1)]]
    chosen: list[int] = []
    for i in sorted(candidates, key=lambda i: -nov[i]):
        if all(abs(i - j) >= min_bars for j in chosen):
            chosen.append(i)
    return [0, *sorted(chosen)]


def group_spans(features: np.ndarray, spans: list[tuple[int, int]], energy_db: np.ndarray | None = None,
                sim: float = SAME_GROUP_SIM) -> list[int]:
    """Identifiant de groupe par bloc (= index du premier bloc semblable)."""
    means = np.array([features[:, a:b].mean(axis=1) for a, b in spans])
    means /= np.linalg.norm(means, axis=1, keepdims=True) + 1e-9
    levels = np.array([energy_db[a:b].mean() for a, b in spans]) if energy_db is not None else np.zeros(len(spans))
    groups = [-1] * len(spans)
    for i in range(len(spans)):
        if groups[i] < 0:
            groups[i] = i
            for j in range(i + 1, len(spans)):
                if groups[j] < 0 and means[i] @ means[j] >= sim and abs(levels[i] - levels[j]) <= SAME_GROUP_DB:
                    groups[j] = i
    return groups


def label_spans(groups: list[int], energies: list[float]) -> list[str]:
    n = len(groups)
    if n == 1:
        return ["section"]
    counts = {g: groups.count(g) for g in groups}
    e = np.asarray(energies, dtype=float)
    e_norm = (e - e.min()) / (np.ptp(e) + 1e-9)
    group_energy = {g: float(np.mean([e_norm[i] for i in range(n) if groups[i] == g])) for g in counts}
    repeated = [g for g in counts if counts[g] > 1]
    names: dict[int, str] = {}
    if repeated:
        top = max(counts[g] for g in repeated)
        chorus = max(repeated, key=lambda g: (W_REPEAT * counts[g] / top + W_ENERGY * group_energy[g], -g))
        names[chorus] = "chorus"
        others = [g for g in repeated if g != chorus]
        if others:
            names[min(others, key=lambda g: groups.index(g))] = "verse"
    first_chorus = next((i for i, g in enumerate(groups) if names.get(g) == "chorus"), n)
    labels = []
    for i, g in enumerate(groups):
        if g in names:
            labels.append(names[g])
        elif counts[g] > 1:
            labels.append("section")
        elif i == 0 and n > 2:
            labels.append("intro")
        elif i == n - 1 and n > 2:
            labels.append("outro")
        elif i > first_chorus:
            labels.append("bridge")
        else:
            labels.append("section")
    return labels


def segment(features: np.ndarray, bar_bounds: np.ndarray, energy: np.ndarray, duration: float) -> list[dict]:
    """`features` (d, n_bars) et `energy` (n_bars,) synchronisés sur les mesures `bar_bounds` (n_bars+1)."""
    n_bars = features.shape[1]
    if n_bars < 2 * MIN_BARS:
        return [{"label": "section", "start": 0.0, "end": round(duration, 3)}]
    db = to_db(energy)
    starts = boundaries(features, db)
    spans = list(zip(starts, [*starts[1:], n_bars]))
    groups = group_spans(features, spans, db)
    # Deux blocs consécutifs du même groupe ne font qu'une section.
    merged: list[tuple[int, int]] = []
    merged_groups: list[int] = []
    for span, g in zip(spans, groups):
        if merged_groups and merged_groups[-1] == g:
            merged[-1] = (merged[-1][0], span[1])
        else:
            merged.append(span)
            merged_groups.append(g)
    labels = label_spans(merged_groups, [float(energy[a:b].mean()) for a, b in merged])
    sections = []
    for (a, b), label in zip(merged, labels):
        start = 0.0 if a == 0 else float(bar_bounds[a])
        end = duration if b == n_bars else float(bar_bounds[b])
        sections.append({"label": label, "start": round(start, 3), "end": round(end, 3)})
    return sections
