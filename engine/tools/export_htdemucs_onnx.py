"""
Exporte HTDemucs (htdemucs_6s par défaut) en ONNX pour la séparation dans le navigateur.

Contrat d'E/S attendu par web/src/engine/separation (voir son README) :
- entrées : signal [1, 2, 343980] et spectre CaC [1, 4, 2048, 336] ;
- sorties : branche temporelle [1, S, 2, 343980] et branche spectrale CaC [1, S, 4, 2048, 336],
  toutes deux dénormalisées (la normalisation interne de HTDemucs est dans le graphe).
Le STFT/iSTFT reste en TypeScript (non exportable depuis PyTorch).

Usage (sur une machine qui a accès à dl.fbaipublicfiles.com) :
    make export-model
    # ou : python engine/tools/export_htdemucs_onnx.py --out models/htdemucs_6s.onnx [--fp16]
    # publication facultative sur Hugging Face (jeton HF_TOKEN en écriture) :
    #   ... --upload <utilisateur>/guit-area-models

Le script vérifie l'export : pistes ONNX (iSTFT fait par Demucs) contre `model(mix)` en PyTorch.
"""
from __future__ import annotations

import argparse
import math
import sys
from fractions import Fraction
from pathlib import Path

import numpy as np
import torch
from torch import nn

SEGMENT_SAMPLES = 343_980  # 7,8 s à 44,1 kHz, longueur d'entraînement de htdemucs


class SplitHTDemucs(nn.Module):
    """HTDemucs.forward sans _spec/_mask/_ispec : copie fidèle du corps de demucs 4.0.1."""

    def __init__(self, model):
        super().__init__()
        self.m = model

    def forward(self, mix: torch.Tensor, mag: torch.Tensor):
        m = self.m
        x = mag
        B, _C, Fq, T = x.shape
        mean = x.mean(dim=(1, 2, 3), keepdim=True)
        std = x.std(dim=(1, 2, 3), keepdim=True)
        x = (x - mean) / (1e-5 + std)

        xt = mix
        meant = xt.mean(dim=(1, 2), keepdim=True)
        stdt = xt.std(dim=(1, 2), keepdim=True)
        xt = (xt - meant) / (1e-5 + stdt)

        saved, saved_t, lengths, lengths_t = [], [], [], []
        for idx, encode in enumerate(m.encoder):
            lengths.append(x.shape[-1])
            inject = None
            if idx < len(m.tencoder):
                lengths_t.append(xt.shape[-1])
                tenc = m.tencoder[idx]
                xt = tenc(xt)
                if not tenc.empty:
                    saved_t.append(xt)
                else:
                    inject = xt
            x = encode(x, inject)
            if idx == 0 and m.freq_emb is not None:
                frs = torch.arange(x.shape[-2], device=x.device)
                emb = m.freq_emb(frs).t()[None, :, :, None].expand_as(x)
                x = x + m.freq_emb_scale * emb
            saved.append(x)

        if m.crosstransformer:
            if m.bottom_channels:
                b, c, f, t = x.shape
                x = x.reshape(b, c, f * t)
                x = m.channel_upsampler(x)
                x = x.reshape(b, -1, f, t)
                xt = m.channel_upsampler_t(xt)
            x, xt = m.crosstransformer(x, xt)
            if m.bottom_channels:
                b, c, f, t = x.shape
                x = x.reshape(b, c, f * t)
                x = m.channel_downsampler(x)
                x = x.reshape(b, -1, f, t)
                xt = m.channel_downsampler_t(xt)

        for idx, decode in enumerate(m.decoder):
            skip = saved.pop(-1)
            x, pre = decode(x, skip, lengths.pop(-1))
            offset = m.depth - len(m.tdecoder)
            if idx >= offset:
                tdec = m.tdecoder[idx - offset]
                length_t = lengths_t.pop(-1)
                if tdec.empty:
                    pre = pre[:, :, 0]
                    xt, _ = tdec(pre, None, length_t)
                else:
                    skip = saved_t.pop(-1)
                    xt, _ = tdec(xt, skip, length_t)

        S = len(m.sources)
        x = x.view(B, S, -1, Fq, T)
        x = x * std[:, None] + mean[:, None]
        length = mix.shape[-1]
        xt = xt.view(B, S, -1, length)
        xt = xt * stdt[:, None] + meant[:, None]
        return xt, x


def load_model(name: str, random: bool):
    if random:
        # Poids aléatoires : vérifie la chaîne d'export sans réseau (pas un vrai modèle).
        from demucs.htdemucs import HTDemucs

        model = HTDemucs(sources=["drums", "bass", "other", "vocals", "guitar", "piano"], segment=Fraction(39, 5))
    else:
        from demucs.pretrained import get_model

        bag = get_model(name)
        model = bag.models[0] if hasattr(bag, "models") else bag
        if hasattr(bag, "models") and len(bag.models) != 1:
            sys.exit(f"{name} est un ensemble de {len(bag.models)} modèles : choisis un modèle simple (htdemucs, htdemucs_6s).")
    model.eval()
    # htdemucs tire un décalage aléatoire de l'encodage de position à CHAQUE appel, même en
    # évaluation (augmentation d'entraînement : t_sin_random_shift). Sortie non déterministe :
    # on le fige à 0, la valeur canonique, avant l'export et la vérification.
    ct = getattr(model, "crosstransformer", None)
    if ct is not None and getattr(ct, "sin_random_shift", 0):
        print(f"sin_random_shift {ct.sin_random_shift} → 0 (sortie déterministe)")
        ct.sin_random_shift = 0
    assert model.cac, "Le contrat suppose un modèle CaC (complex as channels)."
    assert int(model.segment * model.samplerate) == SEGMENT_SAMPLES, "Longueur de segment inattendue."
    return model


def diag_random(model, mix):
    """Repère ce qui rend la sortie non déterministe (mode entraînement, tirages aléatoires)."""
    import random as pyrand

    train = [n for n, mod in model.named_modules() if mod.training]
    print(f"[diag] modules en mode entraînement : {len(train)} {train[:3]}")
    with torch.no_grad():
        a, b = model(mix), model(mix)
    print(f"[diag] model(mix) deux fois : {(a - b).abs().max().item():.2e}")
    used = []

    def state():
        return (torch.random.get_rng_state().sum().item(), pyrand.getstate()[1][:4], np.random.get_state()[2])

    def pre(mod, _inp):
        mod._st = state()

    def post(mod, _inp, _out):
        if mod._st != state():
            used.append(type(mod).__name__)

    hooks = [m.register_forward_pre_hook(pre) for m in model.modules()]
    hooks += [m.register_forward_hook(post) for m in model.modules()]
    with torch.no_grad():
        model(mix)
    for h in hooks:
        h.remove()
    print(f"[diag] modules qui tirent au hasard : {sorted(set(used))}")


def check(model, onnx_path: Path, verbose: bool = False) -> float:
    """Pistes reconstruites depuis l'ONNX contre la sortie PyTorch complète, sur un signal de test."""
    import onnxruntime as ort

    # Un nn.Module neuf est en mode entraînement : l'export restaure ce mode sur tout le
    # modèle (dropout actif). On repasse en évaluation avant de comparer.
    model.eval()
    torch.manual_seed(0)
    t = torch.arange(SEGMENT_SAMPLES) / 44100
    mix = 0.3 * torch.sin(2 * math.pi * 220 * t) + 0.1 * torch.randn(2, SEGMENT_SAMPLES)
    mix = mix[None].float()
    with torch.no_grad():
        ref = model(mix)
        z = model._spec(mix)
        mag = model._magnitude(z)
        pt_time, pt_freq = SplitHTDemucs(model).eval()(mix, mag)
    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    feeds = {i.name: v for i, v in zip(sess.get_inputs(), [mix.numpy(), mag.numpy().astype(np.float32)])}
    xt, xs = sess.run(None, feeds)

    def rel(a, b):
        a, b = torch.as_tensor(a).float(), torch.as_tensor(b).float()
        return (a - b).abs().max().item() / max(b.abs().max().item(), 1e-9)

    with torch.no_grad():
        spec = model._mask(z, torch.from_numpy(xs).float())
        out = model._ispec(spec, SEGMENT_SAMPLES) + torch.from_numpy(xt).float()
        wrap = model._ispec(model._mask(z, pt_freq), SEGMENT_SAMPLES) + pt_time
    if verbose:
        diag_random(model, mix)
        print(f"[diag] ONNX/PyTorch découpé : temps {rel(xt, pt_time):.2e}, spectre {rel(xs, pt_freq):.2e}")
        print(f"[diag] PyTorch découpé / model(mix) : {rel(wrap, ref):.2e}")
        print(f"[diag] amplitude max : model(mix) {ref.abs().max().item():.3f}, entrée {mix.abs().max().item():.3f}")
    return rel(out, ref)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", default="htdemucs_6s")
    ap.add_argument("--out", type=Path, default=Path("models/htdemucs_6s.onnx"))
    ap.add_argument("--opset", type=int, default=17)
    ap.add_argument("--fp16", action="store_true", help="convertit aussi les poids en float16 (fichier deux fois plus léger)")
    ap.add_argument("--random", action="store_true", help="poids aléatoires, pour tester l'export sans réseau")
    ap.add_argument("--upload", metavar="REPO", help="dépôt Hugging Face où publier le fichier (jeton HF_TOKEN)")
    args = ap.parse_args()

    model = load_model(args.model, args.random)
    print(f"Modèle {args.model} : pistes {model.sources}")
    args.out.parent.mkdir(parents=True, exist_ok=True)

    mix = torch.zeros(1, 2, SEGMENT_SAMPLES)
    with torch.no_grad():
        mag = model._magnitude(model._spec(mix))
    print(f"Entrées : signal {tuple(mix.shape)}, spectre {tuple(mag.shape)}")
    torch.onnx.export(
        SplitHTDemucs(model).eval(),
        (mix, mag),
        str(args.out),
        input_names=["mix", "spec"],
        output_names=["time", "freq"],
        opset_version=args.opset,
        do_constant_folding=True,
        dynamo=False,
    )
    err = check(model, args.out, verbose=True)
    print(f"Écart relatif max ONNX / PyTorch : {err:.2e}")
    if err > 1e-3:
        sys.exit("Écart trop grand : l'export ne correspond pas au modèle.")

    final = args.out
    if args.fp16:
        import onnx
        from onnxconverter_common import float16

        half = args.out.with_name(args.out.stem + "_fp16.onnx")
        onnx.save(float16.convert_float_to_float16(onnx.load(str(args.out)), keep_io_types=True), str(half))
        print(f"Version float16 : écart relatif {check(model, half):.2e}")
        final = half

    size_mb = final.stat().st_size / 1e6
    print(f"Fichier : {final} ({size_mb:.0f} Mo)")
    print(f"Ordre des pistes pour VITE_SEPARATION_SOURCES : {','.join(model.sources)}")

    if args.upload:
        from huggingface_hub import HfApi

        api = HfApi()
        api.create_repo(args.upload, repo_type="model", exist_ok=True)
        api.upload_file(path_or_fileobj=str(final), path_in_repo=final.name, repo_id=args.upload)
        print(f"Publié : https://huggingface.co/{args.upload}/resolve/main/{final.name}")
        print(f"VITE_SEPARATION_MODEL_URL=https://huggingface.co/{args.upload}/resolve/main/{final.name}")
        print(f"VITE_SEPARATION_MODEL_SIZE_MB={size_mb:.0f}")


if __name__ == "__main__":
    main()
