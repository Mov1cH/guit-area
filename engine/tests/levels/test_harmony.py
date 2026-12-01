import random

import pytest

from guitarea.levels import build_levels
from guitarea.levels.build import build_level
from guitarea.levels.harmony import Segment, choose_capo, merge_segments, resolve, select_shapes, vocabulary
from guitarea.levels.spec import BEGINNER_CHORDS, LEVELS, reduce_quality
from guitarea.levels.theory import Key, parse_chord

C, Db, D, Eb, E, F, Gb, G, Ab, A, Bb, B = range(12)
CAPS = {"beginner": 3, "easy": 5, "intermediate": 7}


# --- Réduction --------------------------------------------------------------------

@pytest.mark.parametrize("quality, beginner, easy, intermediate", [
    ("maj7", "", "maj7", "maj7"),
    ("add9", "", "", "add9"),
    ("m7", "m", "m7", "m7"),
    ("9", "", "7", "7"),
    ("11", "", "7", "7"),
    ("13", "", "7", "7"),
    ("dim", "m", "m", "m"),
    ("aug", "", "", ""),
    ("m7b5", "m", "m7", "m7"),
    ("7sus4", "", "7", "7sus4"),
    ("sus2", "", "", "sus2"),
])
def test_reduce_quality(quality, beginner, easy, intermediate):
    assert reduce_quality(quality, LEVELS["beginner"]) == beginner
    assert reduce_quality(quality, LEVELS["easy"]) == easy
    assert reduce_quality(quality, LEVELS["intermediate"]) == intermediate
    assert reduce_quality(quality, LEVELS["advanced"]) == quality


def test_inversions_lose_bass_below_advanced():
    for level in ("beginner", "easy", "intermediate"):
        assert resolve(level, C, "", G, C).played == parse_chord("C")
    assert resolve("advanced", C, "", G, C).played == parse_chord("C/G")


# --- Substitution -----------------------------------------------------------------

def test_bm_becomes_d_for_beginner_and_bm7_for_easy():
    r = resolve("beginner", B, "m", None, G)
    assert r.substituted and r.played.name() == "D"
    r = resolve("easy", B, "m", None, G)
    assert r.substituted and r.played.name() == "Bm7"
    assert r.shapes[0]["frets"] == [-1, 2, 0, 2, 0, 2]


def test_f_becomes_fmaj7_for_easy():
    assert resolve("easy", F, "", None, C).played.name() == "Fmaj7"


def test_substitute_shares_notes():
    for root in range(12):
        for q in ("", "m"):
            r = resolve("beginner", root, q, None, C)
            target = parse_chord("C").transpose(root).tones() if q == "" else parse_chord("Cm").transpose(root).tones()
            assert len(target & r.played.tones()) >= 1


def test_vocabularies():
    assert {s["name"] for v in vocabulary("beginner").values() for s in v} == BEGINNER_CHORDS
    easy = {s["name"] for v in vocabulary("easy").values() for s in v}
    assert {"A7", "D7", "E7", "G7", "Fmaj7"} <= easy and "F" not in easy
    inter = {s["family"] for v in vocabulary("intermediate").values() for s in v}
    assert inter == {"open", "barre-E", "barre-A"}


# --- Capodastre -----------------------------------------------------------------------

def test_ab_progression_beginner_capo_1_g_shapes():
    sounding = [parse_chord(s) for s in ["Ab", "Db", "Eb", "Fm"]]
    capo, t, _ = choose_capo(LEVELS["beginner"], sounding, Key(Ab))
    assert (capo, t) == (1, 0)
    played = [resolve("beginner", (c.root - capo) % 12, c.quality, None, G).played.name() for c in sounding]
    assert played == ["G", "C", "D", "Em"]


def test_ab_progression_in_build(doc_factory):
    doc = doc_factory(["Ab", "Db", "Eb", "Fm"], key={"tonic": "Ab", "mode": "major", "confidence": 0.9})
    lvl = build_levels(doc)["beginner"]
    assert lvl["capo"] == 1 and lvl["transpose"] == 0
    assert [c["symbol"] for c in lvl["chords"]] == ["G", "C", "D", "Em"]
    assert [c["soundingSymbol"] for c in lvl["chords"]] == ["Ab", "Db", "Eb", "Fm"]
    assert [c["sourceSymbol"] for c in lvl["chords"]] == ["Ab", "Db", "Eb", "Fm"]


def test_open_key_needs_no_capo():
    sounding = [parse_chord(s) for s in ["G", "D", "Em", "C"]]
    assert choose_capo(LEVELS["beginner"], sounding, Key(G))[0] == 0


def test_transposition_is_penalised_but_possible():
    sounding = [parse_chord(s) for s in ["Ab", "Db", "Eb", "Fm"]]
    capo, t, _ = choose_capo(LEVELS["beginner"], sounding, Key(Ab), transposes=tuple(range(-5, 7)))
    assert t == 0 and capo == 1  # garder la tonalité d'origine avec capo reste optimal


def test_advanced_never_uses_capo(doc_factory):
    doc = doc_factory(["Ab", "Db", "Eb", "Fm"])
    assert build_levels(doc)["advanced"]["capo"] == 0


PROGRESSIONS = [
    ["C", "G", "Am", "F"], ["F#m", "D", "A", "E"], ["Bb", "F", "Gm", "Eb"], ["C#m7", "F#9", "Bmaj7", "E6"],
    ["Ebmaj7", "Cm7b5", "F7sus4", "Bbadd9"], ["G", "D/F#", "Em7", "Cadd9"], ["Abm", "Gbaug", "B13", "Dbdim7"],
]


@pytest.mark.parametrize("prog", PROGRESSIONS)
def test_caps_respected_at_every_level(prog, doc_factory):
    levels = build_levels(doc_factory(prog * 2))
    for name, cap in CAPS.items():
        for c in levels[name]["chords"]:
            assert c["shape"]["difficulty"] <= cap, (name, c)
    beginner = {c["symbol"] for c in levels["beginner"]["chords"]}
    assert beginner <= BEGINNER_CHORDS


def test_caps_respected_random_progressions(doc_factory):
    rnd = random.Random(1234)
    roots = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
    quals = ["", "m", "7", "maj7", "m7", "sus4", "add9", "dim", "9", "m7b5", "6", "aug"]
    for _ in range(40):
        prog = [rnd.choice(roots) + rnd.choice(quals) for _ in range(6)]
        levels = build_levels(doc_factory(prog))
        for name, cap in CAPS.items():
            assert all(c["shape"]["difficulty"] <= cap for c in levels[name]["chords"]), (name, prog)


def test_sounding_symbol_equals_shape_plus_capo(doc_factory):
    doc = doc_factory(["Bb", "F", "Gm", "Eb"], key={"tonic": "Bb", "mode": "major", "confidence": 1})
    for lvl in build_levels(doc).values():
        for c in lvl["chords"]:
            played = parse_chord(c["symbol"])
            assert played.transpose(lvl["capo"]) == parse_chord(c["soundingSymbol"])


# --- Fusion -------------------------------------------------------------------------

def test_merge_absorbs_short_chord_into_bar():
    segs = [Segment(0.0, 1.5, "G", 0), Segment(1.5, 2.0, "C", 1), Segment(2.0, 4.0, "D", 2)]
    assert merge_segments(segs, [0.0, 2.0, 4.0]) == [(0.0, 2.0, "G", 0), (2.0, 4.0, "D", 2)]


def test_merge_joins_identical_neighbours_without_grid():
    segs = [Segment(0.0, 1.0, "G", 0), Segment(1.0, 3.0, "G", 1), Segment(3.0, 4.0, "C", 2)]
    assert merge_segments(segs, None) == [(0.0, 3.0, "G", 1), (3.0, 4.0, "C", 2)]


def test_changes_per_bar_by_level(doc_factory):
    # Un accord par temps : 4 changements par mesure dans l'original.
    doc = doc_factory(["G", "C", "D", "Em"] * 4, beats_per_chord=1)
    levels = build_levels(doc)
    bar = 4 * 0.5

    def max_changes_per_bar(lvl):
        counts = {}
        for c in lvl["chords"]:
            counts[int(c["start"] // bar + 1e-9)] = counts.get(int(c["start"] // bar + 1e-9), 0) + 1
        return max(counts.values())

    assert max_changes_per_bar(levels["beginner"]) == 1
    assert max_changes_per_bar(levels["easy"]) <= 2
    assert len(levels["intermediate"]["chords"]) == 16
    assert len(levels["advanced"]["chords"]) == 16


def test_intermediate_snaps_to_beat(doc_factory):
    doc = doc_factory(["G", "C"], beats_per_chord=4)
    doc["chords"] = [
        {"start": 0.0, "end": 1.1, "symbol": "G"},
        {"start": 1.1, "end": 1.2, "symbol": "Bm"},   # trop court : absorbé
        {"start": 1.2, "end": 4.0, "symbol": "C"},
    ]
    inter = build_levels(doc)["intermediate"]["chords"]
    assert [(c["start"], c["symbol"]) for c in inter] == [(0.0, "G"), (1.0, "C")]
    adv = build_levels(doc)["advanced"]["chords"]
    assert [c["symbol"] for c in adv] == ["G", "Bm", "C"]


def test_no_chord_is_kept_without_shape(doc_factory):
    doc = doc_factory(["N", "G", "N", "C"])
    lvl = build_levels(doc)["beginner"]
    assert [c["symbol"] for c in lvl["chords"]] == ["N", "G", "N", "C"]
    assert lvl["chords"][0]["shape"] is None


# --- Formes et écart harmonique ---------------------------------------------------------

def test_select_shapes_prefers_easy_and_smooth():
    easy = {"difficulty": 2, "frets": [0] * 6, "fingers": [0] * 6}
    hard = {"difficulty": 7, "frets": [0] * 6, "fingers": [0] * 6}
    assert select_shapes([(hard, easy), None, (easy,)]) == [easy, None, easy]


def test_very_simplified_warning(doc_factory):
    doc = doc_factory(["Bbdim7", "Ebaug", "C#m7b5", "F#7#9"] * 2)
    beginner = build_level(doc, "beginner")
    advanced = build_level(doc, "advanced")
    assert "very_simplified" in beginner["warnings"]
    assert "very_simplified" not in advanced["warnings"]


def test_simple_song_is_not_very_simplified(sample_doc):
    for lvl in build_levels(sample_doc).values():
        assert "very_simplified" not in lvl["warnings"]
