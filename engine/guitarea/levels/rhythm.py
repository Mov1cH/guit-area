"""Rythmique par niveau (F-RYT-02, données).

1. Quantification sur la double croche.
2. Retrait des attaques par importance métrique décroissante :
   Avancé = motif complet ; Intermédiaire = sans doubles croches (garde syncopes, accents,
   étouffés) ; Facile = croches bas-haut, temps toujours joués, sans étouffés ni syncopes ;
   Débutant = noires, tout en bas.
3. Coups bas/haut recalculés selon le balancier (contrat) : pas pair = D, impair = U ;
   chaque niveau émet la plus petite subdivision qui représente son motif (8 sans double croche).
4. Nom pédagogique : motif le plus proche (distance de Hamming) de data/strum_patterns.json.
"""

from __future__ import annotations

import json
from functools import lru_cache

from .shapes import DATA_DIR
from .timing import Meter

ATTACKS = "DUx"
DEFAULT_NAME = "Motif détecté"


@lru_cache(maxsize=1)
def load_patterns() -> tuple[dict, ...]:
    with (DATA_DIR / "strum_patterns.json").open(encoding="utf-8") as fh:
        return tuple(json.load(fh)["patterns"])


def _norm(c: str) -> str:
    if c in "Dd":
        return "D"
    if c in "Uu":
        return "U"
    if c in "xX":
        return "x"
    return "-"


def quantize16(pattern: str, meter: Meter) -> list[str]:
    """Projette un motif d'une mesure (n pas) sur la grille de doubles croches."""
    n16 = meter.steps16
    out = ["-"] * n16
    n = len(pattern)
    if n == 0:
        return out
    for i, c in enumerate(pattern):
        c = _norm(c)
        if c == "-":
            continue
        j = min(n16 - 1, round(i * n16 / n))
        if out[j] == "-":
            out[j] = c
    return out


def _map_accents(accents, n_from: int, n_to: int) -> set[int]:
    out = set()
    for a in accents or []:
        try:
            j = round(int(a) * n_to / n_from)
        except (TypeError, ValueError):
            continue
        if 0 <= j < n_to:
            out.add(j)
    return out


def balance(cells: list[str]) -> list[str]:
    """Bas/haut selon le balancier : la main descend sur les pas pairs et monte sur les impairs
    (pas = unité de battue : croche, ou double croche si le motif en contient)."""
    return [c if c in "-x" else ("D" if i % 2 == 0 else "U") for i, c in enumerate(cells)]


def _to_16(pattern: str, n16: int) -> str:
    """Réécrit un motif en doubles croches selon la convention du balancier : en subdivision 16,
    le « et » d'un motif en croches devient un coup bas (pas pair)."""
    n = len(pattern)
    if n == n16:
        return pattern
    out = ["-"] * n16
    for i, c in enumerate(pattern):
        if c != "-":
            out[min(n16 - 1, round(i * n16 / n))] = c
    return "".join(balance(out))


def hamming(a: str, b: str) -> int:
    return sum(x != y for x, y in zip(a, b)) + abs(len(a) - len(b))


def strokes_label(pattern: str) -> str:
    """Coups dans l'ordre : B (bas), H (haut), X (étouffé)."""
    names = {"D": "B", "U": "H", "x": "X"}
    return " ".join(names[c] for c in (_norm(ch) for ch in pattern) if c != "-")


def pattern_name(pattern: str, meter: Meter) -> str:
    """Nom de la bibliothèque si le motif est identique (doubles croches), sinon les coups réels."""
    n16 = meter.steps16
    sig = f"{meter.numerator}/{meter.denominator}"
    target = _to_16(pattern, n16)
    for p in load_patterns():
        if p["timeSignature"] == sig and hamming(target, _to_16(p["pattern"], n16)) == 0:
            return p["name"]
    strokes = strokes_label(pattern)
    return f"{DEFAULT_NAME} : {strokes}" if strokes else DEFAULT_NAME


def level_pattern(pattern: str, subdivision: int | None, accents, meter: Meter,
                  level: str) -> tuple[str, int, list[int]]:
    """(motif, subdivision, accents) pour un niveau à partir d'un motif détecté."""
    n16 = meter.steps16
    n8 = n16 // 2
    beat8 = max(1, meter.beat_steps16 // 2)
    src_n = len(pattern) or (subdivision or 8)
    s16 = quantize16(pattern, meter)
    acc16 = _map_accents(accents, src_n, n16)

    if level == "advanced":
        if any(c != "-" for i, c in enumerate(s16) if i % 2 == 1):  # vraies doubles croches
            cells = balance(s16)
            return "".join(cells), n16, sorted(a for a in acc16 if cells[a] != "-")
        level = "intermediate"  # motif en croches : subdivision minimale = croches

    e8 = [s16[2 * k] for k in range(n8)]          # retire les doubles croches
    acc8 = {a // 2 for a in acc16 if a % 2 == 0}
    if level == "intermediate":
        cells = balance(e8)
        return "".join(cells), n8, sorted(a for a in acc8 if cells[a] != "-")

    if level == "easy":
        cells = ["D" if c == "x" else c for c in e8]  # étouffés -> coups normaux
        for k in range(0, n8, beat8):                 # les temps sont toujours joués
            if cells[k] == "-":
                cells[k] = "D"
        cells = balance(cells)
        acc = sorted(a for a in acc8 if a % beat8 == 0) or [0]
        return "".join(cells), n8, acc

    cells = ["D" if k % beat8 == 0 else "-" for k in range(n8)]  # Débutant : noires en bas
    return "".join(cells), n8, [0]


def level_rhythm(doc_rhythm: list[dict], n_sections: int, meter: Meter, level: str) -> list[dict]:
    """Rythmique d'un niveau pour chaque section.

    Section sans motif détecté : Débutant (noires) et Facile (croches) reçoivent un motif
    générique ; Intermédiaire et Avancé n'inventent rien."""
    by_section: dict[int, dict] = {}
    for item in doc_rhythm or []:
        si = item.get("sectionIndex")
        if isinstance(si, int) and si not in by_section and item.get("pattern"):
            by_section[si] = item
    out = []
    n8 = meter.steps16 // 2
    sections = sorted(set(range(n_sections)) | set(by_section))
    for si in sections:
        item = by_section.get(si)
        if item is None:
            if level not in ("beginner", "easy"):
                continue
            item = {"pattern": "DU" * (n8 // 2) + "D" * (n8 % 2), "subdivision": n8, "accents": [0]}
        pattern, sub, accents = level_pattern(item["pattern"], item.get("subdivision"),
                                              item.get("accents"), meter, level)
        out.append({"sectionIndex": si, "subdivision": sub, "pattern": pattern,
                    "accents": accents, "name": pattern_name(pattern, meter)})
    return out
