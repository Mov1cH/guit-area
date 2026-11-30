"""F-ANA-05 : segmentation et étiquetage des sections."""

import numpy as np
import pytest

from guitarea.analysis.sections import boundaries, label_spans, segment

# intro, couplet, refrain, couplet, refrain, pont, refrain, outro
STRUCTURE = [("intro", 4, 0.3), ("verse", 8, 0.5), ("chorus", 8, 1.0), ("verse", 8, 0.5), ("chorus", 8, 1.0),
             ("bridge", 4, 0.7), ("chorus", 8, 1.0), ("outro", 4, 0.3)]


def _features(structure, seed=0, noise=0.05):
    rng = np.random.default_rng(seed)
    proto = {name: rng.random(24) for name, _, _ in structure}
    cols, energy = [], []
    for name, bars, level in structure:
        for _ in range(bars):
            cols.append(proto[name] + noise * rng.random(24))
            energy.append(level * (1 + 0.02 * rng.standard_normal()))
    return np.array(cols).T, np.array(energy)


def test_boundaries_on_feature_matrix():
    feats, energy = _features(STRUCTURE)
    starts = np.cumsum([0] + [b for _, b, _ in STRUCTURE])[:-1].tolist()
    assert boundaries(feats, 20 * np.log10(energy)) == starts


def test_segment_labels_pop_structure():
    feats, energy = _features(STRUCTURE)
    bar_bounds = np.arange(feats.shape[1] + 1) * 2.0
    sections = segment(feats, bar_bounds, energy, float(bar_bounds[-1]))
    assert [s["label"] for s in sections] == [name for name, _, _ in STRUCTURE]
    assert sections[2]["start"] == 24.0 and sections[-1]["end"] == bar_bounds[-1]


@pytest.mark.parametrize("groups,energies,expected", [
    # refrain = le plus répété ET le plus fort ; couplet = l'autre répété le plus tôt
    ([0, 1, 2, 1, 2, 5, 2, 7], [.2, .5, 1, .5, 1, .6, 1, .2],
     ["intro", "verse", "chorus", "verse", "chorus", "bridge", "chorus", "outro"]),
    # à répétitions égales, l'énergie départage
    ([0, 1, 0, 1], [.9, .4, .9, .4], ["chorus", "verse", "chorus", "verse"]),
    # bloc unique avant le premier refrain = section (pré-refrain), pas pont
    ([0, 1, 2, 3, 1, 3], [.4, .5, .7, 1, .5, 1], ["intro", "verse", "section", "chorus", "verse", "chorus"]),
    # aucune répétition : intro / section / outro
    ([0, 1, 2], [.3, .8, .3], ["intro", "section", "outro"]),
    ([0], [1.0], ["section"]),
])
def test_label_spans(groups, energies, expected):
    assert label_spans(groups, energies) == expected


def test_short_song_single_section():
    feats, energy = _features([("verse", 6, 0.5)])
    assert segment(feats, np.arange(7) * 2.0, energy, 12.0) == [{"label": "section", "start": 0.0, "end": 12.0}]


def test_sections_on_synthetic_audio(tmp_path):
    from synth import render

    from guitarea.pipeline import analyze_file

    parts = [(["Em", "D"], 2, 0.35), (["Am", "F", "C", "G"], 2, 0.55), (["F", "G", "C", "C"], 2, 1.0),
             (["Am", "F", "C", "G"], 2, 0.55), (["F", "G", "C", "C"], 2, 1.0), (["Dm", "Bb", "Dm", "E"], 1, 0.7),
             (["F", "G", "C", "C"], 2, 1.0), (["F", "Em"], 2, 0.35)]
    path = tmp_path / "structure.wav"
    render(path, [], parts=parts, seed=2)
    doc = analyze_file(path, use_separation=False)
    labels = [s["label"] for s in doc["sections"]]
    assert labels == ["intro", "verse", "chorus", "verse", "chorus", "bridge", "chorus", "outro"]
    bar = 2.0
    assert [round(s["start"] / bar) for s in doc["sections"]] == [0, 4, 12, 20, 28, 36, 40, 48]
