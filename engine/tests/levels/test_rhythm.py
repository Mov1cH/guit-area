import pytest

from guitarea.levels.rhythm import (
    hamming,
    level_pattern,
    level_rhythm,
    load_patterns,
    pattern_name,
    quantize16,
)
from guitarea.levels.timing import Meter
from guitarea.levels.tools.generate_data import pattern_sequence

M44 = Meter(4, 4)
FIXTURE_PATTERN = "D---D-U--UD-D-U-"


def test_quantize_eighths_to_sixteenths():
    assert "".join(quantize16("D-DU-UDU", M44)) == "D---D-U---U-D-U-"
    assert "".join(quantize16(FIXTURE_PATTERN, M44)) == FIXTURE_PATTERN


@pytest.mark.parametrize("src", [FIXTURE_PATTERN, "DUDUDUDUDUDUDUDU", "-U-U-U-U", "D-xUD-xU", "D-------"])
def test_beginner_is_only_beats_all_down(src):
    pattern, sub, accents = level_pattern(src, 16, [0], M44, "beginner")
    assert (pattern, sub, accents) == ("D-D-D-D-", 8, [0])


def test_intermediate_removes_sixteenths_and_keeps_syncopation():
    pattern, sub, _ = level_pattern(FIXTURE_PATTERN, 16, [0, 8], M44, "intermediate")
    assert (pattern, sub) == ("D-DU-UDU", 8)


def test_easy_fills_beats_and_drops_mutes():
    assert level_pattern(FIXTURE_PATTERN, 16, [0], M44, "easy")[0] == "D-DUDUDU"
    assert level_pattern("D-xUD-xU", 8, [0], M44, "easy")[0] == "D-DUD-DU"
    assert level_pattern("D-xUD-xU", 8, [0], M44, "intermediate")[0] == "D-xUD-xU"


def test_advanced_keeps_everything_with_sixteenth_balancier():
    pattern, sub, accents = level_pattern(FIXTURE_PATTERN, 16, [0, 4], M44, "advanced")
    assert sub == 16
    assert [i for i, c in enumerate(pattern) if c != "-"] == [i for i, c in enumerate(FIXTURE_PATTERN) if c != "-"]
    assert all(c == ("D" if i % 2 == 0 else "U") for i, c in enumerate(pattern) if c in "DU")
    assert accents == [0, 4]


def test_advanced_eighth_pattern_stays_in_eighths():
    # Sans double croche, la subdivision minimale est 8 (temps = D, « et » = U).
    assert level_pattern("D-DU-UDU", 8, [0], M44, "advanced") == ("D-DU-UDU", 8, [0])
    assert level_pattern("D---D-U---U-D-U-", 16, [0, 4], M44, "advanced") == ("D-DU-UDU", 8, [0, 2])


@pytest.mark.parametrize("level", ["beginner", "easy", "intermediate", "advanced"])
@pytest.mark.parametrize("src, sub", [
    (FIXTURE_PATTERN, 16), ("D-DU-UDU", 8), ("DUDUDUDUDUDUDUDU", 16), ("D-D-D-D-D-D-D-D-", 16),
    ("D-xUD-xU", 8), ("-U-U-U-U", 8), ("D--UD-DUD--UD-DU", 16),
])
def test_minimal_subdivision_and_balancier_convention(level, src, sub):
    pattern, subdivision, _ = level_pattern(src, sub, [0], M44, level)
    assert len(pattern) == subdivision
    if subdivision == 16:  # réservée aux motifs contenant des doubles croches
        assert any(c != "-" for c in pattern[1::2])
    else:
        assert subdivision == 8
    assert all(c == ("D" if i % 2 == 0 else "U") for i, c in enumerate(pattern) if c in "DU")


def test_attack_count_never_grows_from_advanced_to_intermediate():
    for src in ["DUDUDUDUDUDUDUDU", FIXTURE_PATTERN, "D--UD-DUD--UD-DU"]:
        counts = [sum(c != "-" for c in level_pattern(src, 16, [], M44, lvl)[0])
                  for lvl in ("intermediate", "advanced")]
        assert counts[0] <= counts[1]


def test_hamming():
    assert hamming("D-DU", "D-DU") == 0
    assert hamming("D-DU", "D-D-") == 1


def test_pattern_library():
    lib = load_patterns()
    assert len(lib) == 40
    assert len({p["name"] for p in lib}) == 40
    for p in lib:
        assert len(p["pattern"]) == p["subdivision"] * (3 if p["timeSignature"] != "4/4" else 4) // 4
        if p["subdivision"] == 16:
            assert any(c != "-" for c in p["pattern"][1::2])
        assert p["name"].endswith(" : " + pattern_sequence(p["pattern"]))
    assert any(p["name"] == "Folk de base : B B H H B H" for p in lib)


def test_pattern_names():
    assert pattern_name("D-D-D-D-", M44) == "Noires : B B B B"
    assert pattern_name("D-DU-UDU", M44) == "Folk de base : B B H H B H"
    # Le même motif réécrit en doubles (convention : « et » = D) garde son nom.
    assert pattern_name("D---D-D---D-D-D-", M44) == "Folk de base : B B H H B H"
    assert pattern_name("D-DUD-DUD-DUD-DU", M44) == "Galop : B B H B B H B B H B B H"
    assert pattern_name("D-DU-UD-", M44) == "Calypso : B B H H B"
    assert pattern_name("D-D-D-", Meter(3, 4)).startswith("Valse en noires")
    assert pattern_name("D-D-D-D-", Meter(5, 4)) == "Motif détecté : B B B B"


def test_level_rhythm_sections():
    doc_rhythm = [{"sectionIndex": 0, "subdivision": 16, "pattern": FIXTURE_PATTERN, "accents": [0, 8]}]
    beginner = level_rhythm(doc_rhythm, 2, M44, "beginner")
    assert [r["sectionIndex"] for r in beginner] == [0, 1]  # section sans motif : défaut pédagogique
    advanced = level_rhythm(doc_rhythm, 2, M44, "advanced")
    assert [r["sectionIndex"] for r in advanced] == [0]
    for r in beginner + advanced:
        assert set(r) == {"sectionIndex", "subdivision", "pattern", "accents", "name"}
        assert len(r["pattern"]) == r["subdivision"]


def test_three_four():
    pattern, sub, _ = level_pattern("D-DUDU", 6, [0], Meter(3, 4), "beginner")
    assert (pattern, sub) == ("D-D-D-", 6)
    assert level_pattern("D-DUDU", 6, [0], Meter(3, 4), "advanced") == ("D-DUDU", 6, [0])
