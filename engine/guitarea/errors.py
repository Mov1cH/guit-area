"""Erreurs métier du moteur, avec code HTTP associé."""

from __future__ import annotations


class GuitAreaError(Exception):
    """Erreur avec un code lisible par l'interface et un statut HTTP."""

    status_code = 400

    def __init__(self, code: str, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        if status_code is not None:
            self.status_code = status_code


class ImportRefused(GuitAreaError):
    """Fichier refusé à l'import (format, DRM, taille, durée)."""


class AnalysisCancelled(Exception):
    """Levée par le callback de progression quand le job est annulé."""
