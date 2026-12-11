# Alloy-C backend: FastAPI + ffmpeg + Chromium headless (Playwright). Porta 7860 (Hugging Face Spaces); Render usa $PORT.
FROM FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && python -m playwright install --with-deps chromium
COPY server.py .
RUN useradd -m app && mkdir -p /tmp/alloy && chown app /tmp/alloy
USER app
ENV PORT=7860
EXPOSE 7860
CMD ["sh", "-c", "uvicorn server:app --host 0.0.0.0 --port ${PORT}"]
