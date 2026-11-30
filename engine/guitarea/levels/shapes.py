"""Formes d'accords : score de difficulté, coût de transition, dictionnaire versionné.

Convention du contrat : tableaux de 6 valeurs, index 0 = 6e corde (Mi grave),
``-1`` = corde non jouée, ``0`` = à vide. ``barre`` = ``{fret, fromString, toString}``
(numérotation guitariste 6..1) ou ``None``.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from .theory import GUITAR_NAMES, Chord, chord_tones, note_pc

OPEN_STRINGS = (4, 9, 2, 7, 11, 4)  # Mi La Ré Sol Si Mi (classes de hauteur)
OPEN_MIDI = (40, 45, 50, 55, 59, 64)
DATA_DIR = Path(__file__).parent / "data"
SHAPES_FILE = DATA_DIR / "chord_shapes.json"


def difficulty(frets: list[int], fingers: list[int], barre: dict | None) -> int:
    """Score de 1 à 10.

    = nombre de doigts distincts
      + 3 si barré (+1 si un doigt couvre plusieurs cordes sans barré déclaré : petit barré)
      + 1 par case d'écart au-delà de 3 entre frettes extrêmes
      + 1 si la forme est jouée à partir de la 7e case
      + 2 si une corde étouffée se trouve entre deux cordes jouées.
    """
    used = [f for f in fingers if f > 0]
    score = len(set(used))
    if barre:
        score += 3
    elif len(used) != len(set(used)):
        score += 1
    fretted = [f for f in frets if f > 0]
    if fretted:
        score += max(0, max(fretted) - min(fretted) - 3)
        if min(fretted) >= 7:
            score += 1
    played = [i for i, f in enumerate(frets) if f >= 0]
    if played and any(frets[i] < 0 for i in range(played[0], played[-1] + 1)):
        score += 2
    return max(1, min(10, score))


def transition_cost(a: dict | None, b: dict | None) -> int:
    """Nombre de doigts à déplacer pour passer de la forme ``a`` à la forme ``b``.

    Un doigt compte s'il est utilisé dans ``b`` à une position (cordes, case) différente
    de celle qu'il occupait dans ``a`` ; lever un doigt est gratuit.
    """
    if b is None:
        return 0
    pa = _finger_positions(a) if a is not None else {}
    return sum(1 for fg, pos in _finger_positions(b).items() if pa.get(fg) != pos)


_POS_CACHE: dict[tuple, dict[int, tuple]] = {}


def _finger_positions(shape: dict) -> dict[int, tuple]:
    """doigt -> ((corde, case), ...) ; mis en cache par (frets, fingers)."""
    key = (tuple(shape["frets"]), tuple(shape["fingers"]))
    pos = _POS_CACHE.get(key)
    if pos is None:
        acc: dict[int, list] = {}
        for idx, (fr, fg) in enumerate(zip(shape["frets"], shape["fingers"])):
            if fg > 0 and fr > 0:
                acc.setdefault(fg, []).append((idx, fr))
        pos = _POS_CACHE[key] = {k: tuple(v) for k, v in acc.items()}
    return pos


def shape_pcs(frets: list[int]) -> list[int]:
    """Classes de hauteur jouées, de la corde grave à l'aiguë."""
    return [(OPEN_STRINGS[i] + f) % 12 for i, f in enumerate(frets) if f >= 0]


def bass_pc(frets: list[int]) -> int | None:
    pcs = shape_pcs(frets)
    return pcs[0] if pcs else None


def check_shape(frets: list[int], chord: Chord) -> list[str]:
    """Erreurs de cohérence entre une forme et un accord (liste vide = OK)."""
    errors = []
    pcs = shape_pcs(frets)
    if not pcs:
        return ["aucune corde jouée"]
    foreign = set(pcs) - chord_tones(chord)
    if foreign:
        errors.append(f"notes étrangères {sorted(foreign)}")
    if chord.root not in pcs:
        errors.append("fondamentale absente")
    expected_bass = chord.bass if chord.bass is not None else chord.root
    if pcs[0] != expected_bass:
        errors.append("basse incorrecte")
    return errors


def public_shape(entry: dict) -> dict:
    """Forme au format du contrat (name, frets, fingers, barre, difficulty)."""
    return {
        "name": entry["name"],
        "frets": list(entry["frets"]),
        "fingers": list(entry["fingers"]),
        "barre": dict(entry["barre"]) if entry.get("barre") else None,
        "difficulty": entry["difficulty"],
    }


@lru_cache(maxsize=1)
def load_shapes() -> tuple[dict, ...]:
    """Charge data/chord_shapes.json et ajoute ``pc`` (classe de hauteur de la fondamentale)."""
    with SHAPES_FILE.open(encoding="utf-8") as fh:
        data = json.load(fh)
    out = []
    for e in data["shapes"]:
        e = dict(e)
        e["pc"] = note_pc(e["root"])
        out.append(e)
    return tuple(out)


@lru_cache(maxsize=1)
def shape_index() -> dict[tuple[int, str], tuple[dict, ...]]:
    idx: dict[tuple[int, str], list[dict]] = {}
    for e in load_shapes():
        idx.setdefault((e["pc"], e["quality"]), []).append(e)
    return {k: tuple(v) for k, v in idx.items()}


def slash_variant(entry: dict, bass: int) -> dict | None:
    """Renversement (basse imposée) dérivé d'une forme, ou None si injouable.

    On cherche, sur les cordes 6, 5 puis 4, une case donnant la basse à portée de main
    (écart ≤ 3 cases avec les autres doigts, doigt libre disponible) ; les cordes plus graves
    sont étouffées. La forme doit garder sa fondamentale.
    """
    frets, fingers = list(entry["frets"]), list(entry["fingers"])
    barre = entry.get("barre")
    root = entry["pc"]
    best = None
    for s in range(3):
        cand_frets = None
        if frets[s] >= 0 and (OPEN_STRINGS[s] + frets[s]) % 12 == bass:
            cand_frets, cand_fingers = frets[:], fingers[:]
        else:
            fretted = [f for i, f in enumerate(frets) if f > 0 and i != s]
            for g in range(13):
                if (OPEN_STRINGS[s] + g) % 12 != bass:
                    continue
                if barre and (6 - s) <= barre["fromString"] and g < barre["fret"]:
                    continue
                if g > 0 and fretted and (max(fretted + [g]) - min(fretted + [g]) > 3):
                    continue
                if g > 0 and not fretted and g > 5:
                    continue
                f2, fg2 = frets[:], fingers[:]
                f2[s] = g
                fg2[s] = 0
                if g > 0:
                    if barre and g == barre["fret"] and (6 - s) <= barre["fromString"]:
                        fg2[s] = 1
                    else:
                        free = [d for d in (1, 2, 3, 4) if d not in fg2]
                        if not free:
                            continue
                        fg2[s] = free[-1] if g >= max(fretted or [0]) else free[0]
                cand_frets, cand_fingers = f2, fg2
                break
        if cand_frets is None:
            continue
        for i in range(s):
            cand_frets[i], cand_fingers[i] = -1, 0
        pcs = shape_pcs(cand_frets)
        if root not in pcs or len(pcs) < 3:
            continue
        new_barre = barre
        if barre and barre["fromString"] > 6 - s:
            new_barre = dict(barre, fromString=6 - s)
        diff = difficulty(cand_frets, cand_fingers, new_barre)
        variant = dict(entry, frets=cand_frets, fingers=cand_fingers, barre=new_barre,
                       difficulty=diff, name=f"{entry['name']}/{GUITAR_NAMES[bass]}",
                       id=f"{entry['id']}/{GUITAR_NAMES[bass]}")
        if best is None or diff < best["difficulty"]:
            best = variant
    return best
