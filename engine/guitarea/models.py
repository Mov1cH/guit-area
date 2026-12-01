"""Gestion des poids de modèles : `python -m guitarea.models [status|download|path]`.

Demucs `htdemucs_6s` (~80 Mo) est stocké dans le cache Torch Hub
(`$TORCH_HOME/hub/checkpoints/`, par défaut `~/.cache/torch/hub/checkpoints/`).
Basic Pitch embarque ses poids dans son paquet : rien à télécharger.
"""

from __future__ import annotations

import argparse
import importlib.util
import sys
from pathlib import Path

DEMUCS_MODEL = "htdemucs_6s"
DEMUCS_SIG = "5c90dfd2"


def _remote_files() -> dict[str, str]:
    """Signature → URL d'après la liste embarquée dans le paquet demucs."""
    from demucs.pretrained import REMOTE_ROOT, _parse_remote_files

    return _parse_remote_files(REMOTE_ROOT / "files.txt")


def demucs_url() -> str:
    return _remote_files()[DEMUCS_SIG]


def checkpoints_dir() -> Path:
    import torch

    return Path(torch.hub.get_dir()) / "checkpoints"


def demucs_weights_path() -> Path:
    return checkpoints_dir() / demucs_url().rsplit("/", 1)[1]


def demucs_installed() -> bool:
    return importlib.util.find_spec("demucs") is not None and importlib.util.find_spec("torch") is not None


def demucs_weights_present() -> bool:
    return demucs_installed() and demucs_weights_path().is_file()


def download_demucs() -> Path:
    """Télécharge (si besoin) et charge une fois le modèle pour vérifier son empreinte."""
    from demucs.pretrained import get_model

    get_model(DEMUCS_MODEL)
    return demucs_weights_path()


OFFLINE_HELP = """\
Téléchargement impossible (hors ligne ou hôte bloqué). Pour installer les poids à la main :
  1. Sur une machine connectée, télécharger : {url}
  2. Copier le fichier tel quel (même nom) dans : {dest}
  3. Vérifier : python -m guitarea.models status
Sans ces poids, Guit Area fonctionne sans séparation de pistes (analyse sur le mix complet)."""


def _status() -> int:
    if not demucs_installed():
        print("Demucs : non installé (pip install -e '.[separation]' ou make install-full).")
    else:
        from .analysis.separation import select_device

        state = "présents" if demucs_weights_present() else "absents (python -m guitarea.models download)"
        print(f"Demucs {DEMUCS_MODEL} : poids {state} — {demucs_weights_path()}")
        print(f"Périphérique de calcul : {select_device()}")
    bp = importlib.util.find_spec("basic_pitch") is not None
    print(f"Basic Pitch : {'installé (poids inclus)' if bp else 'non installé (extra [transcription])'}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m guitarea.models", description=__doc__.splitlines()[0])
    parser.add_argument("action", nargs="?", default="status", choices=("status", "download", "path"))
    args = parser.parse_args(argv)
    if args.action == "status":
        return _status()
    if not demucs_installed():
        print("Demucs n'est pas installé : make install-full (ou pip install -e '.[separation]').", file=sys.stderr)
        return 2
    if args.action == "path":
        print(demucs_weights_path())
        return 0
    print(f"Téléchargement de {DEMUCS_MODEL} depuis {demucs_url()} …")
    try:
        path = download_demucs()
    except Exception as exc:  # noqa: BLE001 - réseau, proxy, empreinte invalide : tout est expliqué
        print(f"Échec : {exc}", file=sys.stderr)
        print(OFFLINE_HELP.format(url=demucs_url(), dest=checkpoints_dir()), file=sys.stderr)
        return 1
    print(f"Poids prêts : {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
