"""Arpèges par niveau (F-ARP-02/03) : tablature générée à partir des formes du niveau.

- Débutant : fondamentale au temps 1 (pouce) + accord gratté une fois au temps 3.
- Facile : fondamentale puis les 3 cordes aiguës en croches (arpège montant sur 4 cordes).
- Intermédiaire : motif p-i-m-a (``pickingPattern`` détecté s'il existe, sinon p-i-m-a).
- Avancé : même motif sur la forme réelle (renversements : la basse jouée est la basse réelle).
  L'arpège détecté note à note (transcription MIDI) est hors MVP : non utilisé ici.

``notes[].step`` est compté en croches depuis la première mesure de la section ;
``string`` : 1 = Mi aigu, 6 = Mi grave.
"""

from __future__ import annotations

from collections.abc import Callable

from .shapes import OPEN_STRINGS
from .theory import Chord
from .timing import Grid

DEFAULT_PICKING = "p-i-m-a"
FINGERS = ("p", "i", "m", "a")


def picking_tokens(pattern: str | None) -> list[str]:
    raw = (pattern or "").replace(" ", "-").replace(",", "-").split("-")
    tokens = [t.strip().lower() for t in raw if t.strip().lower() in FINGERS]
    return tokens or list(FINGERS)


def string_roles(shape: dict, chord: Chord, real_bass: bool) -> tuple[int, list[int], list[int]]:
    """(index de la basse, [index i, m, a], cordes jouées depuis la basse)."""
    frets = shape["frets"]
    played = [i for i, f in enumerate(frets) if f >= 0]
    bass = played[0]
    if not real_bass:
        bass = next((i for i in played if (OPEN_STRINGS[i] + frets[i]) % 12 == chord.root), played[0])
    upper = [i for i in played if i > bass]
    trebles = upper[-3:] if upper else [bass]
    while len(trebles) < 3:
        trebles.append(trebles[-1])
    return bass, trebles, [i for i in played if i >= bass]


def _note(step: int, idx: int, shape: dict, finger: str) -> dict:
    return {"step": step, "string": 6 - idx, "fret": shape["frets"][idx], "finger": finger}


def level_arpeggios(sections: list[dict], doc_arpeggios: list[dict], level: str, grid: Grid,
                    chord_at: Callable[[float], tuple[Chord, dict] | None]) -> list[dict]:
    picking_by_section = {}
    for item in doc_arpeggios or []:
        si = item.get("sectionIndex")
        if isinstance(si, int) and si not in picking_by_section:
            picking_by_section[si] = item.get("pickingPattern")
    spb = max(1, grid.meter.steps16 // 2)            # croches par mesure
    beat8 = max(1, grid.meter.beat_steps16 // 2)
    strum_step = (spb // beat8 // 2) * beat8         # temps 3 en 4/4
    out = []
    for si, sec in enumerate(sections):
        try:
            start, end = float(sec["start"]), float(sec["end"])
        except (KeyError, TypeError, ValueError):
            continue
        if end <= start:
            continue
        if level == "beginner":
            tokens, picking = None, "p-accord"
        elif level == "easy":
            tokens = list(FINGERS)
            picking = "-".join(tokens)
        else:
            tokens = picking_tokens(picking_by_section.get(si) or DEFAULT_PICKING)
            picking = "-".join(tokens)
        notes: list[dict] = []
        bars = grid.bar_starts(start, end)
        for k, t_bar in enumerate(bars):
            t_next = bars[k + 1] if k + 1 < len(bars) else t_bar + grid.bar_length_at(t_bar)
            dt = (t_next - t_bar) / spb
            for i in range(spb):
                t = t_bar + i * dt
                if t >= end - 1e-6:
                    break
                found = chord_at(t + 1e-4)
                if found is None:
                    continue
                chord, shape = found
                bass, (s_i, s_m, s_a), strum = string_roles(shape, chord, real_bass=level == "advanced")
                step = k * spb + i
                if level == "beginner":
                    if i == 0:
                        notes.append(_note(step, bass, shape, "p"))
                    elif i == strum_step:
                        notes.extend(_note(step, idx, shape, "p") for idx in strum)
                    continue
                finger = tokens[i % len(tokens)]
                idx = {"p": bass, "i": s_i, "m": s_m, "a": s_a}[finger]
                notes.append(_note(step, idx, shape, finger))
        out.append({"sectionIndex": si, "picking": picking, "subdivision": spb, "notes": notes})
    return out
