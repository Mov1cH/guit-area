"""Métriques du banc (mir_eval). Toutes les valeurs de précision sont en pourcentage (0-100)."""

from __future__ import annotations

import warnings

import mir_eval
import numpy as np

from bench.labels import contract_to_harte, key_to_mir_eval

TEMPO_TOLERANCE = 0.04  # ±4 % (convention MIREX « Acc1 »)


def _intervals(chords: list[dict]) -> tuple[np.ndarray, list[str]]:
    ints = np.array([[float(c["start"]), float(c["end"])] for c in chords], dtype=float).reshape(-1, 2)
    return ints, [c["label"] for c in chords]


def doc_chords_to_harte(doc: dict) -> list[dict]:
    """Accords du document d'analyse (contrat) -> intervalles Harte, triés, sans durée nulle."""
    out = []
    for c in sorted(doc.get("chords") or [], key=lambda c: float(c["start"])):
        start, end = float(c["start"]), float(c["end"])
        if end > start:
            out.append({"start": start, "end": end, "label": contract_to_harte(c.get("symbol"))})
    return out


def chord_scores(ref: list[dict], est: list[dict]) -> dict:
    """Recouvrement pondéré par la durée (CSR) : majmin et sevenths, + durée de référence."""
    ref_int, ref_lab = _intervals(ref)
    t_min, t_max = float(ref_int.min()), float(ref_int.max())
    duration = t_max - t_min
    if not est:
        est = [{"start": t_min, "end": t_max, "label": "N"}]
    est_int, est_lab = _intervals(est)
    est_int, est_lab = mir_eval.util.adjust_intervals(
        est_int, est_lab, t_min, t_max, mir_eval.chord.NO_CHORD, mir_eval.chord.NO_CHORD
    )
    ints, r, e = mir_eval.util.merge_labeled_intervals(ref_int, ref_lab, est_int, est_lab)
    durations = mir_eval.util.intervals_to_durations(ints)
    out = {"duration": duration}
    for name, fn in (("majmin", mir_eval.chord.majmin), ("sevenths", mir_eval.chord.sevenths)):
        comp = fn(r, e)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            # durée effectivement évaluable (le vocabulaire exclut certains accords de référence)
            valid = float(np.sum(durations[comp >= 0]))
            out[name] = 100.0 * mir_eval.chord.weighted_accuracy(comp, durations) if valid > 0 else None
        out[f"{name}_duration"] = valid
    return out


def beat_fmeasure(ref_beats: list[float], est_beats: list[float]) -> float:
    """F-mesure des temps (fenêtre ±70 ms, 5 premières secondes ignorées : convention mir_eval)."""
    ref = mir_eval.beat.trim_beats(np.asarray(ref_beats, dtype=float))
    est = mir_eval.beat.trim_beats(np.asarray(est_beats or [], dtype=float))
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return 100.0 * mir_eval.beat.f_measure(ref, est)


def tempo_scores(ref_bpm: float, est_bpm: float | None) -> dict:
    if not est_bpm or est_bpm <= 0:
        return {"tempo_acc1": 0.0, "tempo_acc2": 0.0, "tempo_err_pct": 100.0}
    rel = abs(est_bpm - ref_bpm) / ref_bpm
    acc1 = rel <= TEMPO_TOLERANCE
    acc2 = any(abs(est_bpm * f - ref_bpm) / ref_bpm <= TEMPO_TOLERANCE for f in (1, 2, 0.5, 3, 1 / 3))
    return {"tempo_acc1": 100.0 * acc1, "tempo_acc2": 100.0 * acc2, "tempo_err_pct": 100.0 * rel}


def key_scores(ref_key: dict, est_key: dict | None) -> dict:
    ref = key_to_mir_eval(ref_key.get("tonic"), ref_key.get("mode"))
    est_key = est_key or {}
    est = key_to_mir_eval(est_key.get("tonic"), est_key.get("mode"))
    if est == "X":
        return {"key_exact": 0.0, "key_mirex": 0.0}
    score = float(mir_eval.key.weighted_score(ref, est))
    return {"key_exact": 100.0 * (score == 1.0), "key_mirex": 100.0 * score}


def score_song(ann: dict, doc: dict) -> dict:
    """Compare un document d'analyse (contrat) aux annotations d'un morceau.

    `ann` : {"chords": [{start,end,label Harte}], "beats"?, "bpm"?, "key"?: {tonic,mode}}.
    Une métrique sans annotation de référence vaut None.
    """
    res: dict = {}
    res.update(chord_scores(ann["chords"], doc_chords_to_harte(doc)))
    tempo = doc.get("tempo") or {}
    res["beat_f"] = beat_fmeasure(ann["beats"], tempo.get("beats") or []) if ann.get("beats") else None
    if ann.get("bpm"):
        res.update(tempo_scores(float(ann["bpm"]), tempo.get("bpm")))
    if ann.get("key"):
        res.update(key_scores(ann["key"], doc.get("key")))
    return res


# Métriques surveillées par la porte de régression (pourcentages, plus haut = mieux).
GATED_METRICS = ("chords_majmin", "chords_sevenths", "beat_f", "tempo_acc1", "key_mirex")


def aggregate(songs: list[dict]) -> dict:
    """Agrège : accords pondérés par la durée (WCSR), le reste en moyenne par morceau."""
    def mean(key):
        vals = [s[key] for s in songs if s.get(key) is not None]
        return float(np.mean(vals)) if vals else None

    def wcsr(name):
        num = sum(s[name] * s[f"{name}_duration"] for s in songs if s.get(name) is not None)
        den = sum(s[f"{name}_duration"] for s in songs if s.get(name) is not None)
        return num / den if den else None

    audio_min = sum(s.get("audio_sec", 0.0) for s in songs) / 60.0
    analysis = sum(s.get("analysis_sec", 0.0) for s in songs)
    return {
        "songs": len(songs),
        "errors": sum(1 for s in songs if s.get("error")),
        "chords_majmin": wcsr("majmin"),
        "chords_sevenths": wcsr("sevenths"),
        "beat_f": mean("beat_f"),
        "tempo_acc1": mean("tempo_acc1"),
        "tempo_acc2": mean("tempo_acc2"),
        "tempo_err_pct": mean("tempo_err_pct"),
        "key_exact": mean("key_exact"),
        "key_mirex": mean("key_mirex"),
        "audio_min": audio_min,
        "analysis_sec": analysis,
        "sec_per_audio_min": analysis / audio_min if audio_min else None,
    }
