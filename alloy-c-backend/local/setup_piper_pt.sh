#!/usr/bin/env bash
# Tape-pB — instala o Piper TTS e a voz PT-PT "tugão" (medium) em Linux/macOS (servidor PC ou Docker).
# Uso: bash setup_piper_pt.sh [python]   → a voz fica em alloy-c-backend/piper/
set -euo pipefail
PY="${1:-python3}"
DIR="$(cd "$(dirname "$0")/.." && pwd)/piper"
BASE="https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_PT/tug%C3%A3o/medium"
NAME="pt_PT-tugão-medium"
"$PY" -m pip install --upgrade --quiet piper-tts
mkdir -p "$DIR"
for ext in .onnx .onnx.json; do
  [ -s "$DIR/$NAME$ext" ] || curl -fL --retry 3 -o "$DIR/$NAME$ext" "$BASE/pt_PT-tug%C3%A3o-medium$ext"
done
echo "Olá. O Tape-pB está pronto." | "$PY" -m piper -m "$DIR/$NAME.onnx" -f /tmp/tape-pb-teste.wav
rm -f /tmp/tape-pb-teste.wav
echo "Piper PT-PT pronto em $DIR"
