"""Banc de mesure de Guit Area (lot 4).

- `bench.synth`  : jeu de référence synthétique déterministe (audio + annotations exactes).
- `bench.real`   : jeu réel optionnel (data/bench/real/, gitignoré).
- `bench.labels` : conversions entre symboles du contrat (`F#m7`) et notation Harte (`F#:min7`).
- `bench.metrics`: métriques mir_eval (accords, temps, tempo, tonalité).
- `bench.run`    : point d'entrée `python -m bench.run`.
"""

from pathlib import Path

ENGINE_DIR = Path(__file__).resolve().parents[1]
REPO_DIR = ENGINE_DIR.parent
DATA_DIR = REPO_DIR / "data" / "bench"
