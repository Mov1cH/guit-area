"""build_levels de bout en bout : forme du résultat (contrat), déterminisme, robustesse, performance."""

import copy
import json
import random
import time

import pytest

from guitarea.levels import build_levels, transpose_level
from guitarea.levels.harmony import _vocab_entries, resolve, vocabulary
from guitarea.levels.theory import parse_chord

LEVEL_KEYS = {"capo", "transpose", "defaultTempoPct", "chords", "rhythm", "arpeggios", "warnings"}
CHORD_KEYS = {"start", "end", "symbol", "soundingSymbol", "sourceSymbol", "shape"}
SHAPE_KEYS = {"name", "frets", "fingers", "barre", "difficulty"}
FINGERS = {"p", "i", "m", "a"}


def validate_level(lvl):
    """Vérifie un Level selon docs/analysis-schema.md."""
    assert set(lvl) == LEVEL_KEYS
    assert isinstance(lvl["capo"], int) and 0 <= lvl["capo"] <= 7
    assert isinstance(lvl["transpose"], int) and -6 <= lvl["transpose"] <= 6
    assert lvl["defaultTempoPct"] in (60, 75, 90, 100)
    assert all(isinstance(w, str) for w in lvl["warnings"])
    prev_end = None
    for c in lvl["chords"]:
        assert set(c) == CHORD_KEYS
        assert isinstance(c["start"], float) and c["end"] > c["start"]
        if prev_end is not None:
            assert c["start"] >= prev_end - 1e-6
        prev_end = c["end"]
        for k in ("symbol", "soundingSymbol", "sourceSymbol"):
            assert isinstance(c[k], str) and c[k]
        if c["shape"] is None:
            assert c["symbol"] == "N"
            continue
        parse_chord(c["symbol"]), parse_chord(c["soundingSymbol"])
        s = c["shape"]
        assert set(s) == SHAPE_KEYS
        assert len(s["frets"]) == 6 and len(s["fingers"]) == 6
        assert all(isinstance(f, int) and -1 <= f <= 15 for f in s["frets"])
        assert 1 <= s["difficulty"] <= 10
        assert s["barre"] is None or set(s["barre"]) == {"fret", "fromString", "toString"}
    for r in lvl["rhythm"]:
        assert set(r) == {"sectionIndex", "subdivision", "pattern", "accents", "name"}
        assert len(r["pattern"]) == r["subdivision"] and set(r["pattern"]) <= set("DUx-")
        assert all(0 <= a < r["subdivision"] for a in r["accents"])
        assert isinstance(r["name"], str) and r["name"]
    for a in lvl["arpeggios"]:
        assert set(a) == {"sectionIndex", "picking", "subdivision", "notes"}
        for n in a["notes"]:
            assert set(n) == {"step", "string", "fret", "finger"}
            assert 1 <= n["string"] <= 6 and n["fret"] >= 0 and n["finger"] in FINGERS and n["step"] >= 0


def test_fixture_result_shape(sample_doc):
    levels = build_levels(sample_doc)
    assert list(levels) == ["beginner", "easy", "intermediate", "advanced"]
    for lvl in levels.values():
        validate_level(lvl)
        json.dumps(lvl)  # sérialisable
    assert [lvl["defaultTempoPct"] for lvl in levels.values()] == [60, 75, 90, 100]


def test_fixture_expected_content(sample_doc):
    levels = build_levels(sample_doc)
    b = levels["beginner"]
    assert b["capo"] == 0
    assert [c["symbol"] for c in b["chords"]] == ["G", "D", "Em", "C", "G", "D", "C", "D"]
    assert [c["sourceSymbol"] for c in b["chords"]] == [c["symbol"] for c in sample_doc["chords"]]
    assert b["rhythm"][0]["name"] == "Noires : B B B B"
    assert levels["intermediate"]["rhythm"][0]["name"] == "Folk de base : B B H H B H"
    assert levels["advanced"]["chords"][1]["symbol"] == "D/F#"


def test_pure_and_deterministic(sample_doc):
    before = copy.deepcopy(sample_doc)
    a = build_levels(sample_doc)
    b = build_levels(copy.deepcopy(sample_doc))
    assert a == b
    assert sample_doc == before


def test_empty_and_minimal_documents():
    for doc in ({}, {"chords": []}, {"chords": [{"start": 0, "end": 2, "symbol": "C"}]}):
        levels = build_levels(doc)
        for lvl in levels.values():
            validate_level(lvl)
    lvl = build_levels({"chords": [{"start": 0, "end": 2, "symbol": "C"}]})["beginner"]
    assert "no_beat_grid" in lvl["warnings"]


def test_unparsable_chord_becomes_n(doc_factory):
    doc = doc_factory(["C", "Xyz", "G"])
    lvl = build_levels(doc)["advanced"]
    assert "unparsed_chords" in lvl["warnings"]
    assert [c["symbol"] for c in lvl["chords"]] == ["C", "N", "G"]


def test_three_four_and_six_eight(doc_factory):
    for sig in ("3/4", "6/8"):
        doc = doc_factory(["G", "C", "D"], beats_per_chord=3, sig=sig,
                          rhythm=[{"sectionIndex": 0, "subdivision": 6, "pattern": "D-DUDU", "accents": [0]}])
        for lvl in build_levels(doc).values():
            validate_level(lvl)


def test_transpose_level_with_doc(sample_doc):
    lvl = build_levels(sample_doc)["beginner"]
    up = transpose_level(lvl, 1, doc=sample_doc)
    validate_level(up)
    assert up["transpose"] == 1
    # G D Em C +1 = Ab Eb Fm Db : capo 1, mêmes formes
    assert up["capo"] == 1
    assert [c["symbol"] for c in up["chords"]][:4] == ["G", "D", "Em", "C"]
    assert [c["soundingSymbol"] for c in up["chords"]][:4] == ["Ab", "Eb", "Fm", "Db"]
    assert up["arpeggios"] and up["rhythm"] == lvl["rhythm"]


def test_transpose_level_without_doc(sample_doc):
    lvl = build_levels(sample_doc)["beginner"]
    down = transpose_level(lvl, -2)
    validate_level(down)
    assert down["transpose"] == -2
    assert [(c["start"], c["end"]) for c in down["chords"]] == [(c["start"], c["end"]) for c in lvl["chords"]]
    assert down["chords"][0]["soundingSymbol"] == "F"
    assert all(c["shape"]["difficulty"] <= 3 for c in down["chords"])
    assert "arpeggios_need_doc" in down["warnings"]
    back = transpose_level(down, 0, level_name="beginner")
    assert [c["symbol"] for c in back["chords"]] == [c["symbol"] for c in lvl["chords"]]


def test_transpose_range():
    with pytest.raises(ValueError):
        transpose_level({"defaultTempoPct": 60, "chords": []}, 7)


def song_4min(seed=7):
    rnd = random.Random(seed)
    bpm, dur = 96.0, 240.0
    beat = 60 / bpm
    beats = [round(i * beat, 4) for i in range(int(dur / beat))]
    pool = ["G", "D/F#", "Em7", "Cadd9", "Am7", "Bm", "C", "D", "F#m7b5", "B7", "Ebmaj7", "Fsus4", "A9", "Gm6"]
    chords, t = [], 0.0
    while t < dur - 1e-6:
        d = beat * rnd.choice([1, 2, 2, 4, 4, 8])
        chords.append({"start": round(t, 4), "end": round(min(dur, t + d), 4), "symbol": rnd.choice(pool),
                       "confidence": 0.8, "userEdited": False})
        t += d
    sections = [{"label": "section", "start": s, "end": min(dur, s + 30.0)} for s in range(0, 240, 30)]
    return {
        "song": {"durationSec": dur}, "tempo": {"bpm": bpm, "timeSignature": "4/4", "beats": beats,
                                                "downbeats": beats[::4]},
        "key": {"tonic": "G", "mode": "major"}, "sections": sections, "chords": chords,
        "rhythm": [{"sectionIndex": i, "subdivision": 16, "pattern": "D---D-U--UD-D-U-", "accents": [0]}
                   for i in range(8)],
        "arpeggios": [{"sectionIndex": 1, "pickingPattern": "p-i-m-a-m-i"}],
    }


def test_performance_4_minutes():
    doc = song_4min()
    build_levels(doc)  # chargement des données (une fois par processus)
    best = float("inf")
    for _ in range(3):
        resolve.cache_clear()
        vocabulary.cache_clear()
        _vocab_entries.cache_clear()
        t0 = time.perf_counter()
        levels = build_levels(doc)
        best = min(best, time.perf_counter() - t0)
    for lvl in levels.values():
        validate_level(lvl)
    assert best < 0.050, f"{best * 1000:.1f} ms"
