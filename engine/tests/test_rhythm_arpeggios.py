import numpy as np
import pytest

from guitarea.analysis.arpeggios import Note, extract_arpeggios, picking_pattern
from guitarea.analysis.rhythm import Onsets, detect_onsets, extract_rhythm

BEAT = 0.5
BEATS = np.arange(0, 32 * BEAT, BEAT)  # 8 mesures à 120 BPM
DOWNBEATS = BEATS[::4]
SECTIONS = [{"label": "verse", "start": 0.0, "end": 8.0}, {"label": "chorus", "start": 8.0, "end": 16.0}]


def _onsets(pattern: str, bars: range, accents=(), muted=(), jitter=0.01, seed=0) -> Onsets:
    rng = np.random.default_rng(seed)
    step = 4 * BEAT / len(pattern)
    times, strengths, mutes = [], [], []
    for b in bars:
        for i, c in enumerate(pattern):
            if c != "-":
                times.append(b * 4 * BEAT + i * step + rng.uniform(-jitter, jitter))
                strengths.append(2.0 if i in accents else 1.0)
                mutes.append(i in muted)
    return Onsets(np.array(times), np.array(strengths), np.array(mutes))


def _concat(*parts: Onsets) -> Onsets:
    return Onsets(*(np.concatenate([getattr(p, f) for p in parts]) for f in ("times", "strengths", "muted")))


def test_eighth_pattern_balancier():
    # croches : temps = D, « et » = U
    ons = _concat(_onsets("D-DU-UDU", range(4), accents=(0, 4)), _onsets("D-D-D-D-", range(4, 8)))
    out = extract_rhythm(ons, BEATS, DOWNBEATS, SECTIONS)
    assert out[0] == {"sectionIndex": 0, "subdivision": 8, "pattern": "D-DU-UDU", "accents": [0]}
    assert out[1]["pattern"] == "D-D-D-D-" and out[1]["subdivision"] == 8


def test_sixteenth_pattern_and_majority():
    ons = _concat(_onsets("D-DU" * 4, range(3)), _onsets("D-D-D-D-D-D-D-D-", range(3, 4)),
                  _onsets("D--UD-x-D--UD-x-", range(4, 8), muted=(6, 14)))
    out = extract_rhythm(ons, BEATS, DOWNBEATS, SECTIONS)
    assert out[0]["subdivision"] == 16 and out[0]["pattern"] == "D-DU" * 4  # majorité 3 contre 1
    assert out[1]["pattern"] == "D--UD-x-D--UD-x-"


def test_section_without_onsets_is_skipped():
    out = extract_rhythm(_onsets("D-D-D-D-", range(4)), BEATS, DOWNBEATS, SECTIONS)
    assert [r["sectionIndex"] for r in out] == [0]


def test_detect_onsets_on_synthetic_strum(tmp_path):
    import librosa
    from synth import render

    path = tmp_path / "strum.wav"
    render(path, ["C", "Am"], bpm=120, repeats=2, strum="D-DU-UDU", click=False)
    y, sr = librosa.load(str(path), sr=22050)
    beats = np.arange(0, 16 * BEAT, BEAT)
    out = extract_rhythm(detect_onsets(y, sr), beats, beats[::4], [{"label": "section", "start": 0, "end": 8}])
    assert out[0]["pattern"] == "D-DU-UDU"


def test_picking_pattern():
    # Do : basse C3 puis E4, G4, C5 en p-i-m-a-m-i
    seq = [48, 64, 67, 72, 67, 64]
    notes = [Note(i * 0.25, i * 0.25 + 0.2, p) for i, p in enumerate(seq)]
    assert picking_pattern(notes) == "p-i-m-a-m-i"
    strum = [Note(t, t + 0.2, p) for t in (0, 0.5, 1.0) for p in (48, 52, 55, 60)]
    assert picking_pattern(strum) is None
    secs = [{"label": "verse", "start": 0.0, "end": 4.0}]
    out = extract_arpeggios(notes, secs, np.array([0.0, 2.0]))
    assert out == [{"sectionIndex": 0, "pickingPattern": "p-i-m-a-m-i", "midiRef": "guitar.mid"}]


@pytest.mark.parametrize("seq,expected", [([40, 59, 62, 59], "p-i-m-i"), ([45, 57, 60, 64, 67], "p-i-m-m-a")])
def test_picking_fingers_by_pitch(seq, expected):
    notes = [Note(i * 0.25, i * 0.25 + 0.2, p) for i, p in enumerate(seq)]
    assert picking_pattern(notes) == expected
