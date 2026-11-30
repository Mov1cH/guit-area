"""Adaptation de la grille d'accords à un niveau.

Étapes (cadrage §4) : normalisation -> réduction de qualité -> meilleur capodastre ->
substitution des accords hors vocabulaire -> fusion des changements trop rapides ->
choix des formes (difficulté + transitions) -> mesure de l'écart harmonique.
"""

from __future__ import annotations

import bisect
import itertools
import math
from dataclasses import dataclass
from functools import lru_cache

from .shapes import shape_index, slash_variant, transition_cost
from .spec import LEVELS, QUALITY_CHAIN, LevelSpec
from .theory import Chord, Key, chord_tones

SUBST_PENALTY = 4.0       # coût ajouté à une forme de substitution
CHAIN_PENALTY = 1.0       # réduction plus forte que celle imposée par le niveau
TRANSITION_WEIGHT = 0.5   # poids des doigts à déplacer dans le choix des formes
TRANSPOSE_PENALTY = 4.0   # + |t| : jouer dans la tonalité d'origine est privilégié
WRONG_SIMILARITY = 0.5    # cosinus de chromas en dessous duquel un temps « sonne faux »
VERY_SIMPLIFIED_RATIO = 0.20


@dataclass(frozen=True)
class Resolution:
    """Accord joué (relatif au capodastre) et formes possibles pour un accord sonnant."""
    played: Chord
    shapes: tuple[dict, ...]
    substituted: bool
    cost: float


@lru_cache(maxsize=8)
def vocabulary(level: str) -> dict[tuple[int, str], tuple[dict, ...]]:
    spec = LEVELS[level]
    out = {}
    for key, shapes in shape_index().items():
        ok = tuple(s for s in shapes if spec.allows(s))
        if ok:
            out[key] = ok
    return out


def _min_diff(shapes) -> int:
    return min(s["difficulty"] for s in shapes)


@lru_cache(maxsize=65536)
def resolve(level: str, root: int, quality: str, bass: int | None, key_major: int) -> Resolution:
    """Réduit puis, si besoin, substitue un accord (déjà exprimé relativement au capodastre)."""
    spec = LEVELS[level]
    vocab = vocabulary(level)
    forced = True
    for q in QUALITY_CHAIN[quality]:
        if spec.qualities is not None and q not in spec.qualities:
            continue
        shapes = vocab.get((root, q))
        if shapes:
            penalty = 0.0 if forced else CHAIN_PENALTY
            if spec.keep_bass and bass is not None and bass != root:
                slash = tuple(v for s in shapes if (v := slash_variant(s, bass)) is not None and spec.allows(v))
                if slash:
                    return Resolution(Chord(root, q, (), bass), slash, False, _min_diff(slash) + penalty)
            return Resolution(Chord(root, q), shapes, False, _min_diff(shapes) + penalty)
        forced = False
    return _substitute(spec, root, quality, Key(key_major))


@lru_cache(maxsize=8)
def _vocab_entries(level: str) -> tuple:
    """(accord, notes, difficulté minimale, formes) pour chaque accord du vocabulaire."""
    out = []
    for (r, q), shapes in sorted(vocabulary(level).items()):
        cand = Chord(r, q)
        out.append((cand, chord_tones(cand), _min_diff(shapes), shapes))
    return tuple(out)


def _substitute(spec: LevelSpec, root: int, quality: str, key: Key) -> Resolution:
    """Accord du vocabulaire le plus proche : notes communes, même fondamentale, relatif,
    même fonction tonale, diatonique, puis forme la plus facile."""
    target = Chord(root, quality)
    tt = chord_tones(target, with_bass=False)
    t_func = key.function(target)
    scale = key.scale()
    best, best_score = None, None
    for cand, tones, diff, shapes in _vocab_entries(spec.name):
        r = cand.root
        relative = (target.is_minor and not cand.is_minor and r == (root + 3) % 12) or (
            not target.is_minor and cand.is_minor and r == (root + 9) % 12)
        score = (
            len(tt & tones),
            r == root,
            relative,
            t_func is not None and key.function(cand) == t_func,
            tones <= scale,
            -diff,
            -r, cand.quality,
        )
        if best_score is None or score > best_score:
            best, best_score = (cand, shapes), score
    cand, shapes = best
    return Resolution(cand, shapes, True, _min_diff(shapes) + SUBST_PENALTY)


def choose_capo(spec: LevelSpec, sounding: list[Chord], key: Key,
                transposes: tuple[int, ...] = (0,)) -> tuple[int, int, float]:
    """(capo, transposition, coût) minimisant la somme des difficultés des formes nécessaires.

    Coût = Σ difficulté des accords distincts (+ pénalités de substitution) + capo × pénalité
    du niveau + pénalité de transposition (0 pour la tonalité d'origine)."""
    distinct = sorted({(c.root, c.quality, c.bass) for c in sounding},
                      key=lambda x: (x[0], x[1], -1 if x[2] is None else x[2]))
    best = None
    for t in transposes:
        tpen = 0.0 if t == 0 else TRANSPOSE_PENALTY + abs(t)
        for capo in spec.capo_positions:
            shift = t - capo
            cost = tpen + spec.capo_penalty * capo
            for r, q, b in distinct:
                cost += resolve(spec.name, (r + shift) % 12, q, None if b is None else (b + shift) % 12,
                                (key.major_tonic + shift) % 12).cost
            cand = (round(cost, 6), capo, abs(t), t)
            if best is None or cand < best:
                best = cand
    if best is None:
        return 0, 0, 0.0
    return best[1], best[3], best[0]


# --- Fusion ------------------------------------------------------------------

@dataclass
class Segment:
    start: float
    end: float
    key: str                       # identifiant de l'accord joué (« N » si pas d'accord)
    source: int                    # index de l'accord détecté


def merge_segments(segments: list[Segment], points: list[float] | None) -> list[tuple[float, float, str, int]]:
    """Affecte à chaque case de grille l'accord dominant (plus long recouvrement), puis
    fusionne les cases consécutives identiques. ``points=None`` : pas de grille.

    Renvoie (début, fin, clé jouée, index de l'accord détecté dominant)."""
    if not segments:
        return []
    t0, t_end = segments[0].start, max(s.end for s in segments)
    if points is None:
        cells = [(s.start, s.end) for s in segments]
    else:
        inner = [p for p in points if t0 + 1e-6 < p < t_end - 1e-6]
        bounds = [t0] + inner + [t_end]
        cells = list(itertools.pairwise(bounds))
    src_key = {s.source: s.key for s in segments}
    out: list[list] = []  # [start, end, key, {source: overlap}]
    j = 0
    for a, b in cells:
        while j < len(segments) and segments[j].end <= a + 1e-9:
            j += 1
        per_key: dict[str, float] = {}
        per_src: dict[int, float] = {}
        k = j
        while k < len(segments) and segments[k].start < b - 1e-9:
            s = segments[k]
            ov = min(b, s.end) - max(a, s.start)
            if ov > 0:
                per_key[s.key] = per_key.get(s.key, 0.0) + ov
                per_src[s.source] = per_src.get(s.source, 0.0) + ov
            k += 1
        if not per_key:
            continue
        key = max(per_key, key=lambda x: per_key[x])  # premier rencontré en cas d'égalité
        srcs = {i: v for i, v in per_src.items() if src_key[i] == key}
        if out and out[-1][2] == key and abs(out[-1][1] - a) < 1e-6:
            out[-1][1] = b
            for i, v in srcs.items():
                out[-1][3][i] = out[-1][3].get(i, 0.0) + v
        else:
            out.append([a, b, key, srcs])
    return [(a, b, key, max(src, key=lambda i: (src[i], -i))) for a, b, key, src in out]


# --- Choix des formes ----------------------------------------------------------

def select_shapes(options: list[tuple[dict, ...] | None]) -> list[dict | None]:
    """Viterbi : minimise Σ difficulté + TRANSITION_WEIGHT × doigts à déplacer."""
    result: list[dict | None] = [None] * len(options)
    idx = [i for i, o in enumerate(options) if o]
    if not idx:
        return result
    prev_costs = [float(s["difficulty"]) for s in options[idx[0]]]
    back: list[list[int]] = []
    for pi, ci in itertools.pairwise(idx):
        prev, cur = options[pi], options[ci]
        costs, ptr = [], []
        for s in cur:
            cands = [prev_costs[j] + TRANSITION_WEIGHT * transition_cost(prev[j], s) for j in range(len(prev))]
            best_j = min(range(len(prev)), key=lambda j: (cands[j], j))
            costs.append(cands[best_j] + s["difficulty"])
            ptr.append(best_j)
        prev_costs = costs
        back.append(ptr)
    j = min(range(len(prev_costs)), key=lambda x: (prev_costs[x], x))
    for step in range(len(idx) - 1, -1, -1):
        result[idx[step]] = options[idx[step]][j]
        if step > 0:
            j = back[step - 1][j]
    return result


# --- Écart harmonique -----------------------------------------------------------

def similarity(a: frozenset[int], b: frozenset[int]) -> float:
    """Cosinus entre deux gabarits de chroma binaires."""
    if not a or not b:
        return 0.0
    return len(a & b) / math.sqrt(len(a) * len(b))


def wrong_ratio(samples: list[float], original: list[tuple[float, float, frozenset | None]],
                level: list[tuple[float, float, frozenset | None]]) -> float:
    """Part des instants (temps) où l'accord du niveau s'écarte de l'original."""
    def at(spans, starts, t):
        i = bisect.bisect_right(starts, t) - 1
        if i >= 0 and spans[i][0] <= t < spans[i][1]:
            return spans[i][2]
        return None

    o_starts = [s[0] for s in original]
    l_starts = [s[0] for s in level]
    total = wrong = 0
    for t in samples:
        o = at(original, o_starts, t + 1e-3)
        if not o:
            continue
        total += 1
        lv = at(level, l_starts, t + 1e-3)
        if not lv or similarity(o, lv) < WRONG_SIMILARITY:
            wrong += 1
    return wrong / total if total else 0.0
