# Tape-pB — PDF & texto → audiobook (Alloy-C)

Módulo do Alloy-C que transforma texto colado, `.txt`, `.md` e `.pdf` em audiobooks com voz PT-PT.
Abre-se em **Alloy-C → Tape-pB** (`#/alloy?m=tape`).

## Como funciona

### Vozes (todas sem chave de API)

| Botão VOZ | Voz real | Motor | Sotaque | Onde | Licença |
|---|---|---|---|---|---|
| **Dora** | Dora (`pf_dora`) | Kokoro-82M via `kokoro-onnx` | PT-BR | offline (PC) | Apache-2.0 (modelo) · MIT (kokoro-onnx) |
| **Alex** | Alex (`pm_alex`) | Kokoro-82M via `kokoro-onnx` | PT-BR | offline (PC) | idem |
| **Raquel** | Raquel (`pt-PT-RaquelNeural`) | edge-tts | PT-PT | **online** (texto vai para a Microsoft) | serviço Microsoft |
| **Duarte** | Duarte (`pt-PT-DuarteNeural`) | edge-tts | PT-PT | **online** | serviço Microsoft |
| **Tugão** | `pt_PT-tugão-medium` | Piper | PT-PT | offline (PC) | MIT (piper-voices: ver cartão do modelo) |

- Não existe voz offline gratuita de senhora **e** de homem em PT-PT: o Kokoro só tem português do Brasil e o Piper PT-PT só tem
  a voz Tugão (o modelo não indica o género). Nada foi alterado artificialmente (sem mudança de tom para "fingir" outro género).
- Vozes verificadas e mapeadas em `alloy-c-backend/voices.json`. Diagnóstico: `python server.py --check` ou `GET /tts/check`.
- **Sotaque** (menu ≡ → Sotaque das vozes): *Offline primeiro* (Dora/Alex) ou *PT-PT primeiro* (Raquel/Duarte, online).
  O título do botão (VOZ PT-BR / VOZ PT-PT) e os nomes das vozes acompanham esta escolha.
  Também se escolhe no painel **Tipo de Narrador** do gravador (é a mesma definição).

### Motores e ordem (modo AUTO)

| Modo | Onde corre | Privacidade |
|---|---|---|
| **PC local** (principal) | `server.py` no teu PC (túnel HTTPS descoberto pelo Gist) | Kokoro/Piper: o texto nunca sai do PC |
| **Render** | servidor por omissão (`steeldeck.onrender.com`) | edge-tts envia o texto para a Microsoft (a app avisa) |
| **Browser** | só o aparelho: voz do sistema (Web Speech, escolhe senhora/homem se o aparelho tiver) | 100% offline |

Para cada papel (senhora/homem) a app tenta as vozes pela ordem do sotaque escolhido e, para cada uma, PC → Render.
Sem servidor ou sem rede, cai sozinha no modo browser.

### Narração natural
- Texto: abreviaturas (`Dr.`, `pág.`, `n.º`, `ex.`…), `%`, `€`, `&`, horas (`14h30`), numeração romana nos títulos,
  pontuação repetida (`!!!` → `!`, `.....` → `…`); a pontuação normal fica (guia a entoação).
- Marcações `[voz:…]` e `[pausa:…]` são sempre retiradas (nunca são lidas). (Pausa explícita como silêncio: por fazer.)
- Áudio: título do capítulo lido + 1,1 s; pausa entre parágrafos (`TTS_PAUSE_PARAGRAPH`, 0,65 s) e entre capítulos
  (`TTS_PAUSE_CHAPTER`, 2 s); micro-fades de 18 ms nas junções; volume uniforme (`loudnorm` −18 LUFS); ritmo 0,95.
- **Amostra**: botão *AMOSTRA: OUVIR SENHORA E HOMEM* — a mesma frase (vírgulas, pergunta, exclamação, reticências,
  diálogo, horas) nas duas vozes.
- A expressividade depende do modelo: o Kokoro lê de forma clara e agradável; não tem sussurros nem dramatismo forte.

### A tocar com o ecrã desligado
Como a Música e o Rádio: o audiobook continua a tocar fora do Tape-pB e com o ecrã bloqueado (controlos do sistema:
play/pausa, −15 s/+30 s, capítulo anterior/seguinte). O Painel mostra **Tape-pB on - <nome>** e um toque faz play/pausa.
(A voz do aparelho — modo browser — pode parar com o ecrã desligado em alguns telemóveis; os audiobooks em MP3/M4B não.)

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
   `setup_vozes.ps1`: instala `kokoro-onnx` + `piper-tts` e descarrega os modelos para `alloy-c-backend/kokoro/` (~115 MB)
   e `alloy-c-backend/piper/` (~63 MB), uma vez. No fim mostra o diagnóstico (vozes de senhora/homem encontradas).
2. Só as vozes (sem reinstalar tudo): `powershell -ExecutionPolicy Bypass -File alloy-c-backend\local\setup_vozes.ps1`
   (Linux/macOS: `bash alloy-c-backend/local/setup_vozes.sh`).
3. Confirmar: `https://<o-teu-túnel>/tts/check` → `"female": ["dora", …]`, `"male": ["alex", …]`.
4. Para não ter nada online no PC, define `TTS_ENGINE=kokoro` (só Dora/Alex) ou deixa `auto` e usa *Offline primeiro*.
5. CPU: o Kokoro (modelo int8, ~300 MB de RAM) faz ~8 s de áudio em ~3 s num CPU de 4 núcleos.

Voz oficial: `rhasspy/piper-voices` → `pt/pt_PT/tugão/medium/pt_PT-tugão-medium.onnx` (+ `.onnx.json`).

## (b) Render.com

- O `Dockerfile` instala o `edge-tts`. Variáveis no painel do Render (ver `alloy-c-backend/.env.example`):
  `TTS_ENGINE` (`auto` por omissão → edge-tts), `API_TOKEN` (opcional), `TTS_MAX_CHARS`, `JOB_TTL_MINUTES`, `TTS_MAX_SECONDS`.
- Vozes offline no Render (mais RAM e build maior): build arg `WITH_PIPER=1` (instala Kokoro e Piper).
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
| `tp-knob-*.webp`, `tp-toggle.webp` | botões rotativos e botão dos interruptores (nomes das vozes escritos pela app) |

Todas as animações seguem um só estado (`isPlaying` em `src/tape/tapeStore.js`): bobinas rodam com a velocidade (0.75x–2.0x) e
param sem salto; lâmpadas (máx. 7) e notas (máx. 12) só nascem a tocar e com a página visível; onda CRT e contador usam um
`AnalyserNode` (na voz do aparelho simulam movimento). `prefers-reduced-motion` desliga partículas e rotação (`src/tape/TapeFx.jsx`).

## Plano de testes (feito)

- Texto curto colado → pré-escuta (Piper) e conversão MP3 64k mono.
- PDF de 3 páginas com índice → 3 capítulos com os títulos do índice; cabeçalho/rodapé removidos.
- PDF digitalizado → aviso "precisa de OCR".
- Cancelar a meio (`Síntese capítulo 1/3`) → "Conversão cancelada" e tarefa apagada no servidor.
- Sem rede → cai no browser e guarda na Audioteca.
- M4B: 2 capítulos com marcadores (`ffprobe -show_chapters`).
- Animações: PLAY → bobinas a rodar + lâmpadas + notas + onda; PAUSE → param; velocidade 1.25x roda mais depressa.
- Kokoro real (execução): Dora e Alex em M4B com 2 capítulos — pausas medidas 1,1 s / 0,7 s / 2,1 s, volume −18,8 e −18,4 LUFS.
- Sem fugas: `[voz:…]`/`[pausa:…]` nunca chegam ao motor (teste em `paragraphs()`/`blocks_of()` e na limpeza do site).
- Amostra: pedidos `dora` depois `alex`; Painel mostra "Tape-pB on - Relatório do Bunker" ao sair do ecrã a tocar.
- Render (execução real): Raquel e Duarte responderam (a Raquel falhou às vezes do lado da Microsoft → 3 tentativas).
- Não executado aqui: voz do aparelho com ecrã desligado num telemóvel real; Kokoro no Windows.

### Não incluído (do pedido original)
- `audiblez` (usa o pacote `kokoro` com torch, ~1 GB, e precisa de EPUB): substituído pelo **mesmo modelo Kokoro-82M**
  através do `kokoro-onnx` (sem torch, ~115 MB), mais leve para o PC.
- `ebook2audiobook`, Speechify (precisa de chave) e exportação para o TTSMaker: não foram pedidos nesta fase.
