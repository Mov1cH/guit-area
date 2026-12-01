"""Pipeline d'analyse complet : decode → separate → tempo → key → chords → rhythm →
arpeggios → levels → encode. Point d'entrée : `analyze_file` (interface entre lots)."""

from __future__ import annotations

import copy
import logging
import shutil
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import librosa
import numpy as np

from . import __version__, cache, config
from .analysis import arpeggios as arp
from .analysis.chords import chord_features, decode, to_contract
from .analysis.common import HOP, beat_boundaries, load_mono, mix_signals, note_names_for_key, sync_features
from .analysis.key import estimate_key
from .analysis.rhythm import detect_onsets, extract_rhythm
from .analysis.sections import segment
from .analysis.separation import separate
from .analysis.style import onset_polyphony, pitch_class_energy, section_styles, styles_from_notes
from .analysis.tempo import bar_boundaries, estimate_beats
from .audio import decode_to_wav, encode_stem, validate_upload
from .schema import AnalysisDocument, Level

log = logging.getLogger(__name__)
Progress = Callable[[str, float], None]
HARMONIC_STEMS = ("bass", "guitar", "piano")


def build_levels_safe(doc: dict[str, Any]) -> tuple[dict[str, Any], str]:
    """Appelle `guitarea.levels.build_levels` (lot 2). Repli `{}` si absent ou en erreur."""
    try:
        from guitarea.levels import build_levels
    except ImportError:
        return {}, "none"
    try:
        levels = build_levels(copy.deepcopy(doc))
        return {name: Level.model_validate(lv).model_dump(mode="json") for name, lv in levels.items()}, "guitarea.levels"
    except Exception:
        log.exception("build_levels a échoué : niveaux vides")
        return {}, "error"


def _apply_styles(rhythm: list[dict], styles: list[str | None]) -> None:
    for entry in rhythm:
        style = styles[entry["sectionIndex"]]
        if style is not None:
            entry["style"] = style


def _normalize(feat: np.ndarray) -> np.ndarray:
    return feat / (np.linalg.norm(feat, axis=0, keepdims=True) + 1e-9)


def analyze_file(
    path: str | Path,
    title: str | None = None,
    progress: Progress | None = None,
    use_separation: bool | None = None,
) -> dict[str, Any]:
    """Analyse `path` et renvoie le document d'analyse (contrat schemaVersion 1).

    Résultat mis en cache par SHA-256 du fichier : un fichier déjà analysé n'est jamais réanalysé.
    `progress(step, fraction)` peut lever une exception pour annuler.
    """
    path = Path(path)
    report: Progress = progress or (lambda step, fraction: None)
    started = time.monotonic()
    report("decode", 0.0)
    info = validate_upload(path)
    song_hash = cache.file_sha256(path)
    cached = cache.load_analysis(song_hash)
    if cached is not None:
        for step in config.STEP_NAMES:
            report(step, 1.0)
        return cached

    folder = cache.song_dir(song_hash)
    work = folder / "work"
    try:
        doc = _analyze(path, info.duration_sec, song_hash, title or path.stem, work, report, use_separation)
        doc["meta"]["analysisSec"] = round(time.monotonic() - started, 2)
        doc = AnalysisDocument.model_validate(doc).model_dump(mode="json")
        cache.save_analysis(song_hash, doc)
        return doc
    finally:
        shutil.rmtree(work, ignore_errors=True)
        if not cache.has_analysis(song_hash):
            shutil.rmtree(folder, ignore_errors=True)


def _analyze(path: Path, duration: float, song_hash: str, title: str, work: Path,
             report: Progress, use_separation: bool | None) -> dict[str, Any]:
    sr = config.ANALYSIS_SR
    mix = decode_to_wav(path, work / "mix.wav")
    report("decode", 1.0)

    report("separate", 0.0)
    sep = separate(mix, work / "stems", use_separation, lambda f: report("separate", f))
    y_mix = load_mono(mix, sr)
    duration = len(y_mix) / sr or duration
    if sep.separated:
        y_rhythm = load_mono(sep.stems["drums"], sr) if "drums" in sep.stems else y_mix
        y_harm = mix_signals([sep.stems[n] for n in HARMONIC_STEMS if n in sep.stems], sr)
        y_guitar = load_mono(sep.stems["guitar"], sr) if "guitar" in sep.stems else y_harm
    else:
        y_harm = librosa.effects.harmonic(y_mix, margin=2.0)
        y_rhythm, y_guitar = y_mix, y_harm
    report("separate", 1.0)

    report("tempo", 0.0)
    grid = estimate_beats(y_rhythm, y_harm, sr, duration, mix)
    report("tempo", 1.0)

    # La tonalité s'appuie sur la grille d'accords décodée (non orthographiée) : on décode ici,
    # puis l'étape « chords » orthographie les symboles selon la tonalité trouvée.
    report("key", 0.0)
    chroma, bass_chroma = chord_features(y_harm, sr)
    rms = librosa.feature.rms(y=y_harm, hop_length=HOP)
    bounds = beat_boundaries(grid.beats, duration)
    segments = decode(sync_features(chroma, bounds, sr), sync_features(rms, bounds, sr, np.mean)[0], bounds,
                      sync_features(bass_chroma, bounds, sr))
    key = estimate_key(chroma, segments)
    report("key", 1.0)

    report("chords", 0.0)
    chords = to_contract(segments, note_names_for_key(key.tonic_pc, key.mode))
    report("chords", 0.5)
    bars = bar_boundaries(grid, duration)
    mfcc = librosa.feature.mfcc(y=y_mix, sr=sr, n_mfcc=13, hop_length=HOP)
    n = min(chroma.shape[1], mfcc.shape[1])
    feats = np.vstack([_normalize(chroma[:, :n]), _normalize(mfcc[1:, :n])])
    sections = segment(sync_features(feats, bars, sr, np.mean), bars,
                       sync_features(rms, bars, sr, np.mean)[0], duration)
    report("chords", 1.0)

    report("rhythm", 0.0)
    onsets = detect_onsets(y_guitar, sr)
    rhythm = extract_rhythm(onsets, grid.beats, grid.downbeats, sections, grid.beats_per_bar)
    report("rhythm", 0.6)
    # F-ARP-01 : grattage ou arpège, d'après le nombre de hauteurs qui montent à chaque attaque.
    polyphony = onset_polyphony(pitch_class_energy(y_guitar, sr), onsets.times, sr)
    _apply_styles(rhythm, section_styles(onsets.times, polyphony, sections))
    report("rhythm", 1.0)

    report("arpeggios", 0.0)
    stems_out = cache.stems_dir(song_hash)
    arpeggios: list[dict] = []
    arp_backend = "none"
    notes: list[arp.Note] = []
    if arp.basic_pitch_available() and "guitar" in sep.stems:
        try:
            notes = arp.transcribe(sep.stems["guitar"], stems_out / "guitar.mid")
            arpeggios = arp.extract_arpeggios(notes, sections, grid.downbeats)
            _apply_styles(rhythm, styles_from_notes(notes, sections))  # plus fiable que l'audio brut
            arp_backend = "basic-pitch"
        except Exception:
            log.exception("Basic Pitch a échoué : pas d'arpèges")
    report("arpeggios", 1.0)

    doc: dict[str, Any] = {
        "schemaVersion": 1,
        "song": {"id": f"sha256:{song_hash}", "title": title, "durationSec": round(duration, 3)},
        "stems": [],
        "tempo": {"bpm": round(grid.bpm, 2), "timeSignature": grid.time_signature,
                  "beats": [round(float(b), 3) for b in grid.beats],
                  "downbeats": [round(float(b), 3) for b in grid.downbeats]},
        "key": {"tonic": key.tonic, "mode": key.mode, "confidence": key.confidence},
        "sections": sections,
        "chords": chords,
        "rhythm": rhythm,
        "arpeggios": arpeggios,
        "levels": {},
        "meta": {"engineVersion": __version__, "analysisSec": 0.0,
                 "backends": {"separation": sep.backend, **({"device": sep.device} if sep.device else {}), "beats": grid.backend, "chords": "librosa-hmm",
                              "arpeggios": arp_backend, "style": "basic-pitch" if notes else "onset-polyphony"}},
    }

    report("levels", 0.0)
    doc["levels"], doc["meta"]["backends"]["levels"] = build_levels_safe(doc)
    report("levels", 1.0)

    report("encode", 0.0)
    present = [n for n in config.STEM_NAMES if n in sep.stems]
    for i, name in enumerate(present):
        encode_stem(sep.stems[name], stems_out, name)
        doc["stems"].append({"name": name, "url": f"/api/songs/{song_hash}/stems/{name}"})
        report("encode", (i + 1) / len(present))
    return doc
