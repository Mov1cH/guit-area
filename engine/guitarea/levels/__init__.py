"""Adaptation pédagogique par niveau (lot 2) : moteur de règles déterministe, sans IA générative.

API publique :
- ``build_levels(doc) -> {"beginner", "easy", "intermediate", "advanced"}`` (Level du contrat) ;
- ``transpose_level(level, semitones, doc=None, level_name=None)`` (F-NIV-05).
"""

from .build import build_level, build_levels, transpose_level
from .theory import Chord, ChordParseError, parse_chord

__all__ = ["Chord", "ChordParseError", "build_level", "build_levels", "parse_chord", "transpose_level"]
