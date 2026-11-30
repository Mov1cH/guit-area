import pytest

from guitarea.levels.theory import (
    FLAT_NAMES,
    Chord,
    ChordParseError,
    Key,
    chord_tones,
    note_pc,
    parse_chord,
    transpose_symbol,
)

C, Db, D, Eb, E, F, Gb, G, Ab, A, Bb, B = range(12)


@pytest.mark.parametrize("symbol, root, quality, ext, bass", [
    ("C", C, "", (), None),
    ("C#m7", Db, "m7", (), None),
    ("Dbmaj7", Db, "maj7", (), None),
    ("Cadd9", C, "add9", (), None),
    ("Csus4", C, "sus4", (), None),
    ("Csus", C, "sus4", (), None),
    ("Csus2", C, "sus2", (), None),
    ("C7sus4", C, "7sus4", (), None),
    ("Cdim", C, "dim", (), None),
    ("Cdim7", C, "dim7", (), None),
    ("C°7", C, "dim7", (), None),
    ("Caug", C, "aug", (), None),
    ("C+", C, "aug", (), None),
    ("Cm7b5", C, "m7b5", (), None),
    ("Cø", C, "m7b5", (), None),
    ("C9", C, "9", (), None),
    ("C11", C, "11", (), None),
    ("C13", C, "13", (), None),
    ("C6", C, "6", (), None),
    ("Cm6", C, "m6", (), None),
    ("C6/9", C, "6", ("9",), None),
    ("C/G", C, "", (), G),
    ("D/F#", D, "", (), Gb),
    ("Am7/G", A, "m7", (), G),
    ("CM7", C, "maj7", (), None),
    ("Cmaj7#11", C, "maj7", ("#11",), None),
    ("C7b9", C, "7", ("b9",), None),
    ("C7(#9)", C, "7", ("#9",), None),
    ("Cm(maj7)", C, "mmaj7", (), None),
    ("Cmin", C, "m", (), None),
    ("C-7", C, "m7", (), None),
    ("C9sus4", C, "7sus4", ("9",), None),
    ("C5", C, "5", (), None),
    ("Bb", Bb, "", (), None),
    ("Gbm", Gb, "m", (), None),
    ("Cb", B, "", (), None),
    ("E#", F, "", (), None),
])
def test_parse_chord(symbol, root, quality, ext, bass):
    assert parse_chord(symbol) == Chord(root, quality, ext, bass)


@pytest.mark.parametrize("symbol", ["N", "N.C.", "NC", "", "  "])
def test_parse_no_chord(symbol):
    assert parse_chord(symbol) is None


@pytest.mark.parametrize("symbol", ["H", "Cfoo", "C7zz", "123"])
def test_parse_invalid_raises(symbol):
    with pytest.raises(ChordParseError):
        parse_chord(symbol)


def test_slash_with_root_bass_is_dropped():
    assert parse_chord("C/C").bass is None


def test_enharmonics_are_equal():
    assert parse_chord("C#m7") == parse_chord("Dbm7")
    assert note_pc("B#") == note_pc("C")


def test_chord_tones():
    assert chord_tones(parse_chord("C")) == {C, E, G}
    assert chord_tones(parse_chord("Am7")) == {A, C, E, G}
    assert chord_tones(parse_chord("C/Bb")) == {C, E, G, Bb}
    assert chord_tones(parse_chord("C7#5")) == {C, E, Ab, Bb}
    assert chord_tones(parse_chord("Cadd9")) == {C, D, E, G}
    assert chord_tones(parse_chord("Cdim7")) == {C, Eb, Gb, A}


def test_transpose_and_format():
    assert parse_chord("D/F#").transpose(-2).name() == "C/E"
    assert transpose_symbol("F#m7", 1) == "Gm7"
    assert transpose_symbol("Ab", 0, FLAT_NAMES) == "Ab"
    assert parse_chord("Cm(maj7)").name() == "Cm(maj7)"


def test_key_spelling_and_functions():
    g = Key(G)
    assert g.function(parse_chord("Em")) == "T"
    assert g.function(parse_chord("C")) == "S"
    assert g.function(parse_chord("D7")) == "D"
    assert g.function(parse_chord("Eb")) is None
    assert Key(F).names[Bb] == "Bb"
    assert Key(E).names[Gb] == "F#"
    # La mineur : gamme relative de Do majeur
    assert Key(A, "minor").major_tonic == C
    assert Key(A, "minor").is_diatonic(parse_chord("Dm"))
