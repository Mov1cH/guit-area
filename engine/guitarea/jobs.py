"""File de tâches d'analyse en mémoire, traitée par un thread worker — F-ANA-08."""

from __future__ import annotations

import logging
import queue
import threading
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from . import config
from .analysis.arpeggios import basic_pitch_available
from .analysis.separation import demucs_available, separation_ready
from .errors import AnalysisCancelled, GuitAreaError

log = logging.getLogger(__name__)
TERMINAL = ("done", "error", "cancelled")
# Poids relatifs des étapes (somme 1) et coût estimé en secondes par seconde d'audio.
_WEIGHTS_FAST = {"decode": .05, "separate": .02, "tempo": .2, "key": .05, "chords": .3, "rhythm": .15,
                 "arpeggios": .02, "levels": .03, "encode": .18}
_WEIGHTS_DEMUCS = {"decode": .02, "separate": .6, "tempo": .06, "key": .02, "chords": .08, "rhythm": .05,
                   "arpeggios": .1, "levels": .01, "encode": .06}


@dataclass
class Job:
    id: str
    song_hash: str
    upload: Path | None = None
    title: str | None = None
    duration_sec: float = 0.0
    use_separation: bool | None = None
    status: str = "queued"
    error: str | None = None
    steps: dict[str, list[Any]] = field(default_factory=lambda: {n: ["pending", 0.0] for n in config.STEP_NAMES})
    started_at: float | None = None
    cancel_event: threading.Event = field(default_factory=threading.Event)

    def __post_init__(self) -> None:
        heavy = separation_ready() if self.use_separation is None else (self.use_separation and demucs_available())
        self.weights = _WEIGHTS_DEMUCS if heavy else _WEIGHTS_FAST
        # Estimation initiale : ~0,25 s/s d'audio sans Demucs, ~1 s/s avec (CPU).
        self.estimate_sec = self.duration_sec * (1.0 if heavy else 0.25) + (30 if basic_pitch_available() else 3)

    @property
    def progress(self) -> float:
        if self.status == "done":
            return 1.0
        return min(1.0, sum(self.weights[n] * p for n, (_, p) in self.steps.items()))

    def eta_sec(self) -> float | None:
        if self.status in TERMINAL:
            return 0.0 if self.status == "done" else None
        p = self.progress
        if self.started_at is None:
            return round(self.estimate_sec, 1)
        elapsed = time.monotonic() - self.started_at
        if p < 0.05:
            return round(max(self.estimate_sec - elapsed, 1.0), 1)
        return round(elapsed * (1 - p) / p, 1)

    def update_step(self, name: str, fraction: float) -> None:
        names = list(config.STEP_NAMES)
        for prev in names[: names.index(name)]:
            if self.steps[prev][0] != "done":
                self.steps[prev] = ["done", 1.0]
        self.steps[name] = ["done" if fraction >= 1.0 else "running", float(min(max(fraction, 0.0), 1.0))]

    def mark_all_done(self) -> None:
        self.status = "done"
        self.steps = {n: ["done", 1.0] for n in config.STEP_NAMES}

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "status": self.status,
            "progress": round(self.progress, 4),
            "etaSec": self.eta_sec(),
            "songId": self.song_hash,
            "error": self.error,
            "steps": [{"name": n, "status": s, "progress": round(p, 4)} for n, (s, p) in self.steps.items()],
        }


Analyzer = Callable[..., dict]


class JobManager:
    def __init__(self, analyzer: Analyzer | None = None) -> None:
        self._analyzer = analyzer
        self._jobs: dict[str, Job] = {}
        self._queue: queue.Queue[str] = queue.Queue()
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None

    # --- API publique -----------------------------------------------------
    def get(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    def active_for(self, song_hash: str) -> Job | None:
        with self._lock:
            return next((j for j in self._jobs.values()
                         if j.song_hash == song_hash and j.status not in TERMINAL), None)

    def completed(self, song_hash: str) -> Job:
        """Job immédiatement `done` (morceau déjà en cache)."""
        job = Job(id=uuid.uuid4().hex, song_hash=song_hash)
        job.mark_all_done()
        with self._lock:
            self._jobs[job.id] = job
        return job

    def submit(self, upload: Path, song_hash: str, title: str | None, duration_sec: float,
               use_separation: bool | None = None) -> Job:
        job = Job(id=uuid.uuid4().hex, song_hash=song_hash, upload=upload, title=title,
                  duration_sec=duration_sec, use_separation=use_separation)
        with self._lock:
            self._jobs[job.id] = job
        self._queue.put(job.id)
        self._ensure_worker()
        return job

    def cancel(self, job_id: str) -> Job | None:
        job = self._jobs.get(job_id)
        if job and job.status not in TERMINAL:
            job.cancel_event.set()
            if job.status == "queued":
                job.status = "cancelled"
                self._cleanup(job)
        return job

    # --- Worker -----------------------------------------------------------
    def _ensure_worker(self) -> None:
        with self._lock:
            if self._thread is None or not self._thread.is_alive():
                self._thread = threading.Thread(target=self._loop, name="guitarea-worker", daemon=True)
                self._thread.start()

    def _loop(self) -> None:
        while True:
            job = self._jobs.get(self._queue.get())
            if job is not None and job.status == "queued":
                self._run(job)
            self._queue.task_done()

    def _run(self, job: Job) -> None:
        from .pipeline import analyze_file

        analyzer = self._analyzer or analyze_file
        job.status = "running"
        job.started_at = time.monotonic()

        def progress(step: str, fraction: float) -> None:
            if job.cancel_event.is_set():
                raise AnalysisCancelled()
            job.update_step(step, fraction)

        try:
            analyzer(job.upload, title=job.title, progress=progress, use_separation=job.use_separation)
            job.mark_all_done()
        except AnalysisCancelled:
            job.status = "cancelled"
        except GuitAreaError as exc:
            job.status, job.error = "error", exc.message
        except Exception as exc:  # erreur inattendue : remontée au client
            log.exception("Analyse %s en échec", job.id)
            job.status, job.error = "error", f"Erreur d'analyse : {exc}"
        finally:
            if job.status in ("error", "cancelled"):
                for name, (state, p) in job.steps.items():
                    if state == "running":
                        job.steps[name] = ["error" if job.status == "error" else "pending", p]
            self._cleanup(job)

    @staticmethod
    def _cleanup(job: Job) -> None:
        if job.upload is not None:
            job.upload.unlink(missing_ok=True)
