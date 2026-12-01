"""Arpèges — F-ARP-02 (détection du motif de picking).

Basic Pitch (extra `[transcription]`) transcrit la piste guitare en MIDI ; pour chaque section
jouée note à note, le motif de la première mesure est converti en doigts de main droite :
la note la plus grave = `p` (pouce), les autres par hauteur croissante = `i`, `m`, `a`.
Sans Basic Pitch : `arpeggios: []`.
"""

from __future__ import annotations

import importlib.util
import logging
from dataclasses import dataclass
from pathlib import Path

import numpy as np

log = logging.getLogger(__name__)
CHORD_WINDOW = 0.035  # notes simultanées (accord plaqué) si écart < 35 ms
MAX_POLYPHONY_RATIO = 0.5  # au-delà, la section est considérée grattée
MIN_NOTES = 3
GHOST_GAP = 0.03  # une note qui prolonge la même hauteur à moins de 30 ms…
GHOST_RATIO = 0.7  # … avec une amplitude < 70 % de la précédente est un artefact de découpe


@dataclass
class Note:
    start: float
    end: float
    pitch: int
    amplitude: float = 1.0


def basic_pitch_available() -> bool:
    return importlib.util.find_spec("basic_pitch") is not None


def transcribe(wav: Path, midi_out: Path) -> list[Note]:  # pragma: no cover - extra optionnel
    from basic_pitch import ICASSP_2022_MODEL_PATH
    from basic_pitch.inference import predict

    _, midi, events = predict(str(wav), ICASSP_2022_MODEL_PATH)
    midi_out.parent.mkdir(parents=True, exist_ok=True)
    midi.write(str(midi_out))
    return remove_ghosts([Note(float(s), float(e), int(p), float(a)) for s, e, p, a, *_ in events])


def remove_ghosts(notes: list[Note]) -> list[Note]:
    """Supprime les prolongations d'une note découpée en deux par la transcription."""
    kept: list[Note] = []
    for n in sorted(notes, key=lambda n: n.start):
        prev = next((k for k in reversed(kept) if k.pitch == n.pitch), None)
        if prev and abs(n.start - prev.end) < GHOST_GAP and n.amplitude < GHOST_RATIO * prev.amplitude:
            prev.end = max(prev.end, n.end)
            continue
        kept.append(n)
    return kept


def note_groups(notes: list[Note]) -> list[list[Note]]:
    groups: list[list[Note]] = []
    for n in sorted(notes, key=lambda n: n.start):
        if groups and n.start - groups[-1][0].start < CHORD_WINDOW:
            groups[-1].append(n)
        else:
            groups.append([n])
    return groups


def picking_pattern(notes: list[Note]) -> str | None:
    """Motif de doigts (`p-i-m-a-m-i`) pour une mesure de notes ; None si gratté ou trop peu de notes."""
    if len(notes) < MIN_NOTES:
        return None
    groups = note_groups(notes)
    if sum(len(g) >= 3 for g in groups) / len(groups) > MAX_POLYPHONY_RATIO:
        return None
    bass = min(n.pitch for n in notes)
    treble = sorted({n.pitch for n in notes if n.pitch != bass})
    fingers = ["i", "m", "a"]

    def finger(p: int) -> str:
        if p == bass:
            return "p"
        rank = treble.index(p)
        # ≤ 3 aigus : i, m, a dans l'ordre ; au-delà, répartis du plus grave (i) au plus aigu (a)
        return fingers[rank if len(treble) <= 3 else round(rank * 2 / (len(treble) - 1))]

    return "-".join("".join(finger(n.pitch) for n in sorted(g, key=lambda n: n.pitch)) for g in groups)


def extract_arpeggios(notes: list[Note], sections: list[dict], downbeats: np.ndarray,
                      midi_ref: str = "guitar.mid") -> list[dict]:
    out = []
    bar_len = float(np.median(np.diff(downbeats))) if len(downbeats) > 1 else 2.0
    for i, sec in enumerate(sections):
        starts = [d for d in downbeats if sec["start"] - 1e-3 <= d < sec["end"]] or [sec["start"]]
        bar = [n for n in notes if starts[0] - 0.03 <= n.start < starts[0] + bar_len - 0.03]
        pattern = picking_pattern(bar)
        if pattern:
            out.append({"sectionIndex": i, "pickingPattern": pattern, "midiRef": midi_ref})
    return out
