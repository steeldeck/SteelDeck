FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Node recente para o yt-dlp resolver os desafios JavaScript do YouTube (o nodejs do apt pode ser antigo)
COPY --from=node:22-bookworm-slim /usr/local/bin/node /usr/local/bin/node

WORKDIR /app

# Muda CACHE_BUST (ex.: a data de hoje) para obrigar o próximo deploy a instalar o yt-dlp mais recente
ARG CACHE_BUST=2026-12-12
RUN pip install --upgrade pip && \
    pip install \
    fastapi \
    "uvicorn[standard]" \
    pydantic \
    playwright \
    edge-tts && \
    pip install -U "yt-dlp[default]" && \
    playwright install chromium --with-deps

COPY . .

# Tape-pB: Piper offline no Render é opcional (o plano gratuito tem pouca RAM). Com WITH_PIPER=1
# instala o piper-tts e a voz PT-PT (~63 MB). Sem ele, TTS_ENGINE=auto usa o edge-tts (online).
ARG WITH_PIPER=0
RUN if [ "$WITH_PIPER" = "1" ]; then bash local/setup_piper_pt.sh python; fi

# Não correr como root
RUN useradd -m app && mkdir -p /tmp/alloy && chown -R app /app /ms-playwright /tmp/alloy
USER app

EXPOSE 10000
CMD ["sh", "-c", "exec uvicorn server:app --host 0.0.0.0 --port ${PORT:-10000}"]
