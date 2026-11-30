"""Séparation de sources — F-ANA-01.

Backend principal : Demucs `htdemucs_6s` (extra `[separation]`).
Repli sans Demucs : aucun stem séparé, seul `other` = le mix complet ;
l'analyse se fait alors sur le mix (meta.backends.separation = "none").
"""

from __future__ import annotations

import importlib.util
import logging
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

    @property
    def separated(self) -> bool:
        return self.backend != "none"


def demucs_available() -> bool:
    return importlib.util.find_spec("demucs") is not None and importlib.util.find_spec("torch") is not None


@lru_cache(maxsize=1)
def _load_model(name: str):  # pragma: no cover - dépend des poids téléchargés
    from demucs.pretrained import get_model

    model = get_model(name)
    model.eval()
    return model


def _run_demucs(mix_wav: Path, out_dir: Path, progress: Callable[[float], None]) -> dict[str, Path]:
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
        sources = apply_model(model, ((wav - mean) / std)[None], device="cpu", split=True,
                              overlap=0.25, progress=False)[0]
    sources = sources * std + mean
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
    """Sépare le mix. `use_separation=None` : auto (Demucs si installé)."""
    want = demucs_available() if use_separation is None else use_separation
    if want:
        if not demucs_available():
            log.warning("Séparation demandée mais Demucs n'est pas installé : repli sur le mix.")
        else:
            try:
                return SeparationResult(_run_demucs(mix_wav, out_dir, progress), f"demucs:{DEMUCS_MODEL}")
            except Exception:  # réseau (poids), mémoire… : on continue sur le mix
                log.exception("Échec de Demucs : repli sur le mix.")
    progress(1.0)
    return SeparationResult({"other": mix_wav}, "none")
