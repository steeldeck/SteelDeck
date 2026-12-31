# Estado atual (atualizar no fim de cada alteração relevante)

_Última atualização: 2026-12-13 (Holotape: voltar, próximo EP, Player 1/2/3)_

## Artefactos de teste (claude.ai)
- App: https://claude.ai/artifact/BigHXvwQaDJUV8MHfaGFSt (index.html com app.js/app.css/assets/*.js e `data/*.json`)
- Jogo AtomicDrag: https://claude.ai/artifact/9hSjJWoPfqwN4EeUwSMBQ5 · duplicado 1gKaaQYfua9hnwijNwymm9 (não apagar sem pedido)
- Numa sessão nova: `Artifact read` do URL antes de publicar (o ficheiro local da sessão anterior não existe).

## Feito recentemente
- **IronWave, passagem de ano (v281)**: `src/radio/ironwave/anoNovo.js` marca 3 gravações no relógio do áudio, acertado pela hora do servidor do site (`acertaRelogio`) (23:50, 23:59 e contagem que começa às 23:59:44 com o zero às 00:00:00 de 1/1/2027); à meia-noite não há sinal horário nem noticiário. Só toca nessa data; os 3 `ano2027-*.mp3` podem sair depois.
- **Holotape (SteelCine+/SatWave)**: botão voltar do Android (pasta/leitor/IPTV) regressa ao ecrã SteelCine+ (entrada `sdMedia` no histórico, `MediaTab.jsx`); em ecrã inteiro o 1.º voltar só sai do ecrã inteiro. Menu ≡ com "Voltar ao menu" fora do ecrã inicial.
  Barras VOLUME/BRILHO do ecrã inteiro passam a responder a tocar+arrastar em cima da barra (`dragBar` em `Player.jsx`).
  Fim do vídeo: cartão "PRÓXIMO EPISÓDIO" com contagem (ou "FIM DA PASTA" + Voltar ao menu); Definições > SteelCine+ (`src/media/CineSection.jsx`, settings `cineAuto`, `cineCountdown` 5/10/15/30).
  SatWave: Player 1/2/3 = até 3 fontes do mesmo canal (mesmo tvg-id ou nome, `channelSources` em `iptv.js`); falha ou 15 s sem arrancar passa à seguinte; "Abrir no VLC" usa a fonte ativa.
- **Mascotes de Natal** (1/12–6/1, hora local): `src/seasonal.js` (`isChristmasPeriod`, `useChristmas`), opção "Eventos sazonais" (pb_settings.seasonal, por omissão ligada) em Definições > Mascote; imagens `public/mascot/xmas-<tema>-<mr|mrs>.webp`; `Mascot.jsx` usa-as em todos os modos. Miniaturas das notificações não mudam.
- `src/alloy/cooldown` (criado no GitHub sem .js) renomeado para `cooldown.js`: partia o build.
- **ALLOY-C** (aba `/alloy`): `src/tabs/AlloyTab.jsx`, `src/alloy/{alloyStore,engine}.js`, `AlloyMiniBar.jsx`, menu ≡ `alloy.config.js` (extrair áudio, estúdio PDF, limpar histórico, monitor+notificações).
  Motor só no browser: MP3 = WebAudio + lamejs (CDN jsdelivr, carregado a pedido); PDF = pdf-lib (CDN) para juntar + pdfjs a redesenhar em JPEG para comprimir (fica o original se não reduzir).
  Links só diretos com CORS; YouTube/streaming recusados (termos + sem servidor); página web→PDF impossível sem servidor (mensagem com alternativa). MP4 não recodifica (só passa MP4/MOV/WEBM).
  Servidor opcional `alloy-c-backend/` (FastAPI+ffmpeg+Chromium; /health, /api/convert/url, /convert+/progress SSE+/download+/cancel; download isolado em `fetch_media_file`). App: `src/alloy/backend.js`, URL no menu ≡ "Servidor Alloy-C" (ONLINE/OFFLINE). Qualidades MP3 320/192/128, MP4 1080/720/480, PDF A4/E-book. PDF do histórico abre no leitor (importa para o Manual).
  Histórico em IndexedDB `alloy_c` (fora do backup). Painel: "Índice: X" substituído pela barra ALLOY-C (`AlloyPanelBar` em `src/pipboy/PipBoyHero.jsx`).
- **NOTÍCIAS** (`src/tabs/NoticiasTab.jsx`, `src/api/noticias.js`, `scripts/fetch-noticias.mjs` → `public/data/noticias.json`):
  barra `| GLOBAL > PAÍS > REGIÃO |`, local GPS ou manual, cards estilo biblioteca com capa (og:image da página).
  Braga/Viana: O Minho (RSS) + Correio do Minho e Diário do Minho (raspagem da página inicial), sem Google News.
  Outros distritos: Google News (sem capa). Outros países/cidades: GDELT em direto (1 pedido/5 s, cache 15 min).
  Menu ≡ com 6 ferramentas (categoria, fonte, pesquisa, guardados, atualizar, topo).
- **Resumo diário** no Painel (`src/api/dailySummary.js`): 1 linha por aba `* Aba: Tipo - título`, prioridade Alerta > Aviso > Greve > Notícia.
- **Backup** zip WinZip AES-256 com senha: pastas `tema/ idu/ api/ radios/ dados/`; sem ROMs nem documentos da BC (só o Guia).
  Email: Partilhar (anexa) / Gmail / Outlook / Yahoo / mailto (descarrega o zip para anexar). Import pede senha. Abre em 7-Zip/WinRAR (Explorador do Windows não).
- **Leitor PDF** (`src/pipboy/DocLibrary.jsx`): no PC abre em página inteira, sem ficar sob as barras; largura máx. 1000 px.
- **AtomicDrag**: carro secreto ESCADA 1.0 (hyper, 7 s→5 s nos 400 m, vende por $10).

## Decisões técnicas
- Browser não lê RSS/Google News (CORS) → recolha no Actions. GDELT tem CORS.
- Links do Google News não dão a página real → sem capa (decodificação foi bloqueada nesta sessão).
- Encriptação: AES próprio em JS (testado com vetor FIPS-197) + PBKDF2/HMAC-SHA1 do WebCrypto.

## Pendente / ideias
- Player 1/2/3 não testado com a lista real (iptv-org bloqueado na sessão); confirmar no telemóvel.
- Confirmar que o zip de backup abre no 7-Zip.
- Capas para distritos sem jornal regional direto.

## IronWave: a pasta do PC manda na rádio (v272)
- As músicas vêm de `public/audio/ironwave/lista.json`, lida ao ligar e de 5 em 5 minutos. `playlist.json` só tem a música gerada, para quando não há lista.
- `scripts/radio_sync.py` corre no PC e vigia `RadiowavMusic/OnMusic`: converte, escreve a lista e envia só `public/audio/ironwave/`. O utilizador autorizou este envio automático (24/12/2026); tudo o resto continua a precisar de "atualiza no github".
- Não mexer à mão em `public/audio/ironwave/musica/` nem em `lista.json`: a pasta do PC repõe. Antes de um push, fazer `git pull --rebase`, porque o PC também envia.
- `[ate 2026-12-26 00h00]` no nome do ficheiro ou da pasta dá data para sair, mesmo com o PC desligado.
- Enquanto houver músicas com data, a pasta delas tem prioridade: duas por cada uma das outras, e abre a emissão (v273).

## Legendas: acerto pelo som (v274)
- `src/media/subSync.js` compara os tempos da legenda com a voz do filme (energia 300–3000 Hz, 10 valores/s): acha o desvio, o ritmo (23,976/25) e cortes a meio (versões diferentes do filme). Legenda que não bate certo não é mexida.
- Corre sozinho ao escolher ou ligar uma legenda da internet; na automática, ou no botão "Acertar com o som", se não bater certo experimenta até 3 outras.
- Vídeo do aparelho: só MP4 com AAC (o browser não lê o som do MKV). Vídeo do PC: `/cine/som/{id}` no servidor, com ffmpeg.
- Medido com filmes reais: 12–35 s o filme inteiro no browser. Um corte só é aceite se provar muito mais do que um acerto único (`+500` em `fitSub`).

## IronWave: noticiário a duas vozes (v276)
- Regras (ordem, temas, última hora, filtros, horas, vozes alternadas) em `src/radio/ironwave/noticiario.js`, sem rede nem áudio. Testes: `node scripts/testar-noticiario.mjs`.
- `news.js` recolhe em `/radio/noticias` (RSS ao minuto no servidor; recurso: `data/noticias.json`) e grava todas as falas em `/radio/voz` antes de haver edição. Sem notícias ou sem voz, não vai nada para o ar.
- `engine.js` começa a preparar aos :53 (o servidor gratuito demora cerca de um minuto a acordar). `horaDita` guarda quando se ouviram as horas: a IA só as diz se passaram mais de 10 min.
- A IA do Assistente (opcional) só reescreve notícias, uma a uma, e o texto é recusado se trouxer números novos ou horas.
- O boletim do GitHub Actions (`gerar_boletim.mjs`) saiu: o agendamento do GitHub só corria cerca de 5 vezes por dia.

## Tape-pB: ecrã desligado e voz de reserva (v278)
- Livro `kind: 'voz'` = lido pela voz do aparelho; o Android cala-a com o ecrã desligado. Só `kind: 'audio'` continua a tocar. Botão "Passar a áudio" converte um no outro.
- `convert()` espera até 90 s que o servidor acorde (`wakeServer`) antes de cair na voz do aparelho.
- Servidor: se a voz edge falhar, `tts_worker` refaz o livro todo com a outra (Raquel/Duarte); `manifest.voice` diz qual foi usada.
- O botão "Ouvir pré-escuta" passou a "Limpar texto" (texto desenhado em `tp-conv.webp`).
