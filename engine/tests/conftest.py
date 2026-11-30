from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
# Dossier de données isolé pour toute la session (lu à l'exécution par guitarea.config).
os.environ["GUITAREA_DATA_DIR"] = tempfile.mkdtemp(prefix="guitarea-test-")

from synth import render

PROGRESSION = ["G", "D", "Em", "C"]


@pytest.fixture(scope="session")
def audio_dir(tmp_path_factory) -> Path:
    return tmp_path_factory.mktemp("audio")


@pytest.fixture(scope="session")
def song(audio_dir) -> tuple[Path, dict]:
    """Progression G D Em C à 120 BPM, 4 tours (32 s), clic sur chaque temps."""
    path = audio_dir / "song.wav"
    return path, render(path, PROGRESSION, bpm=120.0, repeats=4)


@pytest.fixture(scope="session")
def analyzed(song) -> dict:
    from guitarea.pipeline import analyze_file

    return analyze_file(song[0], title="Synthé", use_separation=False)
