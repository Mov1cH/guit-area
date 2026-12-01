from guitarea.levels import build_levels
from guitarea.levels.arpeggio import picking_tokens


def notes_by_step(arp, bar=0, spb=8):
    out = {}
    for n in arp["notes"]:
        if bar * spb <= n["step"] < (bar + 1) * spb:
            out.setdefault(n["step"] - bar * spb, []).append(n)
    return out


def chord_shape(level, t):
    return next(c["shape"] for c in level["chords"] if c["start"] <= t < c["end"])


def test_picking_tokens():
    assert picking_tokens("p-i-m-a-m-i") == ["p", "i", "m", "a", "m", "i"]
    assert picking_tokens(None) == ["p", "i", "m", "a"]
    assert picking_tokens("??") == ["p", "i", "m", "a"]


def test_beginner_bass_on_1_and_strum_on_3(doc_factory):
    lvl = build_levels(doc_factory(["C", "G"]))["beginner"]
    arp = lvl["arpeggios"][0]
    bar0 = notes_by_step(arp)
    assert sorted(bar0) == [0, 4]
    assert bar0[0] == [{"step": 0, "string": 5, "fret": 3, "finger": "p"}]  # fondamentale Do
    assert sorted(n["string"] for n in bar0[4]) == [1, 2, 3, 4, 5]          # accord gratté
    assert arp["subdivision"] == 8


def test_easy_root_then_three_treble_strings(doc_factory):
    lvl = build_levels(doc_factory(["Am", "E"]))["easy"]
    bar0 = notes_by_step(lvl["arpeggios"][0])
    assert [(bar0[i][0]["string"], bar0[i][0]["finger"]) for i in range(4)] == [(5, "p"), (3, "i"), (2, "m"), (1, "a")]
    assert lvl["arpeggios"][0]["picking"] == "p-i-m-a"


def test_intermediate_uses_detected_picking(doc_factory):
    doc = doc_factory(["G", "C"], arpeggios=[{"sectionIndex": 0, "pickingPattern": "p-i-m-a-m-i"}])
    lvl = build_levels(doc)["intermediate"]
    arp = lvl["arpeggios"][0]
    assert arp["picking"] == "p-i-m-a-m-i"
    bar0 = notes_by_step(arp)
    assert [bar0[i][0]["finger"] for i in range(8)] == ["p", "i", "m", "a", "m", "i", "p", "i"]


def test_frets_come_from_level_shape(doc_factory):
    levels = build_levels(doc_factory(["G", "D/F#", "Em7", "Cadd9"]))
    for name, lvl in levels.items():
        for arp in lvl["arpeggios"]:
            for n in arp["notes"]:
                t = (n["step"] // 8) * 2.0 + (n["step"] % 8) * 0.25  # 120 bpm : mesure de 2 s
                shape = chord_shape(lvl, t + 1e-3)
                assert shape["frets"][6 - n["string"]] == n["fret"], (name, n)


def test_advanced_uses_real_bass_of_inversion(doc_factory):
    lvl = build_levels(doc_factory(["C/G"]))["advanced"]
    first = notes_by_step(lvl["arpeggios"][0])[0][0]
    assert (first["string"], first["fret"], first["finger"]) == (6, 3, "p")


def test_arpeggios_for_every_section(sample_doc):
    for lvl in build_levels(sample_doc).values():
        assert [a["sectionIndex"] for a in lvl["arpeggios"]] == [0, 1]
        assert all(a["notes"] for a in lvl["arpeggios"])
