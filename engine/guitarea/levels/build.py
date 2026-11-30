"""Construction des 4 niveaux à partir d'un document d'analyse (contrat schemaVersion 1)."""

from __future__ import annotations

import bisect
from dataclasses import dataclass

from . import harmony
from .arpeggio import level_arpeggios
from .harmony import Segment, choose_capo, merge_segments, resolve, select_shapes, wrong_ratio
from .rhythm import level_rhythm
from .shapes import public_shape
from .spec import LEVEL_NAMES, LEVELS
from .theory import GUITAR_NAMES, Chord, ChordParseError, Key, chord_tones, key_from_doc, parse_chord
from .timing import Grid, build_grid

TRANSPOSE_RANGE = range(-6, 7)


@dataclass
class Source:
    start: float
    end: float
    symbol: str
    chord: Chord | None


@dataclass
class Prepared:
    doc: dict
    sources: list[Source]
    key: Key
    grid: Grid
    warnings: list[str]


def prepare(doc: dict) -> Prepared:
    """Analyse commune aux 4 niveaux : accords normalisés, tonalité, grille temporelle."""
    warnings: list[str] = []
    sources: list[Source] = []
    for item in sorted(doc.get("chords") or [], key=lambda c: float(c.get("start", 0))):
        try:
            start, end = float(item["start"]), float(item["end"])
        except (KeyError, TypeError, ValueError):
            continue
        if end <= start:
            continue
        symbol = str(item.get("symbol") or "N")
        try:
            chord = parse_chord(symbol)
        except ChordParseError:
            chord = None
            if "unparsed_chords" not in warnings:
                warnings.append("unparsed_chords")
        if sources and start < sources[-1].end:  # chevauchement : on coupe le précédent
            sources[-1].end = max(sources[-1].start, start)
            if sources[-1].end <= sources[-1].start:
                sources.pop()
        sources.append(Source(start, end, symbol, chord))
    t_end = max([s.end for s in sources] + [float((doc.get("song") or {}).get("durationSec") or 0)])
    grid = build_grid(doc, t_end)
    if not grid.has_beats:
        warnings.append("no_beat_grid")
    key = key_from_doc(doc, [s.chord for s in sources])
    return Prepared(doc, sources, key, grid, warnings)


def _level_chords(p: Prepared, level: str, transpose: int) -> tuple[list[dict], int, list[str]]:
    spec = LEVELS[level]
    key_t = p.key.transpose(transpose)
    sounding_src = [None if s.chord is None else s.chord.transpose(transpose) for s in p.sources]
    capo, _, _ = choose_capo(spec, [c for c in sounding_src if c is not None], key_t)
    shift = -capo
    played_key = key_t.transpose(shift).major_tonic

    resolutions: list[harmony.Resolution | None] = []
    segments: list[Segment] = []
    for i, (s, c) in enumerate(zip(p.sources, sounding_src)):
        if c is None:
            res = None
        else:
            bass = None if c.bass is None else (c.bass + shift) % 12
            res = resolve(level, (c.root + shift) % 12, c.quality, bass, played_key)
        resolutions.append(res)
        segments.append(Segment(s.start, s.end, "N" if res is None else res.played.name(), i))

    grid_points = None
    if spec.grid != "none" and p.grid.has_beats:
        grid_points = p.grid.points(spec.grid)
    merged = merge_segments(segments, grid_points)
    options = [None if resolutions[src] is None else resolutions[src].shapes for _, _, _, src in merged]
    chosen = select_shapes(options)

    chords = []
    for (start, end, _, src), shape in zip(merged, chosen):
        res = resolutions[src]
        if res is None:
            chords.append({"start": round(start, 4), "end": round(end, 4), "symbol": "N",
                           "soundingSymbol": "N", "sourceSymbol": p.sources[src].symbol, "shape": None})
            continue
        sounding = res.played.transpose(capo)
        chords.append({
            "start": round(start, 4), "end": round(end, 4),
            "symbol": shape["name"],
            "soundingSymbol": sounding.name(key_t.names, with_ext=False),
            "sourceSymbol": p.sources[src].symbol,
            "shape": public_shape(shape),
            "_played": res.played, "_shape": shape,
        })

    warnings: list[str] = []
    if p.grid.beats:
        samples = p.grid.beats
    else:
        t0 = p.sources[0].start if p.sources else 0.0
        t1 = p.sources[-1].end if p.sources else 0.0
        samples = [t0 + 0.5 * k for k in range(int((t1 - t0) / 0.5) + 1)]
    original = [(s.start, s.end, None if c is None else chord_tones(c)) for s, c in zip(p.sources, sounding_src)]
    level_spans = [(c["start"], c["end"], None if c["shape"] is None else chord_tones(c["_played"].transpose(capo)))
                   for c in chords]
    if wrong_ratio(samples, original, level_spans) > harmony.VERY_SIMPLIFIED_RATIO:
        warnings.append("very_simplified")
    return chords, capo, warnings


def build_level(doc: dict, level: str, transpose: int = 0, prepared: Prepared | None = None) -> dict:
    """Construit un niveau (``beginner``, ``easy``, ``intermediate``, ``advanced``)."""
    if level not in LEVELS:
        raise ValueError(f"niveau inconnu : {level!r}")
    if transpose not in TRANSPOSE_RANGE:
        raise ValueError("transposition hors de -6..+6")
    p = prepared or prepare(doc)
    spec = LEVELS[level]
    chords, capo, warnings = _level_chords(p, level, transpose)

    starts = [c["start"] for c in chords]

    def chord_at(t: float):
        i = bisect.bisect_right(starts, t) - 1
        if i >= 0 and chords[i]["start"] <= t < chords[i]["end"] and chords[i]["shape"] is not None:
            return chords[i]["_played"], chords[i]["_shape"]
        return None

    sections = list(doc.get("sections") or [])
    arpeggios = level_arpeggios(sections, doc.get("arpeggios") or [], level, p.grid, chord_at)
    rhythm = level_rhythm(doc.get("rhythm") or [], len(sections), p.grid.meter, level)
    for c in chords:
        c.pop("_played", None)
        c.pop("_shape", None)
    return {
        "capo": capo,
        "transpose": transpose,
        "defaultTempoPct": spec.tempo_pct,
        "chords": chords,
        "rhythm": rhythm,
        "arpeggios": arpeggios,
        "warnings": p.warnings + warnings,
    }


def build_levels(doc: dict) -> dict:
    """Document d'analyse -> {"beginner", "easy", "intermediate", "advanced"} -> Level.

    Pur et déterministe : ne modifie pas ``doc``."""
    p = prepare(doc)
    return {name: build_level(doc, name, 0, p) for name in LEVEL_NAMES}


_TEMPO_TO_LEVEL = {LEVELS[n].tempo_pct: n for n in LEVEL_NAMES}


def transpose_level(level: dict, semitones: int, doc: dict | None = None,
                    level_name: str | None = None) -> dict:
    """F-NIV-05 : niveau transposé de ``semitones`` demi-tons (-6..+6) par rapport à l'original.

    La transposition est absolue (0 = tonalité d'origine) ; le capodastre proposé est recalculé.
    - avec ``doc`` : reconstruction complète du niveau (accords, rythmique, arpèges) ;
    - sans ``doc`` : les accords sont recalculés depuis ``sourceSymbol`` sur les mêmes plages,
      la rythmique est conservée (indépendante de la tonalité) et les arpèges, qui demandent
      la grille temporelle, sont vidés (avertissement ``arpeggios_need_doc``).
    Le niveau est déduit de ``defaultTempoPct`` si ``level_name`` est omis.
    """
    if semitones not in TRANSPOSE_RANGE:
        raise ValueError("transposition hors de -6..+6")
    name = level_name or _TEMPO_TO_LEVEL.get(level.get("defaultTempoPct"))
    if name not in LEVELS:
        raise ValueError("niveau indéterminé : préciser level_name")
    if doc is not None:
        return build_level(doc, name, semitones)
    mini = {
        "chords": [{"start": c["start"], "end": c["end"], "symbol": c.get("sourceSymbol") or c["symbol"]}
                   for c in level.get("chords") or []],
        "tempo": {}, "key": None,
    }
    p = prepare(mini)
    p.warnings = [w for w in p.warnings if w != "no_beat_grid"]
    chords, capo, warnings = _level_chords(p, name, semitones)
    for c in chords:
        c.pop("_played", None)
        c.pop("_shape", None)
    return {
        "capo": capo,
        "transpose": semitones,
        "defaultTempoPct": level.get("defaultTempoPct", LEVELS[name].tempo_pct),
        "chords": chords,
        "rhythm": level.get("rhythm") or [],
        "arpeggios": [],
        "warnings": p.warnings + warnings + ["arpeggios_need_doc"],
    }


__all__ = ["build_levels", "build_level", "transpose_level", "prepare", "GUITAR_NAMES"]
