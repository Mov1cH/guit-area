"""Banc de mesure : `python -m bench.run [--limit N] [--only-synth] ...` (depuis engine/).

Appelle `guitarea.pipeline.analyze_file` (lot 1) sur le jeu synthétique et, s'il existe, sur le jeu
réel (data/bench/real/), calcule les métriques mir_eval et NF-02, affiche un tableau, écrit un JSON
et compare à `bench/baseline.json`.

Codes de sortie : 0 OK ; 1 régression (> tolérance, 2 points par défaut) ou NF-02 dépassé
(si --max-sec-per-min) ; 2 erreur de configuration (analyseur introuvable, jeu vide).
"""

from __future__ import annotations

import argparse
import importlib
import json
import platform
import sys
import time
from collections.abc import Callable
from pathlib import Path

from bench import DATA_DIR
from bench.metrics import GATED_METRICS, aggregate, score_song
from bench.real import load_real_dataset
from bench.synth import DEFAULT_COUNT, DEFAULT_SEED, generate

BASELINE_PATH = Path(__file__).with_name("baseline.json")
DEFAULT_ANALYZER = "guitarea.pipeline:analyze_file"
TOLERANCE_POINTS = 2.0
NF02_SEC_PER_MIN = 75.0  # NF-02 : titre de 4 min en < 5 min sur CPU 4 cœurs


def load_analyzer(spec: str) -> Callable:
    module, _, func = spec.partition(":")
    return getattr(importlib.import_module(module), func or "analyze_file")


def synth_entries(n: int, seed: int = DEFAULT_SEED, cache: Path | None = None) -> list[dict]:
    entries = []
    for jpath in generate(cache, n, seed):
        ann = json.loads(jpath.read_text())
        entries.append({"id": ann["id"], "audio": jpath.with_name(ann["audio"]), "ann": ann})
    return entries


def _audio_seconds(entry: dict, doc: dict) -> float:
    if entry["ann"].get("durationSec"):
        return float(entry["ann"]["durationSec"])
    dur = (doc.get("song") or {}).get("durationSec")
    if dur:
        return float(dur)
    try:
        import soundfile as sf

        return float(sf.info(str(entry["audio"])).duration)
    except Exception:  # noqa: BLE001 - mp3 non lisible par libsndfile ancien : repli sur les annotations
        return float(entry["ann"]["chords"][-1]["end"]) if entry["ann"]["chords"] else 0.0


def run_suite(entries: list[dict], analyzer: Callable, use_separation: bool | None = None,
              verbose: bool = False) -> dict:
    songs = []
    for entry in entries:
        t0 = time.perf_counter()
        error = None
        try:
            doc = analyzer(str(entry["audio"]), title=entry["id"], use_separation=use_separation)
        except Exception as exc:  # noqa: BLE001 - un plantage compte 0 sur le morceau
            doc, error = {}, f"{type(exc).__name__}: {exc}"
        elapsed = time.perf_counter() - t0
        res = score_song(entry["ann"], doc)
        res.update({"id": entry["id"], "analysis_sec": elapsed, "audio_sec": _audio_seconds(entry, doc)})
        if error:
            res["error"] = error
            for k in ("majmin", "sevenths"):  # pas de crédit pour le silence initial « N »
                res[k] = 0.0 if res.get(k) is not None else None
            print(f"[bench] ÉCHEC {entry['id']} : {error}", file=sys.stderr)
        elif verbose:
            print(f"[bench] {entry['id']}: majmin={_fmt(res.get('majmin'))} beatF={_fmt(res.get('beat_f'))} "
                  f"{elapsed:.1f}s", file=sys.stderr)
        songs.append(res)
    return {"aggregate": aggregate(songs), "songs": songs}


def compare(results: dict, baseline: dict, tolerance: float = TOLERANCE_POINTS) -> list[str]:
    """Régressions : métrique surveillée en baisse de plus de `tolerance` points vs la référence."""
    problems = []
    for suite, base in (baseline.get("suites") or {}).items():
        if suite not in results["suites"]:
            continue
        cur = results["suites"][suite]["aggregate"]
        for m in GATED_METRICS:
            b = base.get(m)
            if b is None:
                continue
            c = cur.get(m)
            if c is None:
                problems.append(f"{suite} {m} : absent (référence {b:.1f})")
            elif b - c > tolerance:
                problems.append(f"{suite} {m} : {c:.1f} < référence {b:.1f} (-{b - c:.1f} pts)")
    return problems


def baseline_from(results: dict, previous: dict | None = None) -> dict:
    out = dict(previous or {})
    out.setdefault("schema", 1)
    out["tolerancePoints"] = TOLERANCE_POINTS
    suites = dict(out.get("suites") or {})
    for name, suite in results["suites"].items():
        agg = suite["aggregate"]
        suites[name] = {m: (round(agg[m], 2) if agg.get(m) is not None else None) for m in GATED_METRICS}
    out["suites"] = suites
    out["engineVersion"] = results.get("engineVersion")
    return out


def _fmt(v, nd=1) -> str:
    return "-" if v is None else f"{v:.{nd}f}"


COLUMNS = [
    ("chords_majmin", "Acc. majmin %"),
    ("chords_sevenths", "Acc. 7e %"),
    ("beat_f", "Temps F %"),
    ("tempo_acc1", "Tempo ±4 %"),
    ("tempo_err_pct", "Err. tempo %"),
    ("key_exact", "Tonalité %"),
    ("key_mirex", "Ton. MIREX %"),
    ("sec_per_audio_min", "s / min audio"),
]


def format_table(results: dict, baseline: dict | None = None) -> str:
    head = ["Suite", "Morceaux", "Échecs"] + [label for _, label in COLUMNS]
    rows = [head]
    for name, suite in results["suites"].items():
        agg = suite["aggregate"]
        rows.append([name, str(agg["songs"]), str(agg["errors"])] + [_fmt(agg.get(k)) for k, _ in COLUMNS])
        base = ((baseline or {}).get("suites") or {}).get(name)
        if base:
            rows.append(["  (référence)", "", ""] + [_fmt(base.get(k)) for k, _ in COLUMNS])
    widths = [max(len(r[i]) for r in rows) for i in range(len(head))]
    lines = ["  ".join(c.ljust(w) for c, w in zip(r, widths)) for r in rows]
    lines.insert(1, "  ".join("-" * w for w in widths))
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="python -m bench.run", description="Banc de mesure Guit Area (mir_eval).")
    p.add_argument("--limit", type=int, default=None, help="nombre de morceaux par jeu (synthétique : les N premiers)")
    src = p.add_mutually_exclusive_group()
    src.add_argument("--only-synth", action="store_true", help="ignorer le jeu réel")
    src.add_argument("--only-real", action="store_true", help="ignorer le jeu synthétique")
    p.add_argument("--analyzer", default=DEFAULT_ANALYZER, help="module:fonction (défaut %(default)s)")
    p.add_argument("--separation", choices=("auto", "on", "off"), default="auto",
                   help="use_separation passé à analyze_file (auto = Demucs si installé)")
    p.add_argument("--seed", type=int, default=DEFAULT_SEED)
    p.add_argument("--synth-cache", type=Path, default=None, help="défaut data/bench/synth/")
    p.add_argument("--real-dir", type=Path, default=None, help="défaut data/bench/real/")
    p.add_argument("--json", type=Path, default=DATA_DIR / "results" / "latest.json", help="résultats détaillés")
    p.add_argument("--baseline", type=Path, default=BASELINE_PATH)
    p.add_argument("--update-baseline", action="store_true", help="réécrit la référence avec ces résultats")
    p.add_argument("--tolerance", type=float, default=TOLERANCE_POINTS, help="points de baisse tolérés")
    p.add_argument("--max-sec-per-min", type=float, default=None,
                   help=f"échoue si le temps d'analyse dépasse ce nombre de s par minute d'audio (NF-02 : {NF02_SEC_PER_MIN:g})")
    p.add_argument("-v", "--verbose", action="store_true")
    a = p.parse_args(argv)

    try:
        analyzer = load_analyzer(a.analyzer)
    except (ImportError, AttributeError) as exc:
        print(f"[bench] analyseur introuvable ({a.analyzer}) : {exc}\n"
              "        Le moteur (lot 1, guitarea.pipeline) est-il intégré et installé (pip install -e engine) ?",
              file=sys.stderr)
        return 2

    use_sep = {"auto": None, "on": True, "off": False}[a.separation]
    suites: dict[str, list[dict]] = {}
    if not a.only_real:
        n = a.limit or DEFAULT_COUNT
        name = f"synth:{n}" + ("" if a.seed == DEFAULT_SEED else f"@{a.seed}")
        suites[name] = synth_entries(n, a.seed, a.synth_cache)
    if not a.only_synth:
        real = load_real_dataset(a.real_dir)
        if a.limit:
            real = real[: a.limit]
        if real:
            suites[f"real:{len(real)}"] = real
    if not suites:
        print("[bench] aucun morceau à évaluer", file=sys.stderr)
        return 2

    try:
        from guitarea import __version__ as engine_version
    except ImportError:
        engine_version = None
    results = {
        "engineVersion": engine_version,
        "analyzer": a.analyzer,
        "separation": a.separation,
        "platform": {"python": platform.python_version(), "machine": platform.machine(), "system": platform.system()},
        "suites": {name: run_suite(entries, analyzer, use_sep, a.verbose) for name, entries in suites.items()},
    }

    baseline_text = a.baseline.read_text().strip() if a.baseline.is_file() or str(a.baseline) == "/dev/null" else ""
    baseline = json.loads(baseline_text) if baseline_text else {}
    print(format_table(results, baseline))

    problems = compare(results, baseline, a.tolerance)
    for name, suite in results["suites"].items():
        spm = suite["aggregate"].get("sec_per_audio_min")
        if spm is not None:
            verdict = "OK" if spm <= NF02_SEC_PER_MIN else "HORS CIBLE"
            print(f"NF-02 {name} : {spm:.1f} s par minute d'audio, soit {4 * spm / 60:.1f} min pour un titre "
                  f"de 4 min ({verdict}, cible < 5 min sur CPU 4 cœurs)")
            if a.max_sec_per_min is not None and spm > a.max_sec_per_min:
                problems.append(f"{name} NF-02 : {spm:.1f} s/min > {a.max_sec_per_min:g}")
    gated = [s for s in results["suites"] if any(v is not None for v in ((baseline.get("suites") or {}).get(s) or {}).values())]
    if not gated:
        print("Aucune référence chiffrée pour ces suites : pas de contrôle de régression "
              "(initialiser avec --update-baseline).")

    results["regressions"] = problems
    a.json.parent.mkdir(parents=True, exist_ok=True)
    a.json.write_text(json.dumps(results, indent=1, ensure_ascii=False))
    print(f"Résultats détaillés : {a.json}")

    if a.update_baseline:
        if str(a.baseline) == "/dev/null":
            print("[bench] --update-baseline impossible avec --baseline /dev/null", file=sys.stderr)
            return 2
        a.baseline.write_text(json.dumps(baseline_from(results, baseline), indent=2, ensure_ascii=False) + "\n")
        print(f"Référence mise à jour : {a.baseline}")
        return 0
    if problems:
        print("RÉGRESSION :\n  " + "\n  ".join(problems), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
