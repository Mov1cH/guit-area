from guitarea.levels.shapes import (
    check_shape,
    difficulty,
    load_shapes,
    public_shape,
    shape_index,
    shape_pcs,
    slash_variant,
    transition_cost,
)
from guitarea.levels.theory import parse_chord


def by_name(name, family="open"):
    return next(s for s in load_shapes() if s["name"] == name and s["family"] == family)


def test_open_c_is_easy():
    assert difficulty([-1, 3, 2, 0, 1, 0], [0, 3, 2, 0, 1, 0], None) <= 3


def test_beginner_shapes_are_at_most_3():
    for name in ["C", "A", "G", "E", "D", "Am", "Em", "Dm"]:
        assert by_name(name)["difficulty"] <= 3, name


def test_f_barre_is_hard():
    f = next(s for s in load_shapes() if s["name"] == "F" and s["family"] == "barre-E")
    assert f["frets"] == [1, 3, 3, 2, 1, 1]
    assert f["barre"] == {"fret": 1, "fromString": 6, "toString": 1}
    assert f["difficulty"] > 5


def test_score_components():
    base = difficulty([-1, 3, 2, 0, 1, 0], [0, 3, 2, 0, 1, 0], None)
    # barré : +3
    assert difficulty([1, 3, 3, 2, 1, 1], [1, 3, 4, 2, 1, 1], {"fret": 1, "fromString": 6, "toString": 1}) == 4 + 3
    # corde étouffée au milieu : +2
    assert difficulty([3, -1, 0, 0, 0, 3], [2, 0, 0, 0, 0, 3], None) == 2 + 2
    # écart de 5 cases : +2
    assert difficulty([-1, 1, -1, -1, -1, 6], [0, 1, 0, 0, 0, 4], None) == 2 + 2 + 2
    # position haute (à partir de la 7e case) : +1
    assert difficulty([-1, -1, 7, 9, 10, 9], [0, 0, 1, 2, 4, 3], None) == 4 + 1
    assert 1 <= base <= 10


def test_dictionary_size_and_unique_ids():
    shapes = load_shapes()
    assert 280 <= len(shapes) <= 400
    assert len({s["id"] for s in shapes}) == len(shapes)


def test_every_shape_matches_its_chord_and_stored_difficulty():
    for s in load_shapes():
        assert len(s["frets"]) == 6 and len(s["fingers"]) == 6
        assert all(-1 <= f <= 15 for f in s["frets"])
        assert all(0 <= f <= 4 for f in s["fingers"])
        assert all((fr > 0) == (fg > 0) for fr, fg in zip(s["frets"], s["fingers"])), s["id"]
        assert check_shape(s["frets"], parse_chord(s["name"])) == [], s["id"]
        assert s["difficulty"] == difficulty(s["frets"], s["fingers"], s["barre"]), s["id"]
        if s["barre"]:
            assert set(s["barre"]) == {"fret", "fromString", "toString"}


def test_barre_families_cover_12_roots():
    for fam in ("barre-E", "barre-A"):
        for q in ("", "m", "7", "m7"):
            roots = {s["pc"] for s in load_shapes() if s["family"] == fam and s["quality"] == q}
            assert len(roots) == 12, (fam, q)


def test_index_lookup():
    assert any(s["family"] == "open" for s in shape_index()[(0, "")])


def test_transition_cost_counts_moved_fingers():
    c, am, g = by_name("C"), by_name("Am"), by_name("G")
    assert transition_cost(c, c) == 0
    assert transition_cost(c, am) == 1  # seul l'annulaire bouge (doigts 1 et 2 restent)
    assert transition_cost(c, g) == 3
    assert transition_cost(None, c) == 3


def test_slash_variants():
    c = by_name("C")
    cg = slash_variant(c, 7)
    assert cg["frets"] == [3, 3, 2, 0, 1, 0] and cg["name"] == "C/G"
    gb = slash_variant(by_name("G"), 11)
    assert gb["frets"] == [-1, 2, 0, 0, 0, 3]
    assert shape_pcs(gb["frets"])[0] == 11


def test_public_shape_has_contract_keys_only():
    assert set(public_shape(by_name("Em"))) == {"name", "frets", "fingers", "barre", "difficulty"}
