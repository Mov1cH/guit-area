"""Tests du générateur synthétique et des conversions de labels (lot 4)."""

import hashlib
import itertools
import json

import numpy as np
import pytest

from bench.labels import contract_to_harte, harte_to_contract, key_to_mir_eval
from bench.synth import QUALITY_INTERVALS, SAMPLE_RATE, generate, make_specs, render


def test_specs_are_deterministic_and_prefix_stable():
    full = make_specs(30)
    assert make_specs(30) == full
    assert make_specs(5) == full[:5]  # --limit N garde les N premiers morceaux
    assert make_specs(5, seed=1) != full[:5]


def test_specs_cover_the_required_variety():
    specs = make_specs(30)
    assert len(specs) == 30
    assert all(70 <= s.bpm <= 160 for s in specs)
    assert {s.beats_per_bar for s in specs} == {3, 4}
    assert {s.mode for s in specs} == {"major", "minor"}
    assert len({s.tonic for s in specs}) >= 8
    qualities = {label.split(":")[1] for s in specs for label, _ in s.chords}
    assert qualities == set(QUALITY_INTERVALS)  # maj, min, 7, maj7, min7
    durations = [render(s)[1]["durationSec"] for s in specs]
    assert min(durations) >= 20.0 and max(durations) <= 40.0


def test_render_is_bit_exact_and_annotations_consistent():
    spec = make_specs(2)[1]
    a1, ann = render(spec)
    a2, _ = render(spec)
    assert hashlib.sha256(a1.tobytes()).hexdigest() == hashlib.sha256(a2.tobytes()).hexdigest()
    assert a1.dtype == np.float32 and np.max(np.abs(a1)) <= 1.0
    assert len(a1) == pytest.approx(ann["durationSec"] * SAMPLE_RATE, abs=1)
    chords = ann["chords"]
    assert chords[0]["label"] == "N" and chords[0]["start"] == 0.0
    for prev, cur in itertools.pairwise(chords):
        assert cur["start"] == pytest.approx(prev["end"], abs=1e-5)
    assert chords[-1]["end"] == pytest.approx(ann["durationSec"], abs=1e-5)
    period = np.diff(ann["beats"])
    assert np.allclose(period, 60.0 / ann["bpm"], atol=1e-5)
    meter = int(ann["timeSignature"][0])
    assert ann["downbeats"] == ann["beats"][::meter]


def test_audio_contains_the_annotated_chord():
    """Sur chaque accord du premier morceau, l'énergie spectrale est surtout sur les notes de l'accord."""
    audio, ann = render(make_specs(1)[0])
    shares = []
    for c in ann["chords"][1:5]:
        seg = audio[int(c["start"] * SAMPLE_RATE) : int(c["end"] * SAMPLE_RATE)]
        spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)))) ** 2
        freqs = np.fft.rfftfreq(len(seg), 1 / SAMPLE_RATE)
        band = (freqs > 60) & (freqs < 2000)
        pcs = np.round(12 * np.log2(freqs[band] / 440.0) + 69).astype(int) % 12
        chroma = np.bincount(pcs, weights=spec[band], minlength=12)
        root, quality = c["label"].split(":")
        from bench.labels import pitch_class

        tones = {(pitch_class(root) + iv) % 12 for iv in QUALITY_INTERVALS[quality]}
        shares.append(chroma[list(tones)].sum() / chroma.sum())
    assert min(shares) > 0.6, shares


def test_generate_writes_files_and_uses_cache(tmp_path):
    paths = generate(tmp_path, n=2)
    assert [p.name for p in paths] == ["synth00.json", "synth01.json"]
    for stem in ("synth00", "synth01"):
        for ext in (".wav", ".lab", ".beats", ".json"):
            assert (tmp_path / f"{stem}{ext}").exists()
    lab = (tmp_path / "synth00.lab").read_text().splitlines()
    assert lab[0].split("\t")[2] == "N" and len(lab) == len(json.loads(paths[0].read_text())["chords"])
    mtime = (tmp_path / "synth00.wav").stat().st_mtime_ns
    generate(tmp_path, n=2)
    assert (tmp_path / "synth00.wav").stat().st_mtime_ns == mtime  # pas de re-rendu


@pytest.mark.parametrize(
    "symbol,harte",
    [
        ("C", "C:maj"),
        ("F#m", "F#:min"),
        ("Bb7", "Bb:7"),
        ("Em7", "E:min7"),
        ("Cmaj7", "C:maj7"),
        ("D/F#", "D:maj/3"),
        ("C/G", "C:maj/5"),
        ("Cadd9", "C:maj(9)"),
        ("Bm7b5", "B:hdim7"),
        ("Asus4", "A:sus4"),
        ("N", "N"),
        ("", "N"),
        (None, "N"),
        ("H7", "X"),
        ("Cwhatever", "X"),
    ],
)
def test_contract_to_harte(symbol, harte):
    assert contract_to_harte(symbol) == harte


def test_harte_roundtrip_and_keys():
    for label in ("C:maj", "A:min", "G:7", "F:maj7", "D:min7"):
        assert contract_to_harte(harte_to_contract(label)) == label
    assert key_to_mir_eval("G", "major") == "G major"
    assert key_to_mir_eval("Bb", "minor") == "Bb minor"
    assert key_to_mir_eval(None, "major") == "X"
    assert key_to_mir_eval("G", "dorian") == "X"
