"""Cache des analyses par empreinte SHA-256 du fichier source — F-ANA-07.

Arborescence : <data_dir>/<hash>/analysis.json, info.json, stems/<nom>.ogg|.wav
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import config

_HEX = set("0123456789abcdef")


def file_sha256(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while block := fh.read(chunk):
            h.update(block)
    return h.hexdigest()


def normalize_hash(song_id: str) -> str | None:
    """Accepte `sha256:<hex>` ou `<hex>` ; None si invalide (évite toute traversée de chemin)."""
    value = song_id.removeprefix("sha256:").lower()
    return value if len(value) == 64 and set(value) <= _HEX else None


def song_dir(song_hash: str) -> Path:
    return config.data_dir() / song_hash


def stems_dir(song_hash: str) -> Path:
    return song_dir(song_hash) / "stems"


def has_analysis(song_hash: str) -> bool:
    return (song_dir(song_hash) / "analysis.json").is_file()


def load_analysis(song_hash: str) -> dict[str, Any] | None:
    path = song_dir(song_hash) / "analysis.json"
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def save_analysis(song_hash: str, doc: dict[str, Any]) -> None:
    """Écriture atomique de analysis.json (+ info.json à la première écriture)."""
    folder = song_dir(song_hash)
    folder.mkdir(parents=True, exist_ok=True)
    tmp = folder / "analysis.json.tmp"
    tmp.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, folder / "analysis.json")
    info = folder / "info.json"
    if not info.exists():
        created = datetime.now(UTC).isoformat(timespec="seconds")
        info.write_text(json.dumps({"createdAt": created}), encoding="utf-8")


def created_at(song_hash: str) -> str:
    try:
        return json.loads((song_dir(song_hash) / "info.json").read_text())["createdAt"]
    except (OSError, ValueError, KeyError):
        return ""


def list_songs() -> list[dict[str, Any]]:
    songs = []
    for folder in sorted(config.data_dir().iterdir()):
        h = normalize_hash(folder.name)
        doc = load_analysis(h) if h else None
        if doc:
            song = doc["song"]
            songs.append({"id": h, "title": song["title"], "durationSec": song["durationSec"],
                          "createdAt": created_at(h)})
    songs.sort(key=lambda s: s["createdAt"], reverse=True)
    return songs


def find_stem(song_hash: str, name: str) -> Path | None:
    for ext in (".ogg", ".wav"):
        p = stems_dir(song_hash) / f"{name}{ext}"
        if p.is_file():
            return p
    return None


def delete_song(song_hash: str) -> bool:
    folder = song_dir(song_hash)
    if not folder.exists():
        return False
    shutil.rmtree(folder)
    return True
