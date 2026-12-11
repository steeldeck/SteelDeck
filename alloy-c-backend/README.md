---
title: Alloy-C
sdk: docker
app_port: 7860
---
# Alloy-C backend
Servidor do conversor Alloy-C da SteelDeck: páginas web → PDF (Chromium) e links diretos de áudio/vídeo → MP3/MP4 (ffmpeg).
Links que não sejam ficheiros diretos de áudio/vídeo dão erro (ver `fetch_media_file` em server.py).
Variável opcional `ALLOWED_ORIGINS` (lista separada por vírgulas) para os sites que podem usar o servidor.
