"""Séparation de sources — F-ANA-01.

Backend principal : Demucs `htdemucs_6s` (extra `[separation]`).
Repli sans Demucs : aucun stem séparé, seul `other` = le mix complet ;
l'analyse se fait alors sur le mix (meta.backends.separation = "none").
En mode automatique, Demucs n'est utilisé que si ses poids sont déjà présents
(`python -m guitarea.models download`) : aucun téléchargement caché pendant une analyse.
Périphérique : GUITAREA_DEVICE, sinon cuda > mps (Apple Silicon) > cpu ; repli CPU en cas d'échec.
"""

from __future__ import annotations

import logging
import os
from collections.abc import Callable
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

import numpy as np
import soundfile as sf

log = logging.getLogger(__name__)
DEMUCS_MODEL = "htdemucs_6s"


@dataclass
class SeparationResult:
    stems: dict[str, Path] = field(default_factory=dict)
    backend: str = "none"
    device: str | None = None

    @property
    def separated(self) -> bool:
        return self.backend != "none"


def demucs_available() -> bool:
    """Demucs et torch sont installés (les poids peuvent manquer)."""
    from ..models import demucs_installed

    return demucs_installed()


def separation_ready() -> bool:
    """Demucs installé et poids htdemucs_6s présents en local."""
    from ..models import demucs_weights_present

    try:
        return demucs_weights_present()
    except Exception:  # torch cassé, liste distante illisible…
        log.exception("Vérification des poids Demucs impossible")
        return False


def select_device() -> str:
    """GUITAREA_DEVICE si défini, sinon cuda > mps > cpu."""
    forced = os.environ.get("GUITAREA_DEVICE", "").strip().lower()
    if forced:
        return forced
    import torch

    if torch.cuda.is_available():
        return "cuda"
    mps = getattr(torch.backends, "mps", None)
    if mps is not None and mps.is_available():
        return "mps"
    return "cpu"


@lru_cache(maxsize=1)
def _load_model(name: str):  # pragma: no cover - dépend des poids téléchargés
    from demucs.pretrained import get_model

    model = get_model(name)
    model.eval()
    return model


def _run_demucs(mix_wav: Path, out_dir: Path, progress: Callable[[float], None],
                device: str = "cpu") -> dict[str, Path]:
    os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")  # opérations absentes de MPS → CPU
    import torch
    from demucs.apply import apply_model

    model = _load_model(DEMUCS_MODEL)
    progress(0.1)
    audio, sr = sf.read(str(mix_wav), dtype="float32", always_2d=True)
    if sr != model.samplerate:
        raise RuntimeError(f"fréquence {sr} inattendue (Demucs attend {model.samplerate})")
    wav = torch.from_numpy(audio.T.copy())
    ref = wav.mean(0)
    mean, std = ref.mean(), ref.std() + 1e-8
    with torch.no_grad():
        sources = apply_model(model, ((wav - mean) / std)[None], device=device, split=True,
                              overlap=0.25, progress=False)[0]
    sources = sources.cpu() * std + mean
    progress(0.9)
    out_dir.mkdir(parents=True, exist_ok=True)
    stems = {}
    for name, source in zip(model.sources, sources):
        path = out_dir / f"{name}.wav"
        sf.write(str(path), np.clip(source.numpy().T, -1, 1), sr, subtype="PCM_16")
        stems[name] = path
    return stems


def separate(
    mix_wav: Path,
    out_dir: Path,
    use_separation: bool | None = None,
    progress: Callable[[float], None] = lambda f: None,
) -> SeparationResult:
    """Sépare le mix. `use_separation=None` : auto (Demucs si installé et poids présents)."""
    want = separation_ready() if use_separation is None else use_separation
    if want and not demucs_available():
        log.warning("Séparation demandée mais Demucs n'est pas installé : repli sur le mix.")
    elif want:
        device = select_device()
        for dev in dict.fromkeys([device, "cpu"]):
            try:
                stems = _run_demucs(mix_wav, out_dir, progress, dev)
                return SeparationResult(stems, f"demucs:{DEMUCS_MODEL}", dev)
            except Exception:  # réseau (poids), mémoire, opération non gérée par le GPU…
                log.exception("Échec de Demucs sur %s", dev)
        log.warning("Demucs indisponible : repli sur le mix (python -m guitarea.models status).")
    progress(1.0)
    return SeparationResult({"other": mix_wav}, "none")
