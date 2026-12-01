"""F-ARP-01 : grattage ou arpège par section."""

import librosa
import numpy as np
import pytest

from guitarea.analysis.arpeggios import Note
from guitarea.analysis.rhythm import detect_onsets
from guitarea.analysis.style import classify, onset_polyphony, pitch_class_energy, section_styles, styles_from_notes


def _styles(tmp_path, **kw):
    from synth import render

    path = tmp_path / "s.wav"
    render(path, ["C", "Am", "F", "G"], bpm=100, repeats=2, **kw)
    y, sr = librosa.load(str(path), sr=22050)
    yh = librosa.effects.harmonic(y, margin=2.0)
    onsets = detect_onsets(yh, sr)
    poly = onset_polyphony(pitch_class_energy(yh, sr), onsets.times, sr)
    return section_styles(onsets.times, poly, [{"start": 0.0, "end": len(y) / sr}])[0]


@pytest.mark.parametrize("kw,expected", [
    ({"click": False}, "strum"),
    ({"click": True}, "strum"),
    ({"click": False, "arpeggio": "01232123"}, "arpeggio"),
    ({"click": True, "arpeggio": "01232123"}, "arpeggio"),
    ({"click": False, "arpeggio": "0123432101234321"}, "arpeggio"),  # doubles croches
])
def test_audio_style(tmp_path, kw, expected):
    assert _styles(tmp_path, **kw) == expected


def test_classify_needs_onsets():
    assert classify([3.0, np.nan]) is None
    assert classify([3, 4, 3, 1]) == "strum"
    assert classify([1, 2, 1, 1]) == "arpeggio"


def test_styles_from_notes():
    arp = [Note(i * 0.25, i * 0.25 + 0.2, p) for i, p in enumerate([48, 64, 67, 72] * 2)]
    strum = [Note(t, t + 0.2, p) for t in (4.0, 4.5, 5.0, 5.5) for p in (48, 52, 55, 60)]
    secs = [{"start": 0.0, "end": 4.0}, {"start": 4.0, "end": 8.0}, {"start": 8.0, "end": 9.0}]
    assert styles_from_notes(arp + strum, secs) == ["arpeggio", "strum", None]


def test_pipeline_exposes_style(tmp_path):
    from synth import render

    from guitarea.pipeline import analyze_file

    path = tmp_path / "arp.wav"
    render(path, ["C", "G"], bpm=100, repeats=4, arpeggio="01232123", seed=11)
    doc = analyze_file(path, use_separation=False)
    assert doc["rhythm"] and {r["style"] for r in doc["rhythm"]} == {"arpeggio"}
    assert doc["meta"]["backends"]["style"] == "onset-polyphony"
