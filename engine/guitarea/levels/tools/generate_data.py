"""Génère data/chord_shapes.json et data/strum_patterns.json.

Usage (depuis engine/) : ``.venv/bin/python -m guitarea.levels.tools.generate_data``

- Formes ouvertes : écrites à la main ci-dessous (OPEN_SHAPES).
- Formes mobiles (barrés E/A, puissance, dim, aug, 6, 9, 13...) : gabarits transposés
  sur les 12 fondamentales (MOVABLE_TEMPLATES).
Chaque forme est vérifiée (notes de l'accord uniquement, fondamentale à la basse) et son
score de difficulté calculé par ``shapes.difficulty`` : ne jamais l'écrire à la main.
"""

from __future__ import annotations

import json
import sys

from guitarea.levels.shapes import DATA_DIR, OPEN_STRINGS, check_shape, difficulty
from guitarea.levels.theory import GUITAR_NAMES, QUALITY_DISPLAY, parse_chord

SHAPES_VERSION = 1
PATTERNS_VERSION = 1

# (symbole, frets, doigts) — index 0 = Mi grave.
OPEN_SHAPES = [
    # Débutant
    ("C", [-1, 3, 2, 0, 1, 0], [0, 3, 2, 0, 1, 0]),
    ("A", [-1, 0, 2, 2, 2, 0], [0, 0, 1, 2, 3, 0]),
    ("G", [3, 2, 0, 0, 0, 3], [2, 1, 0, 0, 0, 3]),
    ("E", [0, 2, 2, 1, 0, 0], [0, 2, 3, 1, 0, 0]),
    ("D", [-1, -1, 0, 2, 3, 2], [0, 0, 0, 1, 3, 2]),
    ("Am", [-1, 0, 2, 2, 1, 0], [0, 0, 2, 3, 1, 0]),
    ("Em", [0, 2, 2, 0, 0, 0], [0, 2, 3, 0, 0, 0]),
    ("Dm", [-1, -1, 0, 2, 3, 1], [0, 0, 0, 2, 3, 1]),
    # Autres triades ouvertes
    ("F", [-1, -1, 3, 2, 1, 1], [0, 0, 3, 2, 1, 1]),
    # 7e ouverts
    ("A7", [-1, 0, 2, 0, 2, 0], [0, 0, 2, 0, 3, 0]),
    ("B7", [-1, 2, 1, 2, 0, 2], [0, 2, 1, 3, 0, 4]),
    ("C7", [-1, 3, 2, 3, 1, 0], [0, 3, 2, 4, 1, 0]),
    ("D7", [-1, -1, 0, 2, 1, 2], [0, 0, 0, 2, 1, 3]),
    ("E7", [0, 2, 0, 1, 0, 0], [0, 2, 0, 1, 0, 0]),
    ("G7", [3, 2, 0, 0, 0, 1], [3, 2, 0, 0, 0, 1]),
    ("Am7", [-1, 0, 2, 0, 1, 0], [0, 0, 2, 0, 1, 0]),
    ("Bm7", [-1, 2, 0, 2, 0, 2], [0, 1, 0, 2, 0, 3]),
    ("Dm7", [-1, -1, 0, 2, 1, 1], [0, 0, 0, 2, 1, 1]),
    ("Em7", [0, 2, 0, 0, 0, 0], [0, 2, 0, 0, 0, 0]),
    ("Cmaj7", [-1, 3, 2, 0, 0, 0], [0, 3, 2, 0, 0, 0]),
    ("Dmaj7", [-1, -1, 0, 2, 2, 2], [0, 0, 0, 1, 1, 1]),
    ("Emaj7", [0, 2, 1, 1, 0, 0], [0, 3, 1, 2, 0, 0]),
    ("Fmaj7", [-1, -1, 3, 2, 1, 0], [0, 0, 3, 2, 1, 0]),
    ("Gmaj7", [3, 2, 0, 0, 0, 2], [3, 2, 0, 0, 0, 1]),
    ("Amaj7", [-1, 0, 2, 1, 2, 0], [0, 0, 2, 1, 3, 0]),
    # sus / add9 ouverts
    ("Asus2", [-1, 0, 2, 2, 0, 0], [0, 0, 1, 2, 0, 0]),
    ("Asus4", [-1, 0, 2, 2, 3, 0], [0, 0, 1, 2, 3, 0]),
    ("Dsus2", [-1, -1, 0, 2, 3, 0], [0, 0, 0, 1, 3, 0]),
    ("Dsus4", [-1, -1, 0, 2, 3, 3], [0, 0, 0, 1, 3, 4]),
    ("Esus4", [0, 2, 2, 2, 0, 0], [0, 2, 3, 4, 0, 0]),
    ("Csus4", [-1, 3, 3, 0, 1, 1], [0, 3, 4, 0, 1, 1]),
    ("Gsus4", [3, 3, 0, 0, 1, 3], [2, 3, 0, 0, 1, 4]),
    ("Gsus2", [3, 0, 0, 0, 3, 3], [2, 0, 0, 0, 3, 4]),
    ("E7sus4", [0, 2, 0, 2, 0, 0], [0, 2, 0, 3, 0, 0]),
    ("A7sus4", [-1, 0, 2, 0, 3, 0], [0, 0, 2, 0, 3, 0]),
    ("Cadd9", [-1, 3, 2, 0, 3, 3], [0, 2, 1, 0, 3, 4]),
    ("Gadd9", [3, 0, 0, 2, 0, 3], [2, 0, 0, 1, 0, 3]),
    ("Eadd9", [0, 2, 2, 1, 0, 2], [0, 2, 3, 1, 0, 4]),
    ("Aadd9", [-1, 0, 2, 4, 2, 0], [0, 0, 1, 4, 2, 0]),
    # Couleurs (niveau Avancé)
    ("G6", [3, 2, 0, 0, 0, 0], [2, 1, 0, 0, 0, 0]),
    ("A6", [-1, 0, 2, 2, 2, 2], [0, 0, 1, 1, 1, 1]),
    ("C6", [-1, 3, 2, 2, 1, 0], [0, 3, 2, 4, 1, 0]),
    ("D6", [-1, -1, 0, 2, 0, 2], [0, 0, 0, 1, 0, 2]),
    ("Em6", [0, 2, 2, 0, 2, 0], [0, 1, 2, 0, 3, 0]),
    ("Dm6", [-1, -1, 0, 2, 0, 1], [0, 0, 0, 2, 0, 1]),
    ("E9", [0, 2, 0, 1, 0, 2], [0, 2, 0, 1, 0, 3]),
    ("E5", [0, 2, 2, -1, -1, -1], [0, 1, 2, 0, 0, 0]),
    ("A5", [-1, 0, 2, 2, -1, -1], [0, 0, 1, 2, 0, 0]),
    ("D5", [-1, -1, 0, 2, 3, -1], [0, 0, 0, 1, 3, 0]),
]

# famille -> (corde de la fondamentale (index), [(qualité, décalages, doigts, barré depuis la corde)]).
# Décalage None = corde non jouée ; sinon case = f + décalage.
MOVABLE_TEMPLATES = {
    "barre-E": (0, [
        ("", [0, 2, 2, 1, 0, 0], [1, 3, 4, 2, 1, 1], 6),
        ("m", [0, 2, 2, 0, 0, 0], [1, 3, 4, 1, 1, 1], 6),
        ("7", [0, 2, 0, 1, 0, 0], [1, 3, 1, 2, 1, 1], 6),
        ("m7", [0, 2, 0, 0, 0, 0], [1, 3, 1, 1, 1, 1], 6),
        ("sus4", [0, 2, 2, 2, 0, 0], [1, 2, 3, 4, 1, 1], 6),
        ("7sus4", [0, 2, 0, 2, 0, 0], [1, 3, 1, 4, 1, 1], 6),
    ]),
    "barre-A": (1, [
        ("", [None, 0, 2, 2, 2, 0], [0, 1, 2, 3, 4, 1], 5),
        ("m", [None, 0, 2, 2, 1, 0], [0, 1, 3, 4, 2, 1], 5),
        ("7", [None, 0, 2, 0, 2, 0], [0, 1, 3, 1, 4, 1], 5),
        ("m7", [None, 0, 2, 0, 1, 0], [0, 1, 3, 1, 2, 1], 5),
        ("maj7", [None, 0, 2, 1, 2, 0], [0, 1, 3, 2, 4, 1], 5),
        ("sus2", [None, 0, 2, 2, 0, 0], [0, 1, 3, 4, 1, 1], 5),
        ("sus4", [None, 0, 2, 2, 3, 0], [0, 1, 2, 3, 4, 1], 5),
        ("7sus4", [None, 0, 2, 0, 3, 0], [0, 1, 3, 1, 4, 1], 5),
        ("add9", [None, 0, 2, 4, 2, 0], [0, 1, 2, 4, 3, 1], 5),
    ]),
    "power": (0, [
        ("5", [0, 2, 2, None, None, None], [1, 3, 4, 0, 0, 0], None),
    ]),
    "power-A": (1, [
        ("5", [None, 0, 2, 2, None, None], [0, 1, 3, 4, 0, 0], None),
    ]),
    "movable-A": (1, [
        ("dim", [None, 0, 1, 2, 1, None], [0, 1, 2, 4, 3, 0], None),
        ("dim7", [None, 0, 1, -1, 1, None], [0, 2, 3, 1, 4, 0], None),
        ("m7b5", [None, 0, 1, 0, 1, None], [0, 1, 3, 2, 4, 0], None),
        ("6", [None, 0, 2, 2, 2, 2], [0, 1, 3, 3, 3, 3], None),
        ("9", [None, 0, -1, 0, 0, 0], [0, 2, 1, 3, 3, 3], None),
        ("m9", [None, 0, -2, 0, 0, None], [0, 2, 1, 3, 4, 0], None),
        ("maj9", [None, 0, -1, 1, 0, 0], [0, 2, 1, 4, 3, 3], None),
    ]),
    "movable-E": (0, [
        ("aug", [0, None, 2, 1, 1, None], [1, 0, 4, 2, 3, 0], None),
        ("m6", [0, 2, 2, 0, 2, 0], [1, 2, 3, 1, 4, 1], 6),
        ("13", [0, None, 0, 1, 2, None], [1, 0, 2, 3, 4, 0], None),
    ]),
}

MAX_FRET = 15


def _entry(symbol: str, frets, fingers, barre, family: str) -> dict:
    chord = parse_chord(symbol)
    errors = check_shape(frets, chord)
    if errors:
        raise SystemExit(f"forme {symbol} {family} {frets} incohérente : {errors}")
    return {
        "id": f"{symbol}@{family}" + (f"{min(f for f in frets if f > 0)}" if barre or family != "open" else ""),
        "name": symbol,
        "root": GUITAR_NAMES[chord.root],
        "quality": chord.quality,
        "family": family,
        "frets": frets,
        "fingers": fingers,
        "barre": barre,
        "difficulty": difficulty(frets, fingers, barre),
    }


def build_shapes() -> list[dict]:
    shapes = [_entry(sym, fr, fg, None, "open") for sym, fr, fg in OPEN_SHAPES]
    for family, (root_string, templates) in MOVABLE_TEMPLATES.items():
        for quality, offsets, fingers, barre_from in templates:
            for pc in range(12):
                f = (pc - OPEN_STRINGS[root_string]) % 12 or 12
                if min(o for o in offsets if o is not None) + f < 1:
                    f += 12
                frets = [-1 if o is None else f + o for o in offsets]
                if max(frets) > MAX_FRET:
                    continue
                barre = {"fret": f, "fromString": barre_from, "toString": 1} if barre_from else None
                symbol = GUITAR_NAMES[pc] + QUALITY_DISPLAY[quality]
                shapes.append(_entry(symbol, frets, list(fingers), barre, family))
    ids = [s["id"] for s in shapes]
    assert len(ids) == len(set(ids)), "identifiants de formes en double"
    return shapes


# --- Motifs rythmiques ---------------------------------------------------------
# (titre, signature, subdivision, motif). Balancier : en croches, D sur les croches paires et U
# sur les impaires ; en doubles croches, D sur les pas pairs, U sur les impairs. x = étouffé.
STRUM_PATTERNS = [
    ("Noires", "4/4", 8, "D-D-D-D-"),
    ("Blanches", "4/4", 8, "D---D---"),
    ("Ronde", "4/4", 8, "D-------"),
    ("Croches", "4/4", 8, "DUDUDUDU"),
    ("Folk de base", "4/4", 8, "D-DU-UDU"),
    ("Folk complet", "4/4", 8, "D-DUDUDU"),
    ("Folk court", "4/4", 8, "D-DUDUD-"),
    ("Ballade pop", "4/4", 8, "D-D-DUDU"),
    ("Ballade syncopée", "4/4", 8, "D-D--UDU"),
    ("Rock binaire", "4/4", 8, "D-DUD-DU"),
    ("Shuffle droit", "4/4", 8, "D-DUD-D-"),
    ("Marche", "4/4", 8, "D-D-D-DU"),
    ("Pop syncopée", "4/4", 8, "D-D-DU-U"),
    ("Pop énergique", "4/4", 8, "DUDU-UDU"),
    ("Chanson", "4/4", 8, "D--UD-D-"),
    ("Bossa simplifiée", "4/4", 8, "D--UDUDU"),
    ("Calypso", "4/4", 8, "D-DU-UD-"),
    ("Tresillo", "4/4", 8, "D--U--D-"),
    ("Reggae contretemps", "4/4", 8, "-U-U-U-U"),
    ("Contretemps folk", "4/4", 8, "-UDU-UDU"),
    ("Galop croches", "4/4", 8, "DUD-DUD-"),
    ("Pop étouffé", "4/4", 8, "D-xUD-xU"),
    ("Doubles croches", "4/4", 16, "DUDUDUDUDUDUDUDU"),
    ("Galop", "4/4", 16, "D-DUD-DUD-DUD-DU"),
    ("Galop inversé", "4/4", 16, "DUD-DUD-DUD-DUD-"),
    ("Pop en doubles", "4/4", 16, "D-D-DUD-D-D-DUD-"),
    ("Funk de base", "4/4", 16, "D--UD-DUD--UD-DU"),
    ("Funk étouffé", "4/4", 16, "D-xUD-xUD-xUD-xU"),
    ("Rock en doubles", "4/4", 16, "D-DUD-DU-UDUD-DU"),
    ("Disco", "4/4", 16, "DU-UDU-UDU-UDU-U"),
    ("Ballade en doubles", "4/4", 16, "D---D--UD---D--U"),
    ("Tresillo en doubles", "4/4", 16, "D--U--D-D--U--D-"),
    ("Contretemps en doubles", "4/4", 16, "--DU--DU--DU--DU"),
    ("Pop-rock en doubles", "4/4", 16, "D-DU-UDU-UDU-UDU"),
    ("Valse en noires", "3/4", 8, "D-D-D-"),
    ("Valse folk", "3/4", 8, "D-DUDU"),
    ("Valse lente", "3/4", 8, "D---D-"),
    ("Croches à trois temps", "3/4", 8, "DUDUDU"),
    ("Six-huit en croches", "6/8", 8, "DUDUDU"),
    ("Six-huit lent", "6/8", 8, "D--U--"),
]


def pattern_sequence(pattern: str) -> str:
    """« D-DU-UDU » -> « B B H H B H » (B = bas, H = haut, X = étouffé)."""
    return " ".join({"D": "B", "U": "H", "x": "X"}[c] for c in pattern if c != "-")


def check_balancier(pattern: str, subdivision: int) -> bool:
    for i, c in enumerate(pattern):
        if c in "DU" and c != ("D" if i % 2 == 0 else "U"):
            return False
    return True


def build_patterns() -> list[dict]:
    out = []
    for title, sig, sub, pattern in STRUM_PATTERNS:
        if sub == 16 and not any(c != "-" for c in pattern[1::2]):
            raise SystemExit(f"motif {title} sans double croche : à écrire en subdivision 8")
        if not check_balancier(pattern, sub):
            raise SystemExit(f"motif {title} contraire au balancier : {pattern}")
        out.append({"name": f"{title} : {pattern_sequence(pattern)}", "timeSignature": sig,
                    "subdivision": sub, "pattern": pattern})
    assert len({p["pattern"] + p["timeSignature"] for p in out}) == len(out)
    return out


def main() -> int:
    DATA_DIR.mkdir(exist_ok=True)
    shapes = build_shapes()
    patterns = build_patterns()
    with (DATA_DIR / "chord_shapes.json").open("w", encoding="utf-8") as fh:
        # Une forme par ligne : diffs lisibles.
        fh.write(f'{{"version": {SHAPES_VERSION}, "generatedBy": "guitarea.levels.tools.generate_data",\n')
        fh.write(' "shapes": [\n')
        fh.write(",\n".join("  " + json.dumps(s, ensure_ascii=False) for s in shapes))
        fh.write("\n ]}\n")
    with (DATA_DIR / "strum_patterns.json").open("w", encoding="utf-8") as fh:
        json.dump({"version": PATTERNS_VERSION, "patterns": patterns}, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print(f"{len(shapes)} formes, {len(patterns)} motifs")
    return 0


if __name__ == "__main__":
    sys.exit(main())
