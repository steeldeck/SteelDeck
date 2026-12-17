#!/usr/bin/env bash
# Tape-pB — vozes OFFLINE (Linux/macOS/Docker), sem chave de API:
#   Kokoro-82M (kokoro-onnx): Dora (senhora) e Alex (homem), PT-BR · Piper: Tugão, PT-PT
# Uso: bash setup_vozes.sh [python]   → modelos em alloy-c-backend/kokoro/ e alloy-c-backend/piper/
set -euo pipefail
PY="${1:-python3}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
get() { [ -s "$2" ] || curl -fL --retry 3 -o "$2" "$1"; }
"$PY" -m pip install --upgrade --quiet kokoro-onnx piper-tts
mkdir -p "$ROOT/kokoro" "$ROOT/piper"
KB="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
get "$KB/kokoro-v1.0.int8.onnx" "$ROOT/kokoro/kokoro-v1.0.int8.onnx"
get "$KB/voices-v1.0.bin" "$ROOT/kokoro/voices-v1.0.bin"
PB="https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_PT/tug%C3%A3o/medium/pt_PT-tug%C3%A3o-medium"
get "$PB.onnx" "$ROOT/piper/pt_PT-tugão-medium.onnx"
get "$PB.onnx.json" "$ROOT/piper/pt_PT-tugão-medium.onnx.json"
cd "$ROOT" && "$PY" server.py --check
