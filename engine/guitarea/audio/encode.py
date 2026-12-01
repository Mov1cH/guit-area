"""Encodage des stems en Opus/OGG (repli : WAV tel quel)."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path


def encode_stem(wav: Path, out_dir: Path, name: str, bitrate: str = "96k") -> Path:
    """Encode `wav` en `<out_dir>/<name>.ogg` (Opus) ; en cas d'échec copie en `<name>.wav`."""
    out_dir.mkdir(parents=True, exist_ok=True)
    ogg = out_dir / f"{name}.ogg"
    proc = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(wav), "-c:a", "libopus",
         "-b:a", bitrate, "-vbr", "on", str(ogg)],
        capture_output=True, text=True, timeout=600, check=False,
    )
    if proc.returncode == 0 and ogg.exists() and ogg.stat().st_size > 0:
        return ogg
    ogg.unlink(missing_ok=True)
    fallback = out_dir / f"{name}.wav"
    shutil.copyfile(wav, fallback)
    return fallback
