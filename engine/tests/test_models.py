"""Poids Demucs, périphérique de calcul, mode hors ligne (téléchargement simulé : réseau bloqué en CI)."""

import pytest

from guitarea import models
from guitarea.analysis import separation

pytestmark = pytest.mark.skipif(not models.demucs_installed(), reason="extra [separation] absent")


@pytest.fixture
def torch_home(tmp_path, monkeypatch):
    monkeypatch.setenv("TORCH_HOME", str(tmp_path))
    return tmp_path


def test_weights_path_and_presence(torch_home):
    path = models.demucs_weights_path()
    assert path == torch_home / "hub" / "checkpoints" / "5c90dfd2-34c22ccb.th"
    assert models.demucs_url().endswith("5c90dfd2-34c22ccb.th")
    assert not models.demucs_weights_present() and not separation.separation_ready()
    path.parent.mkdir(parents=True)
    path.write_bytes(b"poids")
    assert models.demucs_weights_present() and separation.separation_ready()


def test_download_ok(torch_home, monkeypatch, capsys):
    calls = []

    def fake_get_model(name):
        calls.append(name)
        models.demucs_weights_path().parent.mkdir(parents=True, exist_ok=True)
        models.demucs_weights_path().write_bytes(b"x")

    monkeypatch.setattr("demucs.pretrained.get_model", fake_get_model)
    assert models.main(["download"]) == 0
    assert calls == ["htdemucs_6s"] and "Poids prêts" in capsys.readouterr().out


def test_download_offline_explains(torch_home, monkeypatch, capsys):
    def offline(name):
        raise OSError("Tunnel connection failed: 403")

    monkeypatch.setattr("demucs.pretrained.get_model", offline)
    assert models.main(["download"]) == 1
    err = capsys.readouterr().err
    assert "https://dl.fbaipublicfiles.com/demucs/" in err and str(torch_home / "hub" / "checkpoints") in err


def test_status_and_path(torch_home, capsys):
    assert models.main(["status"]) == 0
    out = capsys.readouterr().out
    assert "absents" in out and "Périphérique de calcul" in out and "Basic Pitch" in out
    assert models.main(["path"]) == 0
    assert capsys.readouterr().out.strip().endswith(".th")


def test_select_device(monkeypatch):
    import torch

    monkeypatch.delenv("GUITAREA_DEVICE", raising=False)
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    monkeypatch.setattr(torch.backends.mps, "is_available", lambda: True)
    assert separation.select_device() == "mps"
    monkeypatch.setattr(torch.cuda, "is_available", lambda: True)
    assert separation.select_device() == "cuda"
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    monkeypatch.setattr(torch.backends.mps, "is_available", lambda: False)
    assert separation.select_device() == "cpu"
    monkeypatch.setenv("GUITAREA_DEVICE", "CPU")
    assert separation.select_device() == "cpu"


def test_gpu_failure_falls_back_to_cpu(song, tmp_path, monkeypatch):
    tried = []

    def run(mix, out, progress, device):
        tried.append(device)
        if device == "mps":
            raise RuntimeError("opération non gérée par MPS")
        return {"guitar": mix}

    monkeypatch.setattr(separation, "select_device", lambda: "mps")
    monkeypatch.setattr(separation, "_run_demucs", run)
    res = separation.separate(song[0], tmp_path, use_separation=True)
    assert tried == ["mps", "cpu"] and res.device == "cpu" and res.backend == "demucs:htdemucs_6s"


def test_auto_mode_needs_local_weights(song, tmp_path, monkeypatch):
    monkeypatch.setattr(separation, "separation_ready", lambda: False)
    monkeypatch.setattr(separation, "_run_demucs", lambda *a: pytest.fail("aucun téléchargement en mode auto"))
    assert separation.separate(song[0], tmp_path).backend == "none"
