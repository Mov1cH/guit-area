"""Conversions de symboles d'accords et de tonalités.

Contrat (docs/analysis-schema.md) : notation anglo-saxonne `C`, `F#m`, `Bb7`, `C/G`, `N`.
mir_eval attend la notation Harte : `C:maj`, `F#:min`, `Bb:7`, `C:maj/5`, `N`.
"""

from __future__ import annotations

import re

PITCH_CLASSES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
# Noms usuels des 12 tonalités (bémols sauf F#), utilisés par le générateur.
KEY_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

# suffixe du contrat -> qualité Harte (les plus longs d'abord pour le préfixe)
SUFFIX_TO_HARTE = {
    "": "maj",
    "maj": "maj",
    "M": "maj",
    "m": "min",
    "min": "min",
    "-": "min",
    "7": "7",
    "dom7": "7",
    "maj7": "maj7",
    "M7": "maj7",
    "Δ7": "maj7",
    "m7": "min7",
    "min7": "min7",
    "-7": "min7",
    "mmaj7": "minmaj7",
    "mM7": "minmaj7",
    "dim": "dim",
    "°": "dim",
    "dim7": "dim7",
    "°7": "dim7",
    "m7b5": "hdim7",
    "ø": "hdim7",
    "ø7": "hdim7",
    "aug": "aug",
    "+": "aug",
    "sus2": "sus2",
    "sus4": "sus4",
    "sus": "sus4",
    "6": "maj6",
    "m6": "min6",
    "9": "9",
    "maj9": "maj9",
    "m9": "min9",
    "11": "11",
    "m11": "min11",
    "13": "13",
    "maj13": "maj13",
    "m13": "min13",
    "5": "5",
    "add9": "maj(9)",
    "madd9": "min(9)",
    "7sus4": "sus4(b7)",
}

HARTE_TO_SUFFIX = {"maj": "", "min": "m", "7": "7", "maj7": "maj7", "min7": "m7"}

DEGREES = {0: "1", 1: "b2", 2: "2", 3: "b3", 4: "3", 5: "4", 6: "b5", 7: "5", 8: "b6", 9: "6", 10: "b7", 11: "7"}

_ROOT_RE = re.compile(r"^([A-G])([#b♯♭]*)(.*)$")


def pitch_class(name: str) -> int:
    m = _ROOT_RE.match(name.strip())
    if not m:
        raise ValueError(f"note inconnue : {name!r}")
    pc = PITCH_CLASSES[m.group(1)]
    for acc in m.group(2):
        pc += 1 if acc in "#♯" else -1
    return pc % 12


def contract_to_harte(symbol: str | None) -> str:
    """`F#m7` -> `F#:min7`, `D/F#` -> `D:maj/3`, `N`/vide -> `N`, inconnu -> `X`."""
    if symbol is None:
        return "N"
    s = symbol.strip()
    if s in ("", "N", "NC", "N.C."):
        return "N"
    if s == "X":
        return "X"
    bass = None
    if "/" in s:
        s, bass = s.split("/", 1)
    m = _ROOT_RE.match(s)
    if not m:
        return "X"
    root = m.group(1) + m.group(2).replace("♯", "#").replace("♭", "b")
    suffix = m.group(3)
    quality = SUFFIX_TO_HARTE.get(suffix)
    if quality is None:
        return "X"
    label = f"{root}:{quality}"
    if bass:
        try:
            interval = (pitch_class(bass) - pitch_class(root)) % 12
        except ValueError:
            return "X"
        if interval:
            label += "/" + DEGREES[interval]
    return label


def harte_to_contract(label: str) -> str:
    """Inverse limité au vocabulaire du générateur (maj, min, 7, maj7, min7)."""
    if label in ("N", "X"):
        return label
    root, _, quality = label.partition(":")
    return root + HARTE_TO_SUFFIX[quality or "maj"]


def key_to_mir_eval(tonic: str | None, mode: str | None) -> str:
    """('G', 'major') -> 'G major' ; tonalité absente -> 'X' (inconnue)."""
    if not tonic or mode not in ("major", "minor"):
        return "X"
    try:
        pitch_class(tonic)
    except ValueError:
        return "X"
    return f"{tonic} {mode}"
