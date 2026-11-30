# Moteur d'analyse Guit Area — Python 3.11 + FFmpeg.
# Extras optionnels : docker build --build-arg EXTRAS=separation,transcription ./engine
FROM python:3.11-slim

ARG EXTRAS=""
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    GUITAREA_DATA_DIR=/data \
    NUMBA_CACHE_DIR=/tmp/numba

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY pyproject.toml ./
COPY guitarea ./guitarea
# Torch CPU (plus léger) quand la séparation est demandée.
RUN if echo "$EXTRAS" | grep -q separation; then \
        pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu; \
    fi \
    && pip install ".${EXTRAS:+[$EXTRAS]}"

RUN useradd --create-home guitarea && mkdir -p /data && chown guitarea /data
USER guitarea
VOLUME ["/data"]
EXPOSE 8000
CMD ["uvicorn", "guitarea.api:app", "--host", "0.0.0.0", "--port", "8000"]
