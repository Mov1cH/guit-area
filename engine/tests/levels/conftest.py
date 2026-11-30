import copy
import json
from pathlib import Path

import pytest

FIXTURE = Path(__file__).resolve().parents[3] / "fixtures" / "analysis.sample.json"


@pytest.fixture
def sample_doc():
    with FIXTURE.open(encoding="utf-8") as fh:
        return json.load(fh)


def make_doc(symbols, bpm=120.0, beats_per_chord=4, sig="4/4", sections=None, rhythm=None, arpeggios=None,
             key=None):
    """Document minimal : un accord toutes les `beats_per_chord` noires."""
    beat = 60.0 / bpm
    num = int(sig.split("/")[0])
    n_beats = int(len(symbols) * beats_per_chord)
    beats = [round(i * beat, 6) for i in range(n_beats)]
    downbeats = beats[::num]
    dur = n_beats * beat
    chords = [{"start": round(i * beats_per_chord * beat, 6), "end": round((i + 1) * beats_per_chord * beat, 6),
               "symbol": s, "confidence": 0.9, "userEdited": False} for i, s in enumerate(symbols)]
    return {
        "schemaVersion": 1,
        "song": {"id": "sha256:test", "title": "test", "durationSec": dur},
        "stems": [],
        "tempo": {"bpm": bpm, "timeSignature": sig, "beats": beats, "downbeats": downbeats},
        "key": key,
        "sections": sections if sections is not None else [{"label": "verse", "start": 0.0, "end": dur}],
        "chords": chords,
        "rhythm": rhythm if rhythm is not None else [],
        "arpeggios": arpeggios if arpeggios is not None else [],
        "levels": {},
        "meta": {},
    }


@pytest.fixture
def doc_factory():
    return make_doc


@pytest.fixture
def deepcopy():
    return copy.deepcopy
