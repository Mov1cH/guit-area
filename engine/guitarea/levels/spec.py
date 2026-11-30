"""Grille des niveaux (cadrage §4) sous forme de données."""

from __future__ import annotations

from dataclasses import dataclass

LEVEL_NAMES = ("beginner", "easy", "intermediate", "advanced")

BEGINNER_CHORDS = frozenset({"C", "A", "G", "E", "D", "Am", "Em", "Dm"})
SEVENTH_QUALITIES = frozenset({"7", "m7", "maj7"})
INTERMEDIATE_QUALITIES = frozenset({"", "m", "7", "m7", "maj7", "sus2", "sus4", "7sus4", "add9"})
INTERMEDIATE_FAMILIES = frozenset({"open", "barre-E", "barre-A"})


@dataclass(frozen=True)
class LevelSpec:
    name: str
    qualities: frozenset[str] | None  # qualités admises après réduction (None = toutes)
    cap: int | None                   # plafond de difficulté des formes
    grid: str                         # fusion : "bar" (1/mesure), "half" (2/mesure), "beat", "none"
    tempo_pct: int
    capo_positions: tuple[int, ...]   # capodastres envisagés
    capo_penalty: float               # coût par case de capodastre (départage, « optionnel »)
    keep_bass: bool                   # renversements conservés

    def allows(self, shape: dict) -> bool:
        if self.cap is not None and shape["difficulty"] > self.cap:
            return False
        fam, q = shape["family"], shape["quality"]
        if self.name == "beginner":
            return fam == "open" and shape["name"] in BEGINNER_CHORDS
        if self.name == "easy":
            return fam == "open" and (shape["name"] in BEGINNER_CHORDS or q in SEVENTH_QUALITIES)
        if self.name == "intermediate":
            return fam in INTERMEDIATE_FAMILIES and q in INTERMEDIATE_QUALITIES
        return True


LEVELS: dict[str, LevelSpec] = {
    "beginner": LevelSpec("beginner", frozenset({"", "m"}), 3, "bar", 60, tuple(range(8)), 0.25, False),
    "easy": LevelSpec("easy", frozenset({"", "m"}) | SEVENTH_QUALITIES, 5, "half", 75,
                      tuple(range(8)), 0.5, False),
    "intermediate": LevelSpec("intermediate", INTERMEDIATE_QUALITIES, 7, "beat", 90,
                              tuple(range(8)), 1.5, False),
    # « Capodastre selon l'original » : l'original n'étant pas connu, aucun capo n'est imposé.
    "advanced": LevelSpec("advanced", None, None, "none", 100, (0,), 0.0, True),
}

# Chaîne de réduction : on descend jusqu'à la première qualité admise par le niveau
# (et disponible en forme). maj7/add9 -> majeur, m7 -> mineur, 9/11/13 -> 7 -> majeur,
# dim -> mineur, aug -> majeur.
QUALITY_CHAIN: dict[str, tuple[str, ...]] = {
    "": ("",), "m": ("m",), "5": ("5", ""),
    "6": ("6", ""), "m6": ("m6", "m"),
    "7": ("7", ""), "maj7": ("maj7", ""), "m7": ("m7", "m"), "mmaj7": ("mmaj7", "m"),
    "9": ("9", "7", ""), "maj9": ("maj9", "maj7", ""), "m9": ("m9", "m7", "m"),
    "11": ("11", "9", "7", ""), "m11": ("m11", "m9", "m7", "m"),
    "13": ("13", "9", "7", ""), "maj13": ("maj13", "maj9", "maj7", ""), "m13": ("m13", "m9", "m7", "m"),
    "add9": ("add9", ""), "madd9": ("madd9", "m"),
    "sus2": ("sus2", ""), "sus4": ("sus4", ""), "7sus4": ("7sus4", "7", ""),
    "dim": ("dim", "m"), "dim7": ("dim7", "dim", "m"), "m7b5": ("m7b5", "m7", "m"),
    "aug": ("aug", ""),
}


def reduce_quality(quality: str, spec: LevelSpec) -> str:
    """Qualité réduite selon le niveau (sans tenir compte des formes disponibles)."""
    for q in QUALITY_CHAIN[quality]:
        if spec.qualities is None or q in spec.qualities:
            return q
    return QUALITY_CHAIN[quality][-1]
