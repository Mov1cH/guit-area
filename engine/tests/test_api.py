import time

import pytest
from fastapi.testclient import TestClient

from guitarea import api
from guitarea.jobs import JobManager


@pytest.fixture(scope="module")
def client():
    return TestClient(api.app)


def _post(client, path, consent="true", name=None):
    data = {"personalUseConfirmed": consent} if consent is not None else {}
    with open(path, "rb") as fh:
        return client.post("/api/jobs", files={"file": (name or path.name, fh, "audio/wav")}, data=data)


def _wait(client, job_id, timeout=120):
    end = time.time() + timeout
    while time.time() < end:
        state = client.get(f"/api/jobs/{job_id}").json()
        if state["status"] in ("done", "error", "cancelled"):
            return state
        time.sleep(0.2)
    raise AssertionError("job trop long")


def test_refuses_without_consent(client, song):
    assert _post(client, song[0], consent=None).status_code == 400
    assert _post(client, song[0], consent="false").status_code == 400


def test_refuses_bad_format(client, tmp_path):
    bad = tmp_path / "doc.pdf"
    bad.write_bytes(b"%PDF-1.4 pas de l'audio")
    r = _post(client, bad)
    assert r.status_code == 415 and r.json()["code"] == "unsupported_format"
    drm = tmp_path / "piste.m4p"
    drm.write_bytes(b"\0" * 64)
    assert _post(client, drm).json()["code"] == "drm"


def test_cors(client):
    r = client.options("/api/songs", headers={"Origin": "http://localhost:5173",
                                              "Access-Control-Request-Method": "GET"})
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_full_flow(client, tmp_path, monkeypatch):
    from synth import render

    path = tmp_path / "flow.wav"
    render(path, ["C", "F", "G", "C"], bpm=110, repeats=2, seed=7)
    r = _post(client, path)
    assert r.status_code == 200, r.text
    job_id, song_id = r.json()["jobId"], r.json()["songId"]
    first = client.get(f"/api/jobs/{job_id}").json()
    assert [s["name"] for s in first["steps"]][:3] == ["decode", "separate", "tempo"]
    assert first["etaSec"] is None or first["etaSec"] >= 0
    state = _wait(client, job_id)
    assert state["status"] == "done", state
    assert state["progress"] == 1.0 and all(s["status"] == "done" for s in state["steps"])

    # Même fichier : déjà en cache, job directement terminé.
    again = _post(client, path)
    assert again.json()["songId"] == song_id
    assert client.get(f"/api/jobs/{again.json()['jobId']}").json()["status"] == "done"

    assert any(s["id"] == song_id for s in client.get("/api/songs").json())
    doc = client.get(f"/api/songs/{song_id}").json()
    assert doc["song"]["title"] == "flow"
    stem = client.get(f"/api/songs/{song_id}/stems/other")
    assert stem.status_code == 200 and stem.headers["content-type"] == "audio/ogg"
    assert client.get(f"/api/songs/{song_id}/stems/guitar").status_code == 404

    # SSE : au moins un événement final.
    events = client.get(f"/api/jobs/{job_id}/events").text
    assert events.startswith("data: ") and '"status": "done"' in events

    # PATCH : accord corrigé, userEdited, niveaux régénérés.
    calls = []

    def fake_levels(d):
        calls.append(d["chords"][0]["symbol"])
        return {}, "fake"

    monkeypatch.setattr(api, "build_levels_safe", fake_levels)
    r = client.patch(f"/api/songs/{song_id}/chords", json={"index": 0, "symbol": "Am7"})
    assert r.status_code == 200
    assert r.json()["chords"][0] | {"symbol": "Am7", "userEdited": True} == r.json()["chords"][0]
    assert calls == ["Am7"]
    assert client.get(f"/api/songs/{song_id}").json()["chords"][0]["userEdited"] is True
    assert client.patch(f"/api/songs/{song_id}/chords", json={"index": 0, "symbol": "H#zz"}).status_code == 422
    assert client.patch(f"/api/songs/{song_id}/chords", json={"index": 999, "symbol": "C"}).status_code == 422

    assert client.delete(f"/api/songs/{song_id}").status_code == 204
    assert client.get(f"/api/songs/{song_id}").status_code == 404


def test_unknown_ids(client):
    assert client.get("/api/jobs/nope").status_code == 404
    assert client.get("/api/songs/../../etc").status_code == 404
    assert client.get("/api/songs/" + "0" * 64).status_code == 404


def test_cancel_running_job(tmp_path):
    def slow(path, title=None, progress=None, use_separation=None):
        for i in range(200):
            progress("separate", i / 200)
            time.sleep(0.02)
        return {}

    manager = JobManager(analyzer=slow)
    upload = tmp_path / "x.wav"
    upload.write_bytes(b"0")
    job = manager.submit(upload, "a" * 64, "x", 10.0)
    time.sleep(0.3)
    assert job.status == "running" and job.steps["decode"][0] == "done"
    assert job.to_dict()["etaSec"] is not None
    manager.cancel(job.id)
    time.sleep(0.3)
    assert job.status == "cancelled" and not upload.exists()


def test_cancel_queued_job(tmp_path):
    manager = JobManager(analyzer=lambda *a, **k: time.sleep(0.5))
    a = manager.submit(tmp_path / "a", "a" * 64, "a", 1)
    b = manager.submit(tmp_path / "b", "b" * 64, "b", 1)
    assert manager.cancel(b.id).status == "cancelled"
    time.sleep(0.8)
    assert a.status == "done" and b.status == "cancelled"

