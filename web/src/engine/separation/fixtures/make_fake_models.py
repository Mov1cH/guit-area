"""Génère de faux modèles ONNX minuscules au format d'E/S htdemucs (tests uniquement, sans poids).

    PYTHONPATH=<site-packages avec onnx> python make_fake_models.py

fake-htdemucs.onnx : entrées `mix` [1, 2, T] et `spec` [1, 4, 2048, F] ;
sorties `time_out` [1, S, 2, T] = mix / (2 S) et `spec_out` [1, S, 4, 2048, F] = spec / (2 S).
La somme des S pistes reconstruit donc le mélange si le pré/post-traitement est exact.
"""
from pathlib import Path

import onnx
from onnx import TensorProto, helper

S = 6


def build() -> onnx.ModelProto:
    mix = helper.make_tensor_value_info("mix", TensorProto.FLOAT, [1, 2, "T"])
    spec = helper.make_tensor_value_info("spec", TensorProto.FLOAT, [1, 4, 2048, "F"])
    time_out = helper.make_tensor_value_info("time_out", TensorProto.FLOAT, [1, S, 2, "T"])
    spec_out = helper.make_tensor_value_info("spec_out", TensorProto.FLOAT, [1, S, 4, 2048, "F"])
    consts = [
        helper.make_tensor("axis1", TensorProto.INT64, [1], [1]),
        helper.make_tensor("scale", TensorProto.FLOAT, [], [1.0 / (2 * S)]),
        helper.make_tensor("rep4", TensorProto.INT64, [4], [1, S, 1, 1]),
        helper.make_tensor("rep5", TensorProto.INT64, [5], [1, S, 1, 1, 1]),
    ]
    nodes = [
        helper.make_node("Unsqueeze", ["mix", "axis1"], ["mix_u"]),
        helper.make_node("Tile", ["mix_u", "rep4"], ["mix_t"]),
        helper.make_node("Mul", ["mix_t", "scale"], ["time_out"]),
        helper.make_node("Unsqueeze", ["spec", "axis1"], ["spec_u"]),
        helper.make_node("Tile", ["spec_u", "rep5"], ["spec_t"]),
        helper.make_node("Mul", ["spec_t", "scale"], ["spec_out"]),
    ]
    graph = helper.make_graph(nodes, "fake_htdemucs", [mix, spec], [time_out, spec_out], initializer=consts)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)], producer_name="guitarea-tests")
    model.ir_version = 8
    onnx.checker.check_model(model)
    return model


if __name__ == "__main__":
    out = Path(__file__).with_name("fake-htdemucs.onnx")
    onnx.save(build(), out)
    print(out, out.stat().st_size, "octets")
