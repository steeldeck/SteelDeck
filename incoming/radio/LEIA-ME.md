# Músicas para a Rádio (a integrar)

Ficheiros enviados pelo Leandro para o Claude Code usar na aba Rádio.
Estão fora de `public/` de propósito, para não entrarem no build até serem integrados.

| Ficheiro | Origem (YouTube) | Duração | Bitrate | Tamanho |
|---|---|---|---|---|
| `country-classico-slow-emotional.mp3` | Best Classic Country Music Collection – Slow & Emotional Old Country Songs [2X-s7jz2-ZA] | ~1h21m | ~129 kbps | 79 MB |
| `jazz-noir-just-one-more-drink.mp3` | Just One More Drink — Jazz Noir [7gtIh5dF9Xk] | ~1h30m | ~113 kbps | 77 MB |
| `fallout-50s-gaming-music.mp3` | ☢️ Fallout Inspired – No Copyright 50s Style Gaming Music [wgX-htZSShk] | ~1h05m | ~89 kbps | 44 MB |

Notas para a integração:
- São ficheiros grandes (o GitHub avisa acima de 50 MB). Para servir no GitHub Pages e na cache offline,
  considerar recodificar (p.ex. mono 64 kbps Opus/MP3) ou dividir em faixas antes de os mover para `public/`.
- Seguir `steeldeck-optimizer` (cache offline, limpeza de recursos de áudio).
