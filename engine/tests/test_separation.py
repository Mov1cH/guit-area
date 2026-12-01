import pytest
import soundfile as sf

from guitarea.analysis import separation

SOURCES = ["drums", "bass", "other", "vocals", "guitar", "piano"]
needs_demucs = pytest.mark.skipif(not separation.demucs_available(), reason="extra [separation] absent")


def _tiny_htdemucs():
    """HTDemucs à poids aléatoires (les poids officiels ne sont pas téléchargés en test)."""
    import torch
    from demucs.htdemucs import HTDemucs

    torch.manual_seed(0)
    model = HTDemucs(sources=SOURCES, channels=8, t_layers=1, t_hidden_scale=1.0)
    model.eval()
    return model


def test_fallback_without_separation(song, tmp_path):
    res = separation.separate(song[0], tmp_path, use_separation=False)
    assert res.backend == "none" and res.stems == {"other": song[0]}


def test_requested_but_missing_falls_back(song, tmp_path, monkeypatch):
    monkeypatch.setattr(separation, "demucs_available", lambda: False)
    assert separation.separate(song[0], tmp_path, use_separation=True).backend == "none"


@needs_demucs
def test_demucs_code_path_with_random_weights(song, tmp_path, monkeypatch):
    monkeypatch.setattr(separation, "_load_model", lambda name: _tiny_htdemucs())
    mix = tmp_path / "mix.wav"
    y, sr = sf.read(str(song[0]))
    sf.write(str(mix), y[: 6 * sr], sr)
    res = separation.separate(mix, tmp_path / "stems", use_separation=True)
    assert res.backend == "demucs:htdemucs_6s"
    assert sorted(res.stems) == sorted(SOURCES)
    info = sf.info(str(res.stems["guitar"]))
    assert (info.samplerate, info.channels) == (44100, 2)
    assert info.duration == pytest.approx(6.0, abs=0.05)


@needs_demucs
def test_pipeline_with_separation(tmp_path, monkeypatch):
    from synth import render

    from guitarea.pipeline import analyze_file
    from guitarea.schema import AnalysisDocument

    monkeypatch.setattr(separation, "_load_model", lambda name: _tiny_htdemucs())
    path = tmp_path / "short.wav"
    render(path, ["C", "G"], bpm=100, repeats=2, seed=3)
    doc = analyze_file(path, use_separation=True)
    AnalysisDocument.model_validate(doc)
    assert doc["meta"]["backends"]["separation"] == "demucs:htdemucs_6s"
    assert [s["name"] for s in doc["stems"]] == ["vocals", "drums", "bass", "guitar", "piano", "other"]

