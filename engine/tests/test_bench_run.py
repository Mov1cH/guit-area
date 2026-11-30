"""Tests du banc : métriques sur analyseurs factices, porte de régression, CLI, jeu réel (lot 4)."""

import copy
import json

import numpy as np
import pytest
import soundfile as sf

from bench import run as bench_run
from bench.fake import perfect_analyzer
from bench.labels import KEY_NAMES, pitch_class
from bench.metrics import GATED_METRICS
from bench.real import load_real_dataset


@pytest.fixture(scope="module")
def entries(tmp_path_factory):
    return bench_run.synth_entries(3, cache=tmp_path_factory.mktemp("synth"))


def _transpose(sym: str) -> str:
    root = sym[:2] if len(sym) > 1 and sym[1] in "#b" else sym[:1]
    return KEY_NAMES[(pitch_class(root) + 1) % 12] + sym[len(root):]


def degraded_analyzer(path, **kw):
    """Accords transposés d'un demi-ton, tempo doublé, temps décalés d'une demi-période, tonalité relative."""
    doc = copy.deepcopy(perfect_analyzer(path, **kw))
    for c in doc["chords"]:
        c["symbol"] = _transpose(c["symbol"])
    bpm = doc["tempo"]["bpm"]
    doc["tempo"]["beats"] = [b + 30.0 / bpm for b in doc["tempo"]["beats"]]
    doc["tempo"]["bpm"] = 2 * bpm
    return doc


def crashing_analyzer(path, **kw):
    raise RuntimeError("boum")


def test_perfect_analyzer_scores_100(entries):
    res = bench_run.run_suite(entries, perfect_analyzer)
    agg = res["aggregate"]
    assert agg["songs"] == 3 and agg["errors"] == 0
    for m in GATED_METRICS + ("key_exact", "tempo_acc2"):
        assert agg[m] == pytest.approx(100.0), m
    assert agg["tempo_err_pct"] == pytest.approx(0.0)
    assert agg["audio_min"] > 1.0  # 3 morceaux de 20-40 s
    assert agg["sec_per_audio_min"] is not None


def test_degraded_analyzer_is_penalised(entries):
    agg = bench_run.run_suite(entries, degraded_analyzer)["aggregate"]
    assert agg["chords_majmin"] < 5.0
    assert agg["chords_sevenths"] < 5.0
    assert agg["beat_f"] < 5.0
    assert agg["tempo_acc1"] == 0.0 and agg["tempo_acc2"] == 100.0
    assert agg["key_mirex"] == pytest.approx(100.0)  # tonalité inchangée


def test_crash_counts_as_zero(entries):
    res = bench_run.run_suite(entries[:1], crashing_analyzer)
    agg = res["aggregate"]
    assert agg["errors"] == 1
    assert "RuntimeError" in res["songs"][0]["error"]
    for m in GATED_METRICS:
        assert agg[m] == 0.0, m


def _results(**metrics):
    agg = {m: 90.0 for m in GATED_METRICS}
    agg.update(metrics)
    return {"suites": {"synth:10": {"aggregate": agg, "songs": []}}}


def test_compare_detects_drop_over_two_points():
    base = {"suites": {"synth:10": {m: 90.0 for m in GATED_METRICS}}}
    assert bench_run.compare(_results(), base) == []
    assert bench_run.compare(_results(chords_majmin=88.5), base) == []  # -1.5 pt toléré
    problems = bench_run.compare(_results(chords_majmin=87.9, beat_f=95.0), base)
    assert len(problems) == 1 and "chords_majmin" in problems[0]
    assert bench_run.compare(_results(key_mirex=None), base)[0].startswith("synth:10 key_mirex : absent")


def test_compare_ignores_null_and_unknown_suites():
    base = {"suites": {"synth:10": {m: None for m in GATED_METRICS}, "synth:30": {"beat_f": 99.0}}}
    assert bench_run.compare(_results(chords_majmin=0.0), base) == []


def test_cli_perfect_then_regression(tmp_path, monkeypatch, capsys):
    cache, out, baseline = tmp_path / "c", tmp_path / "r.json", tmp_path / "b.json"
    common = ["--only-synth", "--limit", "2", "--synth-cache", str(cache), "--json", str(out),
              "--baseline", str(baseline)]
    # 1) référence initialisée avec l'analyseur parfait
    assert bench_run.main(common + ["--analyzer", "bench.fake:perfect_analyzer", "--update-baseline"]) == 0
    stored = json.loads(baseline.read_text())["suites"]["synth:2"]
    assert all(stored[m] == 100.0 for m in GATED_METRICS)
    # 2) même analyseur : pas de régression
    assert bench_run.main(common + ["--analyzer", "bench.fake:perfect_analyzer"]) == 0
    table = capsys.readouterr().out
    assert "synth:2" in table and "100.0" in table and "NF-02" in table
    assert json.loads(out.read_text())["regressions"] == []
    # 3) analyseur dégradé : régression -> code 1
    monkeypatch.setattr(bench_run, "load_analyzer", lambda spec: degraded_analyzer)
    assert bench_run.main(common) == 1
    assert len(json.loads(out.read_text())["regressions"]) >= 3


def test_cli_nf02_budget(tmp_path):
    args = ["--only-synth", "--limit", "1", "--synth-cache", str(tmp_path / "c"), "--json", str(tmp_path / "r.json"),
            "--baseline", str(tmp_path / "none.json"), "--analyzer", "bench.fake:perfect_analyzer"]
    assert bench_run.main(args + ["--max-sec-per-min", "1000"]) == 0
    assert bench_run.main(args + ["--max-sec-per-min", "-1"]) == 1


def test_cli_missing_analyzer_exits_2(tmp_path):
    assert bench_run.main(["--only-synth", "--limit", "1", "--analyzer", "guitarea.nexistepas:analyze_file",
                           "--synth-cache", str(tmp_path)]) == 2


def test_committed_baseline_is_valid():
    base = json.loads(bench_run.BASELINE_PATH.read_text())
    assert base["tolerancePoints"] == 2.0
    for suite in base["suites"].values():
        assert set(suite) <= set(GATED_METRICS)


def test_real_dataset_loader(tmp_path):
    sr = 8000
    sf.write(tmp_path / "song.wav", np.zeros(sr * 2, dtype=np.float32), sr)
    sf.write(tmp_path / "nolab.wav", np.zeros(sr, dtype=np.float32), sr)
    (tmp_path / "song.lab").write_text("0.0 0.5 N\n0.5 1.5 E:min\n1.5 2.0 C:weird\n")
    (tmp_path / "song.beats").write_text("0.5 1\n1.0 2\n1.5 3\n2.0 4\n")
    (tmp_path / "song.key.lab").write_text("0.0 0.5 Silence\n0.5 2.0 Key E:minor\n")
    entries = load_real_dataset(tmp_path)
    assert [e["id"] for e in entries] == ["real:song"]
    ann = entries[0]["ann"]
    assert [c["label"] for c in ann["chords"]] == ["N", "E:min", "X"]
    assert ann["bpm"] == pytest.approx(120.0)
    assert ann["key"] == {"tonic": "E", "mode": "minor"}
    assert load_real_dataset(tmp_path / "absent") == []
