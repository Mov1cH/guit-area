import itertools

import numpy as np
import pytest

from guitarea import cache, config
from guitarea.analysis.key import estimate_key
from guitarea.schema import AnalysisDocument


def _majmin(symbol: str) -> str:
    if symbol == "N":
        return "N"
    root = symbol.split("/")[0]
    minor = root.endswith(("m", "m7")) and not root.endswith("maj7")
    return root.rstrip("7").rstrip("m") + (":min" if minor else ":maj")


def test_document_valid(analyzed):
    AnalysisDocument.model_validate(analyzed)
    assert analyzed["meta"]["backends"]["separation"] == "none"
    assert [s["name"] for s in analyzed["stems"]] == ["other"]


def test_tempo_within_2_percent(analyzed, song):
    assert analyzed["tempo"]["bpm"] == pytest.approx(song[1]["bpm"], rel=0.02)
    assert analyzed["tempo"]["timeSignature"] == "4/4"
    downbeats = np.array(analyzed["tempo"]["downbeats"])
    # Les premiers temps tombent sur les changements d'accord (toutes les 2 s).
    assert np.all(np.abs(((downbeats + 1.0) % 2.0) - 1.0) < 0.1)


def test_key_g_major(analyzed):
    assert (analyzed["key"]["tonic"], analyzed["key"]["mode"]) == ("G", "major")
    assert 0 < analyzed["key"]["confidence"] <= 1


def test_chords_majmin_accuracy(analyzed, song):
    truth = song[1]
    grid = np.arange(0, truth["bar"] * len(truth["chords"]), 0.05)
    ok = 0
    for t in grid:
        expected = truth["chords"][int(t // truth["bar"])]
        got = next(c["symbol"] for c in analyzed["chords"] if c["start"] <= t < c["end"])
        ok += _majmin(got) == _majmin(expected)
    accuracy = ok / len(grid)
    print(f"précision majmin : {accuracy:.1%}")
    assert accuracy >= 0.70
    assert all(0 <= c["confidence"] <= 1 for c in analyzed["chords"])


def test_sections_cover_song(analyzed):
    secs = analyzed["sections"]
    assert secs[0]["start"] == 0
    assert secs[-1]["end"] == pytest.approx(analyzed["song"]["durationSec"], abs=0.01)
    assert all(a["end"] == b["start"] for a, b in itertools.pairwise(secs))


def test_key_minor_from_chroma():
    # A mineur harmonique : Am Dm E Am (pondération par durée)
    chroma = np.zeros(12)
    for notes in ([9, 0, 4], [2, 5, 9], [4, 8, 11], [9, 0, 4]):
        chroma[notes] += 1
    chroma[9] += 0.5
    key = estimate_key(chroma)
    assert (key.tonic, key.mode) == ("A", "minor")


def test_cache_never_reanalyzes(analyzed, song, monkeypatch):
    from guitarea import pipeline

    def boom(*a, **k):
        raise AssertionError("réanalyse interdite")

    monkeypatch.setattr(pipeline, "_analyze", boom)
    steps = []
    again = pipeline.analyze_file(song[0], progress=lambda s, f: steps.append((s, f)))
    assert again == analyzed
    assert {s for s, f in steps if f == 1.0} == set(config.STEP_NAMES)
    h = analyzed["song"]["id"].removeprefix("sha256:")
    assert h == cache.file_sha256(song[0])
    assert cache.find_stem(h, "other").suffix == ".ogg"


def test_build_levels_from_lot2(analyzed, monkeypatch):
    import sys
    import types

    from guitarea.pipeline import build_levels_safe

    level = {"capo": 0, "transpose": 0, "defaultTempoPct": 60, "chords": [], "rhythm": [], "arpeggios": [],
             "warnings": []}
    fake = types.ModuleType("guitarea.levels")
    fake.build_levels = lambda doc: {"beginner": level}
    monkeypatch.setitem(sys.modules, "guitarea.levels", fake)
    assert build_levels_safe(analyzed) == ({"beginner": level}, "guitarea.levels")
    fake.build_levels = lambda doc: {"beginner": {"capo": -1}}
    assert build_levels_safe(analyzed) == ({}, "error")


def test_analyze_file_builds_four_levels(analyzed):
    """Intégration lots 1 + 2 : analyze_file renvoie 4 niveaux non vides et conformes au contrat."""
    from guitarea.schema import Level

    assert analyzed["meta"]["backends"]["levels"] == "guitarea.levels"
    assert set(analyzed["levels"]) == {"beginner", "easy", "intermediate", "advanced"}
    for level in analyzed["levels"].values():
        Level.model_validate(level)
        assert level["chords"], "niveau sans accords"
        assert any(c["shape"] for c in level["chords"])


@pytest.mark.parametrize("progression,expected", [
    ([(9, "m"), (5, ""), (0, ""), (7, "")], ("A", "minor")),  # i VI III VII : relatif mineur
    ([(0, ""), (7, ""), (9, "m"), (5, "")], ("C", "major")),  # I V vi IV
    ([(2, "m7"), (7, "7"), (0, "maj7"), (9, "m7")], ("C", "major")),  # ii7 V7 Imaj7 vi7 (cadence)
    ([(7, "m"), (5, ""), (3, ""), (2, "7")], ("G", "minor")),  # i VII VI V7
])
def test_key_from_chord_grid(progression, expected):
    from guitarea.analysis.chords import ChordSegment

    segs = [ChordSegment(i * 2.0, i * 2.0 + 2.0, r, q, 1.0) for i, (r, q) in enumerate(progression * 4)]
    flat = np.ones((12, 10))  # chroma neutre : seule la grille décide
    key = estimate_key(flat, segs)
    assert (key.tonic, key.mode) == expected
