"""Réglages du moteur (lus à l'exécution pour être surchargeables en test)."""

from __future__ import annotations

import os
from pathlib import Path

MAX_FILE_BYTES = 100 * 1024 * 1024  # F-IMP-05 : 100 Mo
MAX_DURATION_SEC = 15 * 60  # F-IMP-05 : 15 min
SAMPLE_RATE = 44100  # WAV de travail : 44,1 kHz stéréo
ANALYSIS_SR = 22050  # analyse MIR (mono)

ALLOWED_EXTENSIONS = {".mp3", ".wav", ".flac", ".m4a", ".ogg", ".oga", ".opus"}
DRM_EXTENSIONS = {".m4p", ".m4b", ".aa", ".aax", ".wma"}

STEP_NAMES = ("decode", "separate", "tempo", "key", "chords", "rhythm", "arpeggios", "levels", "encode")
STEM_NAMES = ("vocals", "drums", "bass", "guitar", "piano", "other")

CORS_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]


def data_dir() -> Path:
    """Dossier de données (cache des analyses), GUITAREA_DATA_DIR ou ./data."""
    path = Path(os.environ.get("GUITAREA_DATA_DIR", "./data")).resolve()
    path.mkdir(parents=True, exist_ok=True)
    return path
