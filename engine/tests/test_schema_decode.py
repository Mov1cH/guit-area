import json
import subprocess
from pathlib import Path

import pytest
import soundfile as sf
from pydantic import ValidationError

from guitarea import config
from guitarea.audio import decode, decode_to_wav, validate_upload
from guitarea.errors import ImportRefused
from guitarea.schema import AnalysisDocument, Rhythm

ROOT = Path(__file__).resolve().parents[2]


def test_fixture_matches_schema():
    doc = json.loads((ROOT / "fixtures" / "analysis.sample.json").read_text())
    AnalysisDocument.model_validate(doc)


def test_rhythm_pattern_length_checked():
    with pytest.raises(ValidationError):
        Rhythm(sectionIndex=0, subdivision=8, pattern="D-DU", accents=[])
    with pytest.raises(ValidationError):
        Rhythm(sectionIndex=0, subdivision=8, pattern="D-DU-UDQ", accents=[])


def test_decode_wav_44k_stereo(song, tmp_path):
    info = validate_upload(song[0])
    assert abs(info.duration_sec - song[1]["duration"]) < 0.1
    out = decode_to_wav(song[0], tmp_path / "mix.wav")
    meta = sf.info(str(out))
    assert (meta.samplerate, meta.channels) == (44100, 2)


@pytest.mark.parametrize("ext,args", [(".flac", ["-c:a", "flac"]), (".ogg", ["-c:a", "libvorbis"]),
                                      (".m4a", ["-c:a", "aac"])])
def test_other_formats_accepted(song, tmp_path, ext, args):
    out = tmp_path / f"x{ext}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(song[0]), "-t", "3", *args, str(out)], check=True)
    assert validate_upload(out).duration_sec == pytest.approx(3.0, abs=0.1)


def test_refuses_drm_extension(tmp_path):
    p = tmp_path / "song.m4p"
    p.write_bytes(b"\0" * 100)
    with pytest.raises(ImportRefused) as exc:
        validate_upload(p)
    assert (exc.value.code, exc.value.status_code) == ("drm", 415)


def test_refuses_encrypted_stream(song, monkeypatch):
    fake = {"format": {"format_name": "mov,mp4,m4a", "duration": "10"},
            "streams": [{"codec_type": "audio", "codec_name": "none", "codec_tag_string": "drms"}]}
    monkeypatch.setattr(decode, "probe", lambda p: fake)
    with pytest.raises(ImportRefused) as exc:
        validate_upload(song[0])
    assert exc.value.code == "drm"


def test_refuses_garbage_and_unknown_extension(tmp_path):
    bad = tmp_path / "notes.txt"
    bad.write_text("pas de l'audio")
    with pytest.raises(ImportRefused) as exc:
        validate_upload(bad)
    assert exc.value.status_code == 415
    fake_mp3 = tmp_path / "fake.mp3"
    fake_mp3.write_text("pas de l'audio non plus")
    with pytest.raises(ImportRefused):
        validate_upload(fake_mp3)


def test_refuses_too_large_and_too_long(song, monkeypatch):
    monkeypatch.setattr(config, "MAX_FILE_BYTES", 1000)
    with pytest.raises(ImportRefused) as exc:
        validate_upload(song[0])
    assert (exc.value.code, exc.value.status_code) == ("too_large", 413)
    monkeypatch.setattr(config, "MAX_FILE_BYTES", 100 * 1024 * 1024)
    monkeypatch.setattr(config, "MAX_DURATION_SEC", 10)
    with pytest.raises(ImportRefused) as exc:
        validate_upload(song[0])
    assert exc.value.code == "too_long"
