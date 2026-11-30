"""Modèles Pydantic v2 du contrat docs/analysis-schema.md (schemaVersion 1)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Confidence = Field(ge=0.0, le=1.0)
StemName = Literal["vocals", "drums", "bass", "guitar", "piano", "other"]
SectionLabel = Literal["intro", "verse", "chorus", "bridge", "outro", "section"]
LevelName = Literal["beginner", "easy", "intermediate", "advanced"]
JobState = Literal["queued", "running", "done", "error", "cancelled"]
StepState = Literal["pending", "running", "done", "skipped", "error"]
StepName = Literal["decode", "separate", "tempo", "key", "chords", "rhythm", "arpeggios", "levels", "encode"]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- Document d'analyse -------------------------------------------------------


class Song(_Model):
    id: str = Field(pattern=r"^sha256:[0-9a-zA-Z]+$")
    title: str
    durationSec: float = Field(ge=0)


class Stem(_Model):
    name: StemName
    url: str


class Tempo(_Model):
    bpm: float = Field(gt=0)
    timeSignature: str = Field(pattern=r"^\d+/\d+$")
    beats: list[float]
    downbeats: list[float]


class Key(_Model):
    tonic: str
    mode: Literal["major", "minor"]
    confidence: float = Confidence


class Section(_Model):
    label: SectionLabel
    start: float
    end: float


class Chord(_Model):
    start: float
    end: float
    symbol: str
    confidence: float = Confidence
    userEdited: bool = False


class _StepPattern(_Model):
    subdivision: int = Field(gt=0)
    pattern: str = Field(pattern=r"^[DUx-]+$")
    accents: list[int] = []

    @model_validator(mode="after")
    def _check_length(self) -> _StepPattern:
        if len(self.pattern) != self.subdivision:
            raise ValueError("pattern doit contenir exactement `subdivision` caractères")
        if any(a < 0 or a >= self.subdivision for a in self.accents):
            raise ValueError("accents hors de la mesure")
        return self


class Rhythm(_StepPattern):
    sectionIndex: int = Field(ge=0)
    # F-ARP-01 (ajout rétrocompatible) : manière de jouer la section ; null si indéterminé.
    style: Literal["strum", "arpeggio"] | None = None


class Arpeggio(_Model):
    sectionIndex: int = Field(ge=0)
    pickingPattern: str
    midiRef: str | None = None


class Barre(_Model):
    fret: int = Field(ge=0)
    fromString: int = Field(ge=1, le=6)
    toString: int = Field(ge=1, le=6)


class Shape(_Model):
    name: str
    frets: list[int] = Field(min_length=6, max_length=6)
    fingers: list[int] = Field(min_length=6, max_length=6)
    barre: Barre | None = None
    difficulty: int


class LevelChord(_Model):
    start: float
    end: float
    symbol: str
    soundingSymbol: str
    sourceSymbol: str
    shape: Shape | None  # None pour `N` (pas d'accord)


class LevelRhythm(_StepPattern):
    sectionIndex: int = Field(ge=0)
    name: str


class ArpeggioNote(_Model):
    step: int = Field(ge=0)
    string: int = Field(ge=1, le=6)
    fret: int = Field(ge=-1)
    finger: str


class LevelArpeggio(_Model):
    sectionIndex: int = Field(ge=0)
    picking: str
    subdivision: int = Field(gt=0)
    notes: list[ArpeggioNote]


class Level(_Model):
    capo: int = Field(ge=0)
    transpose: int = Field(ge=-6, le=6)
    defaultTempoPct: int = Field(gt=0, le=100)
    chords: list[LevelChord]
    rhythm: list[LevelRhythm]
    arpeggios: list[LevelArpeggio]
    # Valeurs connues : very_simplified, no_beat_grid, unparsed_chords, arpeggios_need_doc (liste ouverte).
    warnings: list[str] = []


class Meta(_Model):
    engineVersion: str
    analysisSec: float = Field(ge=0)
    backends: dict[str, str]


class AnalysisDocument(_Model):
    schemaVersion: Literal[1] = 1
    song: Song
    stems: list[Stem]
    tempo: Tempo
    key: Key
    sections: list[Section]
    chords: list[Chord]
    rhythm: list[Rhythm]
    arpeggios: list[Arpeggio]
    levels: dict[LevelName, Level]
    meta: Meta


# --- API / jobs ---------------------------------------------------------------


class JobStep(_Model):
    name: StepName
    status: StepState
    progress: float = Confidence


class JobStatus(_Model):
    id: str
    status: JobState
    progress: float = Confidence
    etaSec: float | None = None
    songId: str | None = None
    error: str | None = None
    steps: list[JobStep]


class JobCreated(_Model):
    jobId: str
    songId: str


class SongSummary(_Model):
    id: str
    title: str
    durationSec: float
    createdAt: str


class ChordPatch(_Model):
    index: int = Field(ge=0)
    symbol: str = Field(min_length=1, max_length=16)
