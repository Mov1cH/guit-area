"""Grille temporelle : temps, mesures, demi-mesures, pas de double croche."""

from __future__ import annotations

import itertools
import math
from dataclasses import dataclass
from statistics import median


@dataclass(frozen=True)
class Meter:
    numerator: int = 4
    denominator: int = 4

    @property
    def compound(self) -> bool:
        return self.denominator == 8 and self.numerator % 3 == 0 and self.numerator > 3

    @property
    def steps16(self) -> int:
        """Doubles croches par mesure."""
        return self.numerator * (16 // self.denominator) if self.denominator in (2, 4, 8, 16) else 16

    @property
    def beat_steps16(self) -> int:
        """Doubles croches par temps (6 en mesure composée : noire pointée)."""
        return 6 if self.compound else 16 // self.denominator if self.denominator in (2, 4, 8, 16) else 4


def parse_meter(sig: str | None) -> Meter:
    try:
        num, den = (int(x) for x in str(sig).split("/"))
        if num > 0 and den > 0:
            return Meter(num, den)
    except (ValueError, TypeError):
        pass
    return Meter()


@dataclass
class Grid:
    beats: list[float]
    downbeats: list[float]
    meter: Meter
    bar_duration: float
    has_beats: bool

    def bar_starts(self, start: float, end: float) -> list[float]:
        """Débuts de mesure dans [start, end), extrapolés au-delà des downbeats connus.

        Une anacrouse (début de section avant le premier downbeat) est ignorée."""
        eps = 1e-6
        dbs, bar = self.downbeats, self.bar_duration
        out = [t for t in dbs if start - eps <= t < end - eps]
        if not dbs:
            t = start
        elif dbs[-1] >= start - eps:
            t = dbs[-1] + bar
        else:
            t = dbs[-1] + bar * math.ceil((start - eps - dbs[-1]) / bar)
        while t < end - eps:
            out.append(t)
            t += bar
        return out or [start]

    def bar_length_at(self, t: float) -> float:
        for a, b in zip(self.downbeats, self.downbeats[1:]):
            if a <= t < b:
                return b - a
        return self.bar_duration

    def points(self, kind: str) -> list[float]:
        """Frontières de fusion pour une grille « bar », « half » ou « beat »."""
        if kind == "beat":
            return list(self.beats)
        if kind == "bar":
            return list(self.downbeats)
        pts = []
        dbs = self.downbeats + [self.downbeats[-1] + self.bar_duration] if self.downbeats else []
        for a, b in itertools.pairwise(dbs):
            in_bar = [a] + [x for x in self.beats if a + 1e-6 < x < b - 1e-6]
            pts.append(a)
            pts.append(in_bar[len(in_bar) // 2] if len(in_bar) >= 2 else (a + b) / 2)
        return pts


def build_grid(doc: dict, t_end: float) -> Grid:
    tempo = doc.get("tempo") or {}
    meter = parse_meter(tempo.get("timeSignature"))
    beats = sorted(float(b) for b in (tempo.get("beats") or []))
    downbeats = sorted(float(b) for b in (tempo.get("downbeats") or []))
    bpm = tempo.get("bpm") or 0
    beats_per_bar = meter.numerator // 3 if meter.compound else meter.numerator
    has_beats = bool(beats) or bpm > 0
    if not beats and bpm and bpm > 0:
        period = 60.0 / bpm * (1.5 if meter.compound else 1.0)
        start = downbeats[0] if downbeats else 0.0
        n = int(max(0.0, t_end - start) / period) + 1
        beats = [start + k * period for k in range(n)]
    if not downbeats and beats:
        downbeats = beats[::beats_per_bar]
    if len(downbeats) >= 2:
        bar = median(b - a for a, b in itertools.pairwise(downbeats))
    elif len(beats) >= 2:
        bar = median(b - a for a, b in itertools.pairwise(beats)) * beats_per_bar
    else:
        bar = 2.0
    bar = bar if bar > 0 else 2.0
    # Prolonge la grille jusqu'à la fin des accords (temps détectés parfois tronqués).
    if downbeats:
        while downbeats[-1] + bar < t_end - 1e-6:
            downbeats.append(downbeats[-1] + bar)
    if len(beats) >= 2:
        period = median(b - a for a, b in itertools.pairwise(beats))
        while period > 0 and beats[-1] + period < t_end - 1e-6:
            beats.append(beats[-1] + period)
    return Grid(beats, downbeats, meter, bar, has_beats)
