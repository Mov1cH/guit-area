"""Sondage (ffprobe) et décodage (ffmpeg) des fichiers importés — F-IMP-01, F-IMP-05."""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

from .. import config
from ..errors import ImportRefused

# Conteneurs acceptés (format_name ffprobe, séparés par des virgules).
_ALLOWED_FORMATS = {"mp3", "wav", "flac", "ogg", "mov", "mp4", "m4a", "3gp", "3g2", "mj2"}
_ALLOWED_CODECS = {"mp3", "flac", "aac", "alac", "vorbis", "opus"}
# Codecs/étiquettes signalant un flux chiffré (FairPlay, CENC, Audible…).
_DRM_TAGS = {"drms", "drmi", "enca", "p608", "aavd"}


@dataclass(frozen=True)
class AudioInfo:
    duration_sec: float
    format_name: str
    codec: str
    sample_rate: int
    channels: int


def _run(cmd: list[str], timeout: float) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)


def probe(path: Path) -> dict:
    """Retourne la sortie JSON brute de ffprobe (format + flux)."""
    proc = _run(
        ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
        timeout=60,
    )
    if proc.returncode != 0:
        raise ImportRefused("unreadable", "Fichier illisible ou format audio non reconnu.", 415)
    return json.loads(proc.stdout or "{}")


def _is_encrypted(data: dict) -> bool:
    for stream in data.get("streams", []):
        tag = str(stream.get("codec_tag_string", "")).lower()
        if tag in _DRM_TAGS:
            return True
        if stream.get("codec_type") == "audio" and stream.get("codec_name") in (None, "none"):
            return True
        if any("encrypt" in str(sd).lower() for sd in stream.get("side_data_list", [])):
            return True
    tags = {k.lower(): str(v).lower() for k, v in data.get("format", {}).get("tags", {}).items()}
    return "encryption" in tags or tags.get("protected") in ("1", "true", "yes")


def validate_upload(path: Path, original_name: str | None = None) -> AudioInfo:
    """Vérifie taille, extension, DRM, codec et durée. Lève ImportRefused sinon."""
    size = path.stat().st_size
    if size > config.MAX_FILE_BYTES:
        raise ImportRefused("too_large", "Fichier trop volumineux (100 Mo maximum).", 413)
    ext = Path(original_name or path.name).suffix.lower()
    if ext in config.DRM_EXTENSIONS:
        raise ImportRefused("drm", "Fichier protégé par DRM : import impossible.", 415)
    if ext and ext not in config.ALLOWED_EXTENSIONS:
        raise ImportRefused(
            "unsupported_format", "Format non pris en charge (MP3, WAV, FLAC, M4A, OGG).", 415
        )
    data = probe(path)
    if _is_encrypted(data):
        raise ImportRefused("drm", "Flux audio chiffré (DRM) : import impossible.", 415)
    fmt = data.get("format", {})
    formats = set(str(fmt.get("format_name", "")).split(","))
    audio = [s for s in data.get("streams", []) if s.get("codec_type") == "audio"]
    if not audio or not formats & _ALLOWED_FORMATS:
        raise ImportRefused("unsupported_format", "Aucun flux audio pris en charge.", 415)
    stream = audio[0]
    codec = str(stream.get("codec_name", ""))
    if not (codec in _ALLOWED_CODECS or codec.startswith("pcm_")):
        raise ImportRefused("unsupported_format", f"Codec audio non pris en charge ({codec}).", 415)
    duration = float(fmt.get("duration") or stream.get("duration") or 0.0)
    if duration <= 0:
        raise ImportRefused("unreadable", "Durée audio introuvable.", 415)
    if duration > config.MAX_DURATION_SEC:
        raise ImportRefused("too_long", "Morceau trop long (15 minutes maximum).", 413)
    return AudioInfo(
        duration_sec=duration,
        format_name=str(fmt.get("format_name", "")),
        codec=codec,
        sample_rate=int(stream.get("sample_rate") or 0),
        channels=int(stream.get("channels") or 0),
    )


def decode_to_wav(src: Path, dst: Path) -> Path:
    """Décode en WAV PCM 16 bits, 44,1 kHz stéréo."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    proc = _run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(src), "-vn", "-map", "0:a:0",
         "-ac", "2", "-ar", str(config.SAMPLE_RATE), "-c:a", "pcm_s16le", str(dst)],
        timeout=600,
    )
    if proc.returncode != 0 or not dst.exists():
        raise ImportRefused("decode_failed", f"Échec du décodage : {proc.stderr.strip()[:200]}", 415)
    return dst
