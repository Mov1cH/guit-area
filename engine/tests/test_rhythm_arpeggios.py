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


def test_remove_ghosts():
    from guitarea.analysis.arpeggios import remove_ghosts

    notes = [Note(0.5, 0.74, 67, 0.56), Note(0.74, 1.0, 67, 0.33), Note(1.0, 1.2, 67, 0.5)]
    assert [(n.start, n.end) for n in remove_ghosts(notes)] == [(0.5, 1.0), (1.0, 1.2)]


@pytest.mark.skipif(not __import__("guitarea.analysis.arpeggios", fromlist=["x"]).basic_pitch_available(),
                    reason="extra [transcription] absent")
def test_basic_pitch_on_synthetic_arpeggio(tmp_path):
    import soundfile as sf

    from guitarea.analysis.arpeggios import transcribe

    sr, seq = 44100, [48, 64, 67, 72, 67, 64] * 4
    y = np.zeros(int(sr * 6.5))
    for i, m in enumerate(seq):
        a, n = int(i * 0.25 * sr), int(0.5 * sr)
        t = np.arange(n) / sr
        y[a:a + n] += 0.3 * np.sin(2 * np.pi * 440 * 2 ** ((m - 69) / 12) * t) * np.exp(-t / 0.3)
    sf.write(str(tmp_path / "g.wav"), np.stack([y, y], 1), sr)
    notes = transcribe(tmp_path / "g.wav", tmp_path / "guitar.mid")
    assert (tmp_path / "guitar.mid").exists()
    out = extract_arpeggios(notes, [{"label": "verse", "start": 0, "end": 6}], np.array([0.0, 1.5, 3.0, 4.5]))
    print("motif basic-pitch :", out)
    assert out and out[0]["pickingPattern"].startswith("p-i-m-a")
