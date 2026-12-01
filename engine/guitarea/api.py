"""API HTTP du moteur (FastAPI) — routes du contrat docs/analysis-schema.md."""

from __future__ import annotations

import asyncio
import json
import re
import threading
import uuid
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse

from . import __version__, cache, config
from .analysis.arpeggios import basic_pitch_available
from .analysis.separation import demucs_available, separation_ready
from .audio import validate_upload
from .errors import GuitAreaError, ImportRefused
from .jobs import TERMINAL, JobManager
from .pipeline import build_levels_safe
from .schema import AnalysisDocument, ChordPatch, JobCreated, JobStatus, SongSummary

CHORD_RE = re.compile(r"^(N|[A-G][#b]?[A-Za-z0-9#b+()°ø]*(/[A-G][#b]?)?)$")
TRUE_VALUES = {"true", "1", "on", "yes"}

app = FastAPI(title="Guit Area — moteur", version=__version__)
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["*"],
                   allow_headers=["*"])
manager = JobManager()
_doc_lock = threading.Lock()


@app.exception_handler(GuitAreaError)
async def _guitarea_error(_: Request, exc: GuitAreaError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})


def _hash_or_404(song_id: str) -> str:
    h = cache.normalize_hash(song_id)
    if h is None or not cache.has_analysis(h):
        raise HTTPException(404, "Morceau introuvable.")
    return h


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "engineVersion": __version__,
            "separation": demucs_available(), "separationReady": separation_ready(),
            "transcription": basic_pitch_available()}


@app.post("/api/jobs", response_model=JobCreated)
def create_job(
    file: UploadFile = File(...),
    personalUseConfirmed: str | None = Form(None),
    title: str | None = Form(None),
) -> JobCreated:
    # F-IMP-02 : déclaration d'usage personnel obligatoire avant toute analyse.
    if (personalUseConfirmed or "").strip().lower() not in TRUE_VALUES:
        raise HTTPException(400, "Confirmez que le fichier est destiné à un usage personnel.")
    uploads = config.data_dir() / "_uploads"
    uploads.mkdir(exist_ok=True)
    name = Path(file.filename or "audio").name
    dest = uploads / f"{uuid.uuid4().hex}{Path(name).suffix.lower()}"
    try:
        size = 0
        with open(dest, "wb") as out:
            while chunk := file.file.read(1 << 20):
                size += len(chunk)
                if size > config.MAX_FILE_BYTES:
                    raise ImportRefused("too_large", "Fichier trop volumineux (100 Mo maximum).", 413)
                out.write(chunk)
        info = validate_upload(dest, name)
        song_hash = cache.file_sha256(dest)
    except BaseException:
        dest.unlink(missing_ok=True)
        raise
    # F-ANA-07 : un fichier déjà analysé (ou en cours) n'est jamais réanalysé.
    existing = manager.active_for(song_hash)
    if cache.has_analysis(song_hash) or existing:
        dest.unlink(missing_ok=True)
        job = existing or manager.completed(song_hash)
    else:
        job = manager.submit(dest, song_hash, (title or Path(name).stem).strip() or "Sans titre",
                             info.duration_sec)
    return JobCreated(jobId=job.id, songId=song_hash)


def _job_or_404(job_id: str):
    job = manager.get(job_id)
    if job is None:
        raise HTTPException(404, "Tâche introuvable.")
    return job


@app.get("/api/jobs/{job_id}", response_model=JobStatus)
def get_job(job_id: str) -> dict[str, Any]:
    return _job_or_404(job_id).to_dict()


@app.get("/api/jobs/{job_id}/events")
async def job_events(job_id: str) -> StreamingResponse:
    job = _job_or_404(job_id)

    async def stream():
        last = None
        while True:
            state = job.to_dict()
            payload = json.dumps(state)
            if payload != last:
                yield f"data: {payload}\n\n"
                last = payload
            if state["status"] in TERMINAL:
                break
            await asyncio.sleep(0.5)

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache"})


@app.delete("/api/jobs/{job_id}", response_model=JobStatus)
def cancel_job(job_id: str) -> dict[str, Any]:
    _job_or_404(job_id)
    return manager.cancel(job_id).to_dict()


@app.get("/api/songs", response_model=list[SongSummary])
def list_songs() -> list[dict[str, Any]]:
    return cache.list_songs()


@app.get("/api/songs/{song_id}")
def get_song(song_id: str) -> dict[str, Any]:
    return cache.load_analysis(_hash_or_404(song_id))


@app.get("/api/songs/{song_id}/stems/{name}")
def get_stem(song_id: str, name: str) -> FileResponse:
    h = _hash_or_404(song_id)
    path = cache.find_stem(h, name) if name in config.STEM_NAMES else None
    if path is None:
        raise HTTPException(404, "Piste introuvable.")
    media = "audio/ogg" if path.suffix == ".ogg" else "audio/wav"
    return FileResponse(path, media_type=media, filename=f"{name}{path.suffix}")


@app.patch("/api/songs/{song_id}/chords")
def patch_chord(song_id: str, patch: ChordPatch) -> dict[str, Any]:
    h = _hash_or_404(song_id)
    symbol = patch.symbol.strip()
    if not CHORD_RE.match(symbol):
        raise HTTPException(422, f"Symbole d'accord invalide : {symbol}")
    with _doc_lock:
        doc = cache.load_analysis(h)
        if patch.index >= len(doc["chords"]):
            raise HTTPException(422, "Index d'accord hors limites.")
        doc["chords"][patch.index].update(symbol=symbol, userEdited=True)
        doc["levels"], doc["meta"]["backends"]["levels"] = build_levels_safe(doc)
        doc = AnalysisDocument.model_validate(doc).model_dump(mode="json")
        cache.save_analysis(h, doc)
    return doc


@app.delete("/api/songs/{song_id}", status_code=204)
def delete_song(song_id: str) -> Response:
    h = _hash_or_404(song_id)
    with _doc_lock:
        cache.delete_song(h)
    return Response(status_code=204)
