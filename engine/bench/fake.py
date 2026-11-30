"""Analyseur factice « parfait » : relit les annotations synthétiques à côté du fichier audio.

Sert à tester le banc lui-même (100 % attendu) sans le moteur du lot 1 :
`python -m bench.run --only-synth --analyzer bench.fake:perfect_analyzer`.
"""

from __future__ import annotations

import json
from pathlib import Path


def perfect_analyzer(path, title=None, progress=None, use_separation=None) -> dict:
    ann = json.loads(Path(path).with_suffix(".json").read_text())
    if progress:
        progress("chords", 1.0)
    return {
        "schemaVersion": 1,
        "song": {"id": f"sha256:{ann['id']}", "title": title or ann["id"], "durationSec": ann["durationSec"]},
        "stems": [],
        "tempo": {"bpm": ann["bpm"], "timeSignature": ann["timeSignature"],
                  "beats": ann["beats"], "downbeats": ann["downbeats"]},
        "key": {**ann["key"], "confidence": 1.0},
        "sections": [],
        "chords": [{"start": c["start"], "end": c["end"], "symbol": c["symbol"], "confidence": 1.0,
                    "userEdited": False} for c in ann["chords"] if c["symbol"] != "N"],
        "rhythm": [],
        "arpeggios": [],
        "levels": {},
        "meta": {"engineVersion": "fake", "analysisSec": 0.0, "backends": {"chords": "fake"}},
    }
