"""Théorie musicale minimale : notes, parseur d'accords, tonalité, fonctions harmoniques.

Un accord est normalisé en (fondamentale, qualité, extensions, basse) :
- fondamentale et basse : classes de hauteur 0..11 (0 = Do) ;
- qualité : suffixe canonique (clé de ``QUALITY_INTERVALS``) ;
- extensions : altérations restantes (``b9``, ``#11``, ``add11``...), triées.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

LETTER_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
SHARP_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
FLAT_NAMES = ("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")
# Orthographe usuelle des formes de guitare (noms des formes jouées).
GUITAR_NAMES = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")

# Qualités canoniques -> intervalles (demi-tons depuis la fondamentale).
QUALITY_INTERVALS: dict[str, tuple[int, ...]] = {
    "": (0, 4, 7),
    "m": (0, 3, 7),
    "5": (0, 7),
    "6": (0, 4, 7, 9),
    "m6": (0, 3, 7, 9),
    "7": (0, 4, 7, 10),
    "maj7": (0, 4, 7, 11),
    "m7": (0, 3, 7, 10),
    "mmaj7": (0, 3, 7, 11),
    "9": (0, 4, 7, 10, 2),
    "maj9": (0, 4, 7, 11, 2),
    "m9": (0, 3, 7, 10, 2),
    "11": (0, 4, 7, 10, 2, 5),
    "m11": (0, 3, 7, 10, 2, 5),
    "13": (0, 4, 7, 10, 2, 9),
    "maj13": (0, 4, 7, 11, 2, 9),
    "m13": (0, 3, 7, 10, 2, 9),
    "add9": (0, 4, 7, 2),
    "madd9": (0, 3, 7, 2),
    "sus2": (0, 2, 7),
    "sus4": (0, 5, 7),
    "7sus4": (0, 5, 7, 10),
    "dim": (0, 3, 6),
    "dim7": (0, 3, 6, 9),
    "m7b5": (0, 3, 6, 10),
    "aug": (0, 4, 8),
}

# Suffixe affiché pour chaque qualité canonique.
QUALITY_DISPLAY = {q: q for q in QUALITY_INTERVALS}
QUALITY_DISPLAY["mmaj7"] = "m(maj7)"

# Alias -> (qualité canonique, extensions implicites). Correspondance la plus longue d'abord,
# sensible à la casse (« M7 » = maj7, « m7 » = mineur 7).
_ALIASES: dict[str, tuple[str, tuple[str, ...]]] = {
    "": ("", ()), "M": ("", ()), "maj": ("", ()), "Maj": ("", ()), "major": ("", ()),
    "m": ("m", ()), "mi": ("m", ()), "min": ("m", ()), "minor": ("m", ()), "-": ("m", ()),
    "5": ("5", ()), "no3": ("5", ()),
    "6": ("6", ()), "M6": ("6", ()), "maj6": ("6", ()), "add6": ("6", ()), "add13": ("6", ()),
    "69": ("6", ("9",)), "6/9": ("6", ("9",)), "6add9": ("6", ("9",)),
    "m6": ("m6", ()), "min6": ("m6", ()), "-6": ("m6", ()), "m69": ("m6", ("9",)),
    "7": ("7", ()), "dom7": ("7", ()),
    "maj7": ("maj7", ()), "Maj7": ("maj7", ()), "MAJ7": ("maj7", ()), "M7": ("maj7", ()),
    "ma7": ("maj7", ()), "j7": ("maj7", ()), "Δ": ("maj7", ()), "Δ7": ("maj7", ()), "^7": ("maj7", ()),
    "m7": ("m7", ()), "mi7": ("m7", ()), "min7": ("m7", ()), "-7": ("m7", ()),
    "mmaj7": ("mmaj7", ()), "mMaj7": ("mmaj7", ()), "mM7": ("mmaj7", ()), "minmaj7": ("mmaj7", ()),
    "m(maj7)": ("mmaj7", ()), "-maj7": ("mmaj7", ()), "mΔ7": ("mmaj7", ()),
    "9": ("9", ()), "maj9": ("maj9", ()), "M9": ("maj9", ()), "Maj9": ("maj9", ()), "Δ9": ("maj9", ()),
    "m9": ("m9", ()), "min9": ("m9", ()), "-9": ("m9", ()),
    "11": ("11", ()), "m11": ("m11", ()), "min11": ("m11", ()), "-11": ("m11", ()),
    "13": ("13", ()), "maj13": ("maj13", ()), "M13": ("maj13", ()), "m13": ("m13", ()), "min13": ("m13", ()),
    "add9": ("add9", ()), "add2": ("add9", ()), "2": ("sus2", ()),
    "madd9": ("madd9", ()), "m(add9)": ("madd9", ()), "madd2": ("madd9", ()), "-add9": ("madd9", ()),
    "sus2": ("sus2", ()), "sus4": ("sus4", ()), "sus": ("sus4", ()), "4": ("sus4", ()),
    "7sus4": ("7sus4", ()), "7sus": ("7sus4", ()), "sus7": ("7sus4", ()), "7sus2": ("sus2", ("7",)),
    "9sus4": ("7sus4", ("9",)), "9sus": ("7sus4", ("9",)), "13sus4": ("7sus4", ("13",)),
    "11sus4": ("7sus4", ("9",)),
    "dim": ("dim", ()), "o": ("dim", ()), "°": ("dim", ()), "mb5": ("dim", ()), "m(b5)": ("dim", ()),
    "dim7": ("dim7", ()), "o7": ("dim7", ()), "°7": ("dim7", ()),
    "m7b5": ("m7b5", ()), "m7-5": ("m7b5", ()), "min7b5": ("m7b5", ()), "-7b5": ("m7b5", ()),
    "ø": ("m7b5", ()), "ø7": ("m7b5", ()), "m7(b5)": ("m7b5", ()),
    "aug": ("aug", ()), "+": ("aug", ()), "#5": ("aug", ()), "+5": ("aug", ()), "(#5)": ("aug", ()),
    "aug7": ("7", ("#5",)), "+7": ("7", ("#5",)), "7#5": ("7", ("#5",)), "7+5": ("7", ("#5",)),
    "7aug": ("7", ("#5",)),
}
_ALIAS_KEYS = sorted(_ALIASES, key=len, reverse=True)

# Extensions -> (intervalles ajoutés, intervalles retirés).
_EXT_TONES: dict[str, tuple[tuple[int, ...], tuple[int, ...]]] = {
    "b9": ((1,), ()), "9": ((2,), ()), "#9": ((3,), ()), "11": ((5,), ()), "#11": ((6,), ()),
    "b13": ((8,), ()), "13": ((9,), ()), "7": ((10,), ()), "6": ((9,), ()),
    "b5": ((6,), (7,)), "#5": ((8,), (7,)),
    "add9": ((2,), ()), "add11": ((5,), ()), "add13": ((9,), ()), "add4": ((5,), ()), "add2": ((2,), ()),
    "alt": ((1, 3, 6, 8), (7,)), "no3": ((), (3, 4)), "no5": ((), (7,)),
}
_EXT_RE = re.compile(r"add\d+|[b#]\d+|\d+|alt|no\d|omit\d")
_ROOT_RE = re.compile(r"^\s*([A-Ga-g])([#b♯♭]*)(.*?)\s*$")
NO_CHORD_SYMBOLS = {"", "N", "NC", "N.C.", "N.C", "X", "-", "none"}


class ChordParseError(ValueError):
    """Symbole d'accord illisible."""


@dataclass(frozen=True)
class Chord:
    root: int
    quality: str = ""
    extensions: tuple[str, ...] = ()
    bass: int | None = None

    def tones(self) -> frozenset[int]:
        return chord_tones(self)

    def transpose(self, semitones: int) -> "Chord":
        bass = None if self.bass is None else (self.bass + semitones) % 12
        return Chord((self.root + semitones) % 12, self.quality, self.extensions, bass)

    def name(self, names: tuple[str, ...] = GUITAR_NAMES, with_ext: bool = True) -> str:
        return format_chord(self, names, with_ext)

    @property
    def is_minor(self) -> bool:
        return 3 in QUALITY_INTERVALS[self.quality] and 4 not in QUALITY_INTERVALS[self.quality]


def note_pc(name: str) -> int:
    """« C# » -> 1, « Db » -> 1, « B# » -> 0."""
    m = re.fullmatch(r"\s*([A-Ga-g])([#b♯♭]*)\s*", name or "")
    if not m:
        raise ChordParseError(f"note illisible : {name!r}")
    pc = LETTER_PC[m.group(1).upper()]
    for acc in m.group(2):
        pc += 1 if acc in "#♯" else -1
    return pc % 12


def parse_chord(symbol: str) -> Chord | None:
    """Normalise un symbole ; renvoie ``None`` pour « pas d'accord » (``N``).

    Lève ``ChordParseError`` si le symbole est illisible.
    """
    if symbol is None or symbol.strip() in NO_CHORD_SYMBOLS:
        return None
    m = _ROOT_RE.match(symbol)
    if not m:
        raise ChordParseError(f"accord illisible : {symbol!r}")
    root = note_pc(m.group(1) + m.group(2))
    rest = m.group(3).replace(" ", "")
    bass = None
    if "/" in rest:
        head, _, tail = rest.rpartition("/")
        if re.fullmatch(r"[A-Ga-g][#b♯♭]*", tail):
            bass, rest = note_pc(tail), head
    if rest in _ALIASES:  # chemin rapide (dont « m(maj7) », « 6/9 »)
        quality, exts = _ALIASES[rest]
        tail = ""
    else:
        quality, exts, tail = "", (), rest
        for key in _ALIAS_KEYS:
            if key and rest.startswith(key):
                quality, exts = _ALIASES[key]
                tail = rest[len(key):]
                break
    tail = tail.replace("(", "").replace(")", "").replace(",", "")
    ext_list = list(exts)
    if tail.startswith("sus"):
        sus = tail[:4] if tail[3:4] in ("2", "4") else "sus"
        tail = tail[len(sus):]
        if quality in ("7", "9", "11", "13"):
            if quality in ("9", "13"):
                ext_list.append(quality)
            quality = "7sus4" if sus != "sus2" else "sus2"
            if sus == "sus2":
                ext_list.append("7")
        elif quality in ("", "5"):
            quality = "sus2" if sus == "sus2" else "sus4"
    pos = 0
    while pos < len(tail):
        mm = _EXT_RE.match(tail, pos)
        if not mm:
            raise ChordParseError(f"suffixe d'accord illisible : {symbol!r}")
        tok = mm.group(0).replace("omit", "no")
        if tok not in _EXT_TONES:
            raise ChordParseError(f"extension inconnue {tok!r} dans {symbol!r}")
        ext_list.append(tok)
        pos = mm.end()
    if bass == root:
        bass = None
    return Chord(root, quality, tuple(sorted(set(ext_list))), bass)


def chord_tones(chord: Chord, with_bass: bool = True) -> frozenset[int]:
    iv = set(QUALITY_INTERVALS[chord.quality])
    for ext in chord.extensions:
        add, remove = _EXT_TONES[ext]
        iv.difference_update(remove)
        iv.update(add)
    tones = {(chord.root + i) % 12 for i in iv}
    if with_bass and chord.bass is not None:
        tones.add(chord.bass)
    return frozenset(tones)


def format_chord(chord: Chord, names: tuple[str, ...] = GUITAR_NAMES, with_ext: bool = True) -> str:
    s = names[chord.root] + QUALITY_DISPLAY[chord.quality]
    if with_ext:
        for ext in chord.extensions:
            if ext.startswith(("b", "#", "add", "no")) or ext == "alt":
                s += f"({ext})"
            else:
                s += f"({ext})" if ext in ("7", "6") else ext
    if chord.bass is not None:
        s += "/" + names[chord.bass]
    return s


def transpose_symbol(symbol: str, semitones: int, names: tuple[str, ...] = SHARP_NAMES) -> str:
    chord = parse_chord(symbol)
    if chord is None:
        return "N"
    return format_chord(chord.transpose(semitones), names)


# --- Tonalité ---------------------------------------------------------------

MAJOR_SCALE = (0, 2, 4, 5, 7, 9, 11)
# Degré (intervalle depuis la tonique majeure) -> (qualité diatonique, fonction).
DIATONIC = {
    0: ("", "T"), 2: ("m", "S"), 4: ("m", "T"), 5: ("", "S"),
    7: ("", "D"), 9: ("m", "T"), 11: ("dim", "D"),
}
_FLAT_MAJOR = {5, 10, 3, 8, 1, 6}  # F Bb Eb Ab Db Gb


@dataclass(frozen=True)
class Key:
    tonic: int
    mode: str = "major"

    @property
    def major_tonic(self) -> int:
        """Tonique de la gamme majeure relative (La mineur -> Do)."""
        return self.tonic if self.mode != "minor" else (self.tonic + 3) % 12

    def transpose(self, semitones: int) -> "Key":
        return Key((self.tonic + semitones) % 12, self.mode)

    @property
    def names(self) -> tuple[str, ...]:
        return FLAT_NAMES if self.major_tonic in _FLAT_MAJOR else SHARP_NAMES

    def scale(self) -> frozenset[int]:
        return frozenset((self.major_tonic + i) % 12 for i in MAJOR_SCALE)

    def function(self, chord: Chord) -> str | None:
        """Fonction tonale (T, S, D) si l'accord est diatonique, sinon None."""
        degree = (chord.root - self.major_tonic) % 12
        if degree not in DIATONIC:
            return None
        quality, func = DIATONIC[degree]
        base = "m" if chord.is_minor else ""
        if chord.quality in ("dim", "m7b5", "dim7"):
            base = "dim"
        if base != quality:
            return None
        return func

    def is_diatonic(self, chord: Chord) -> bool:
        return chord_tones(chord, with_bass=False) <= self.scale()


def key_from_doc(doc: dict, chords: list[Chord | None]) -> Key:
    k = doc.get("key") or {}
    try:
        return Key(note_pc(k["tonic"]), "minor" if k.get("mode") == "minor" else "major")
    except (KeyError, TypeError, ChordParseError):
        pass
    first = next((c for c in chords if c is not None), None)
    if first is None:
        return Key(0)
    return Key(first.root, "minor" if first.is_minor else "major")
