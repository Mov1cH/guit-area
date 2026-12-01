.PHONY: dev engine web test test-engine test-web bench install install-full models export-model

PYTHON ?= python3.11
# Index des roues PyTorch hors macOS (CPU par défaut ; ex. https://download.pytorch.org/whl/cu124 pour CUDA).
TORCH_INDEX ?= https://download.pytorch.org/whl/cpu

install:
	cd engine && $(PYTHON) -m venv .venv && .venv/bin/pip install -e ".[dev]"
	cd web && npm ci

# Installation complète : séparation (Demucs + PyTorch) et transcription (Basic Pitch), puis poids.
# macOS : roues PyPI (Metal/MPS sur Apple Silicon) ; Linux/Windows : index $(TORCH_INDEX).
install-full:
	cd engine && $(PYTHON) -m venv .venv && .venv/bin/pip install -U pip
	if [ "$$(uname -s)" = "Darwin" ]; then cd engine && .venv/bin/pip install torch torchaudio; else cd engine && .venv/bin/pip install torch torchaudio --index-url $(TORCH_INDEX); fi
	cd engine && .venv/bin/pip install -e ".[dev,separation,transcription]"
	-$(MAKE) models
	cd web && npm ci
	cd engine && .venv/bin/python -m guitarea.models status

# Télécharge les poids Demucs htdemucs_6s (~80 Mo) dans le cache Torch Hub.
models:
	cd engine && .venv/bin/python -m guitarea.models download

# Exporte htdemucs_6s en ONNX pour la séparation dans le navigateur, le vérifie, et le publie
# sur Hugging Face si HF_REPO est donné (ex. make export-model HF_REPO=moi/guit-area-models ; jeton HF_TOKEN).
# Prérequis : make install-full. Voir engine/tools/export_htdemucs_onnx.py.
export-model:
	cd engine && .venv/bin/pip install -q onnx onnxruntime onnxconverter-common huggingface_hub
	cd engine && .venv/bin/python tools/export_htdemucs_onnx.py --out ../models/htdemucs_6s.onnx $(if $(HF_REPO),--upload $(HF_REPO),)

engine:
	cd engine && .venv/bin/uvicorn guitarea.api:app --reload --port 8000

web:
	cd web && npm run dev

dev:
	docker compose up --build

test: test-engine test-web

test-engine:
	cd engine && .venv/bin/pytest -q

test-web:
	cd web && npm test -- --run

bench:
	cd engine && .venv/bin/python -m bench.run
