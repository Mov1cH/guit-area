"""Jeu réel optionnel : data/bench/real/ (gitignoré) ou $GUITAREA_BENCH_REAL.

Pour chaque morceau `<nom>.<mp3|wav|flac|ogg|m4a|opus>` :
- `<nom>.lab`        (obligatoire) accords horodatés, format Isophonics/Harte : `début fin label`
- `<nom>.beats`      (optionnel) un temps par ligne (`temps [position]`) ; `<nom>.beats.lab` accepté
- `<nom>.key.lab`    (optionnel) tonalité Isophonics : `début fin Key E` / `Key E:minor`
- `<nom>.json`       (optionnel) {"bpm": 120, "key": "E minor", "timeSignature": "4/4"}
Le tempo de référence est déduit des temps s'il n'est pas donné.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import mir_eval
import numpy as np

from bench import DATA_DIR

AUDIO_EXTS = (".mp3", ".wav", ".flac", ".ogg", ".m4a", ".opus")


def default_real_dir() -> Path:
    env = os.environ.get("GUITAREA_BENCH_REAL")
    return Path(env) if env else DATA_DIR / "real"


def _rows(path: Path) -> list[list[str]]:
    rows = []
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            rows.append(line.split(None, 2))
    return rows


def load_chord_lab(path: Path) -> list[dict]:
    chords = []
    for row in _rows(path):
        if len(row) < 3:
            continue
        label = row[2].strip()
        try:
            mir_eval.chord.split(label)
        except Exception:  # noqa: BLE001 - label exotique : ignoré par les métriques
            label = "X"
        chords.append({"start": float(row[0]), "end": float(row[1]), "label": label})
    return chords


def load_beats(path: Path) -> list[float]:
    return [float(r[0]) for r in _rows(path)]


def load_key_lab(path: Path) -> dict | None:
    best, best_len = None, 0.0
    for row in _rows(path):
        if len(row) < 3 or not row[2].startswith("Key"):
            continue
        key = row[2][3:].strip()
        tonic, _, mode = key.partition(":")
        seg = float(row[1]) - float(row[0])
        if seg > best_len:
            best_len = seg
            best = {"tonic": tonic.strip(), "mode": "minor" if mode.startswith("min") else "major"}
    return best


def _sidecar(audio: Path, suffix: str) -> Path:
    return audio.with_name(audio.stem + suffix)


def load_real_dataset(root: Path | None = None) -> list[dict]:
    """Renvoie des entrées {id, audio, ann} ; les morceaux sans .lab sont ignorés (avec un message)."""
    root = Path(root) if root else default_real_dir()
    if not root.is_dir():
        return []
    entries = []
    for audio in sorted(p for p in root.iterdir() if p.suffix.lower() in AUDIO_EXTS):
        lab = _sidecar(audio, ".lab")
        if not lab.exists():
            print(f"[bench] ignoré (pas de {lab.name}) : {audio.name}", file=sys.stderr)
            continue
        ann: dict = {"chords": load_chord_lab(lab)}
        for suffix in (".beats", ".beats.lab"):
            if _sidecar(audio, suffix).exists():
                ann["beats"] = load_beats(_sidecar(audio, suffix))
                break
        if _sidecar(audio, ".key.lab").exists():
            ann["key"] = load_key_lab(_sidecar(audio, ".key.lab"))
        meta_path = _sidecar(audio, ".json")
        if meta_path.exists():
            meta = json.loads(meta_path.read_text())
            if meta.get("bpm"):
                ann["bpm"] = float(meta["bpm"])
            if isinstance(meta.get("key"), str) and " " in meta["key"]:
                tonic, mode = meta["key"].split(None, 1)
                ann["key"] = {"tonic": tonic, "mode": mode.strip().lower()}
        if "bpm" not in ann and len(ann.get("beats") or []) > 2:
            ann["bpm"] = float(60.0 / np.median(np.diff(ann["beats"])))
        if not ann.get("key"):
            ann.pop("key", None)
        entries.append({"id": f"real:{audio.stem}", "audio": audio, "ann": ann})
    return entries
