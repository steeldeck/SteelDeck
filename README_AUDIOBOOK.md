# Tape-pB — PDF & texto → audiobook (Alloy-C)

Módulo do Alloy-C que transforma texto colado, `.txt`, `.md` e `.pdf` em audiobooks com voz PT-PT.
Abre-se em **Alloy-C → Tape-pB** (`#/alloy?m=tape`).

## Como funciona

| Modo | Onde corre | Voz | Privacidade |
|---|---|---|---|
| **PC local** (principal) | `server.py` no teu PC (túnel HTTPS descoberto pelo Gist) | Piper `pt_PT-tugão-medium` | o texto nunca sai do PC |
| **Render** | servidor por omissão (`steeldeck.onrender.com`) | edge-tts (Raquel/Duarte) ou Piper se instalado | edge-tts envia o texto para a Microsoft (a app avisa) |
| **Browser** | só o aparelho | voz do sistema (Web Speech, `pt-PT`) | 100% offline |

Em **AUTO** (menu ≡ → Motor de voz) a app tenta PC → Render → aparelho, conforme a voz escolhida no botão **VOZ PT-PT**
(Tugão = Piper; Raquel/Duarte = edge-tts). Sem servidor ou sem rede, cai sozinha no modo browser.

- **PDF**: lido no aparelho com o `pdf.js` já incluído na app (sem CDN). Limpeza: hifenização de fim de linha,
  quebras de linha, espaços, cabeçalhos/rodapés repetidos, números de página soltos; abreviaturas (`Dr.`, `Sr.`, `pág.`, `n.º`, `ex.`…).
  PDF digitalizado (sem texto) → aviso claro. Limites no site: `MAX_PDF_MB = 40`, `MAX_PAGES = 800` (`src/tape/textPrep.js`).
- **Capítulos**: pelos marcadores (índice) do PDF; senão por títulos (`Capítulo`, `Parte`, `Secção`, linhas em maiúsculas);
  senão blocos de ~2500 palavras.
- **Servidor**: sintetiza bloco a bloco (2500 caracteres), mostra `Síntese capítulo X/Y → A juntar áudio → Pronto`, pode ser cancelado.
  Saída: **MODO BUNKER** MP3 mono 64 kbps · **QUALIDADE** 128 kbps · **M4B** com capítulos e título (ffmpeg).
  Sem ffmpeg: WAV (Piper) ou MP3 colado (edge-tts). O manifesto dos capítulos vem em `/status/{id}` (`manifest`).
- **Audioteca**: áudio, capítulos e posição de leitura guardados no IndexedDB do aparelho (ouve-se offline depois de fechar).
  O Service Worker da PWA já guarda a interface, o `pdf.js` e a arte.

## (a) PC 100% offline

1. Instalação normal do servidor de casa (`alloy-c-backend/local/LEIA-ME.md` → `INSTALAR.bat`). O instalador agora também corre
   `setup_piper_pt.ps1`: instala o `piper-tts` e descarrega a voz para `alloy-c-backend/piper/` (~63 MB, uma vez).
2. Só o Piper (sem reinstalar tudo): `powershell -ExecutionPolicy Bypass -File alloy-c-backend\local\setup_piper_pt.ps1`
   (Linux/macOS: `bash alloy-c-backend/local/setup_piper_pt.sh`).
3. Confirmar: abre `https://<o-teu-túnel>/tts/health` → `"piper": true` e `"voices": ["tugao", …]`.
4. Para não ter nada online no PC, define `TTS_ENGINE=piper` (desliga o edge-tts).

Voz oficial: `rhasspy/piper-voices` → `pt/pt_PT/tugão/medium/pt_PT-tugão-medium.onnx` (+ `.onnx.json`).

## (b) Render.com

- O `Dockerfile` instala o `edge-tts`. Variáveis no painel do Render (ver `alloy-c-backend/.env.example`):
  `TTS_ENGINE` (`auto` por omissão → edge-tts), `API_TOKEN` (opcional), `TTS_MAX_CHARS`, `JOB_TTL_MINUTES`, `TTS_MAX_SECONDS`.
- Piper no Render (mais RAM e build maior): build arg `WITH_PIPER=1`.
- O disco do Render é efémero: os audiobooks prontos ficam lá só `JOB_TTL_MINUTES` (a app descarrega-os logo para o aparelho).
- Site em HTTPS → o PC tem de ser HTTPS também (o túnel Cloudflare do `start_alloy.py` já trata disso; `http://localhost` só no próprio PC).
- Token opcional: menu ≡ (dentro do Tape-pB) → **Token do servidor de voz**.

## (c) Testar offline no browser

1. Abre o Tape-pB uma vez com rede (a PWA guarda tudo).
2. Desliga a rede (ou menu ≡ → Motor de voz → **Só o aparelho**).
3. Cola texto → **CONVERTER PARA ÁUDIO** → fica na Audioteca como "voz do aparelho" e lê com a voz do sistema
   (Android: instala a voz Português (Portugal) nas definições de Texto para voz).
4. Gancho opcional para exportar `.wav` no browser (Piper WASM): não incluído para não pesar o arranque; ponto de entrada
   previsto em `src/tape/tapeStore.js` (`convert`, ramo `browser`), carregado com `import()` só quando pedido.

## Arte e animações

Arte em `public/alloy/tapepb/` (recortes das imagens de referência):

| Ficheiro | O quê |
|---|---|
| `tp-head.webp` | placa com os dois mascotes (lâmpadas saem do mascote do livro, notas do da walkman) |
| `tp-ctrl.webp`, `tp-rec.webp`, `tp-conv.webp`, `tp-lib.webp` | painéis (texto fixo apagado; a app escreve por cima) |
| `tp-reel-l.webp`, `tp-reel-r.webp` | **bobinas** recortadas em círculo, eixo ao centro — substituir aqui pelas finais |
| `tp-knob-*.webp`, `tp-toggle.webp` | botões rotativos e botão dos interruptores |

Todas as animações seguem um só estado (`isPlaying` em `src/tape/tapeStore.js`): bobinas rodam com a velocidade (0.75x–2.0x) e
param sem salto; lâmpadas (máx. 7) e notas (máx. 12) só nascem a tocar e com a página visível; onda CRT, VU e contador usam um
`AnalyserNode` (na voz do aparelho simulam movimento). `prefers-reduced-motion` desliga partículas e rotação (`src/tape/TapeFx.jsx`).

## Plano de testes (feito)

- Texto curto colado → pré-escuta (Piper) e conversão MP3 64k mono.
- PDF de 3 páginas com índice → 3 capítulos com os títulos do índice; cabeçalho/rodapé removidos.
- PDF digitalizado → aviso "precisa de OCR".
- Cancelar a meio (`Síntese capítulo 1/3`) → "Conversão cancelada" e tarefa apagada no servidor.
- Sem rede → cai no browser e guarda na Audioteca.
- M4B: 2 capítulos com marcadores (`ffprobe -show_chapters`).
- Animações: PLAY → bobinas a rodar + lâmpadas + notas + onda/VU; PAUSE → param; velocidade 1.25x roda mais depressa.
- Por testar com rede real: voz edge-tts (Raquel/Duarte) no Render.
