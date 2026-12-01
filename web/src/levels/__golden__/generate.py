"""Régénère les sorties « golden » du moteur de référence Python pour le test de parité TypeScript.

Usage (depuis la racine du dépôt) :
    PYTHONPATH=engine <venv>/bin/python web/src/levels/__golden__/generate.py

Chaque cas est écrit dans <nom>.json : { "input": doc, "levels": build_levels(doc),
"transposed": [ {semitones, level, withDoc, output} ] }. levels.test.ts vérifie que le port TypeScript
produit exactement la même chose.
"""

from __future__ import annotations

import json
import random
from pathlib import Path

from guitarea.levels import build_levels, transpose_level

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]


def grid(bpm: float, n_beats: int, per_bar: int, start: float = 0.0) -> dict:
    beat = 60.0 / bpm
    beats = [round(start + i * beat, 4) for i in range(n_beats)]
    return {"bpm": bpm, "timeSignature": f"{per_bar}/4", "beats": beats, "downbeats": beats[::per_bar]}


def chords_at(seq: list[tuple[str, float]], t0: float = 0.0) -> list[dict]:
    out, t = [], t0
    for sym, dur in seq:
        out.append({"start": round(t, 4), "end": round(t + dur, 4), "symbol": sym, "confidence": 0.8,
                    "userEdited": False})
        t += dur
    return out


def flat_key_with_n() -> dict:
    tempo = grid(84.0, 64, 4, start=0.31)
    beat = 60 / 84
    seq = [("N", 4 * beat), ("Bb", 4 * beat), ("F/A", 2 * beat), ("Gm7", 2 * beat), ("Eb", 4 * beat),
           ("N", 2 * beat), ("Cm7", 2 * beat), ("F7sus4", 3 * beat), ("F", beat), ("Ab", 4 * beat),
           ("Bb", 4 * beat), ("Ebmaj7", 4 * beat), ("Dm7b5", 2 * beat), ("G7b9", 2 * beat), ("Cm", 4 * beat),
           ("F9", 4 * beat), ("Bbadd9", 8 * beat)]
    dur = 0.31 + 64 * beat
    return {
        "schemaVersion": 1, "song": {"id": "sha256:golden-flat", "title": "Bémols et N", "durationSec": dur},
        "stems": [], "tempo": tempo, "key": {"tonic": "Bb", "mode": "major", "confidence": 0.7},
        "sections": [{"label": "intro", "start": 0.0, "end": 0.31 + 16 * beat},
                     {"label": "verse", "start": 0.31 + 16 * beat, "end": 0.31 + 40 * beat},
                     {"label": "chorus", "start": 0.31 + 40 * beat, "end": dur}],
        "chords": chords_at(seq, 0.31),
        "rhythm": [{"sectionIndex": 0, "subdivision": 16, "pattern": "D-xUD-xUD-xUD-xU", "accents": [0, 4, 8, 12],
                    "style": "strum"},
                   {"sectionIndex": 2, "subdivision": 8, "pattern": "D--UD-DU", "accents": [0, 3]}],
        "arpeggios": [{"sectionIndex": 1, "pickingPattern": "p-i-m-i-a-i", "midiRef": "guitar.mid"}],
        "levels": {}, "meta": {},
    }


def inversions_minor() -> dict:
    tempo = grid(100.0, 48, 4)
    seq = [("Am", 2.4), ("Am/G", 2.4), ("F/A", 1.2), ("Fmaj7", 1.2), ("E7/G#", 2.4), ("C/G", 2.4),
           ("G/B", 1.2), ("Dm7/C", 1.2), ("Bdim", 0.6), ("E7", 1.8), ("Am(maj7)", 2.4), ("C#m7b5", 1.2),
           ("Caug", 1.2), ("D6", 2.4), ("Esus4", 1.2), ("E", 1.2), ("A", 2.4)]
    return {
        "schemaVersion": 1, "song": {"id": "sha256:golden-inv", "title": "Renversements", "durationSec": 28.8},
        "stems": [], "tempo": tempo, "key": {"tonic": "A", "mode": "minor", "confidence": 0.6},
        "sections": [{"label": "verse", "start": 0.0, "end": 14.4}, {"label": "chorus", "start": 14.4, "end": 28.8}],
        "chords": chords_at(seq),
        "rhythm": [{"sectionIndex": 0, "subdivision": 16, "pattern": "D--UD-DUD--UD-DU", "accents": [0, 8],
                    "style": "strum"},
                   {"sectionIndex": 1, "subdivision": 8, "pattern": "D-DU-UDU", "accents": [0, 4], "style": "strum"}],
        "arpeggios": [], "levels": {}, "meta": {},
    }


def no_grid() -> dict:
    seq = [("E", 1.37), ("B", 0.93), ("C#m", 2.11), ("A", 1.7), ("E/G#", 0.45), ("F#m7", 2.2), ("B7", 1.9),
           ("Xyz", 0.8), ("E", 3.1), ("N.C.", 1.0), ("Gb", 1.5)]
    return {"song": {"durationSec": 18.0}, "chords": chords_at(seq, 0.12),
            "sections": [{"label": "section", "start": 0.0, "end": 18.0}], "key": None}


def waltz_eb() -> dict:
    rnd = random.Random(3)
    tempo = grid(138.0, 72, 3)
    tempo["beats"] = [round(b + rnd.uniform(-0.01, 0.01), 4) for b in tempo["beats"]]
    tempo["downbeats"] = tempo["beats"][::3]
    beat = 60 / 138
    pool = ["Eb", "Bb7", "Cm", "Ab", "Fm7", "Gm", "Abmaj7", "Bbsus4", "Eb/G", "Db"]
    seq, t = [], 0.0
    while t < 72 * beat - 1e-6:
        d = beat * rnd.choice([0.5, 1, 1, 2, 3, 3, 6])
        seq.append((rnd.choice(pool), d))
        t += d
    return {
        "schemaVersion": 1, "song": {"id": "sha256:golden-waltz", "title": "Valse", "durationSec": t},
        "stems": [], "tempo": tempo, "key": {"tonic": "Eb", "mode": "major", "confidence": 0.8},
        "sections": [{"label": "verse", "start": 0.0, "end": round(36 * beat, 4)},
                     {"label": "chorus", "start": round(36 * beat, 4), "end": round(t, 4)}],
        "chords": chords_at(seq),
        "rhythm": [{"sectionIndex": 0, "subdivision": 6, "pattern": "D-DUDU", "accents": [0]},
                   {"sectionIndex": 1, "subdivision": 12, "pattern": "D--UD-DUD-xU", "accents": [0, 6]}],
        "arpeggios": [{"sectionIndex": 0, "pickingPattern": "p-i-m-a-m-i", "midiRef": "guitar.mid"}],
        "levels": {}, "meta": {},
    }


def dense_random() -> dict:
    rnd = random.Random(11)
    bpm = 112.0
    beat = 60 / bpm
    tempo = {"bpm": bpm, "timeSignature": "4/4", "beats": [round(i * beat, 4) for i in range(120)]}
    tempo["downbeats"] = tempo["beats"][::4][:20]  # grille tronquée : prolongée par le moteur
    roots = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
    quals = ["", "m", "7", "maj7", "m7", "sus2", "add9", "dim7", "9", "13", "m6", "5", "7#9", "m11"]
    chords, t = [], 0.05
    while t < 120 * beat - 0.5:
        d = beat * rnd.choice([0.25, 0.5, 1, 1, 2, 2, 4])
        sym = rnd.choice(roots) + rnd.choice(quals)
        if rnd.random() < 0.15:
            sym += "/" + rnd.choice(roots)
        if rnd.random() < 0.05:
            sym = "N"
        chords.append({"start": round(t, 4), "end": round(t + d, 4), "symbol": sym})
        t += d
    return {
        "song": {"durationSec": round(t, 4)}, "tempo": tempo, "key": {"tonic": "F#", "mode": "minor"},
        "sections": [{"label": "section", "start": s * 16 * beat, "end": (s + 1) * 16 * beat} for s in range(7)],
        "chords": chords,
        "rhythm": [{"sectionIndex": i, "subdivision": 16,
                    "pattern": "".join(rnd.choice("DUx--") for _ in range(16)), "accents": [0, 6, 11],
                    "style": "arpeggio" if i == 3 else "strum"} for i in range(7)],
        "arpeggios": [{"sectionIndex": 3, "pickingPattern": "p, i, m, a"}],
    }


def cases() -> dict[str, dict]:
    with (ROOT / "fixtures" / "analysis.sample.json").open(encoding="utf-8") as fh:
        fixture = json.load(fh)
    return {"fixture": fixture, "flat-key-n": flat_key_with_n(), "inversions-minor": inversions_minor(),
            "no-grid": no_grid(), "waltz-eb": waltz_eb(), "dense-random": dense_random()}


def main() -> None:
    for name, doc in cases().items():
        levels = build_levels(doc)
        transposed = []
        for semis, lvl, with_doc in [(2, "beginner", True), (-3, "easy", True), (5, "intermediate", False),
                                     (-6, "advanced", False), (1, "beginner", False)]:
            out = transpose_level(levels[lvl], semis, doc=doc if with_doc else None, level_name=lvl)
            transposed.append({"semitones": semis, "level": lvl, "withDoc": with_doc, "output": out})
        payload = {"input": doc, "levels": levels, "transposed": transposed}
        (HERE / f"{name}.json").write_text(json.dumps(payload, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{name}.json")


if __name__ == "__main__":
    main()
