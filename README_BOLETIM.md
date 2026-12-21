# Boletim horário de notícias da IronWave (Portugal e Braga)

A cada hora é gerado um boletim de rádio, de 1 a 2 minutos, em PT-PT. Tem os blocos **Nacional e Sociedade**, **Ciência e Tecnologia**, **Política**, **Economia** e **Braga e Minho**. A IronWave (1923 AM) toca-o a seguir ao sinal horário.

## Ficheiros

| Ficheiro | Para quê |
|---|---|
| `prompts/radio_pt.md` | Prompt de sistema: estilo de locutor, regras de rigor e anti-repetição, formato de saída. |
| `scripts/gerar_boletim.mjs` | Gera o boletim: escolhe as notícias, escreve a LOCUÇÃO LIMPA e o GUIÃO, e grava o MP3. |
| `src/radio/ironwave/news.js` | Separa as notícias por bloco (palavras-chave) e filtra as estrangeiras. A app usa-o quando não há boletim do servidor. |
| `public/data/boletim.json` + `public/audio/boletim/boletim.mp3` | Saída no site (GitHub Pages), lida pela IronWave. |
| `output/AAAA-MM-DD/HH-00/` | Saída no PC (`--local`): `script_tts.txt`, `guiao_producao.md`, `boletim.mp3`. |
| `state/last_items.json` | Boletim anterior no PC (anti-repetição). No site, usa-se o `boletim.json` publicado. |
| `logs/boletim.log` | Registo no PC. |

## Como funciona
1. **Notícias:** vêm de `public/data/noticias.json`, recolhidas por `scripts/fetch-noticias.mjs` a partir de RSS portugueses e regionais (O Minho para Braga). Se o ficheiro não existir, usa-se o que está publicado no site.
2. **Anti-repetição:** as notícias já dadas no boletim anterior ficam de fora. Com IA, o prompt recebe o boletim anterior e só faz "Atualização da hora:" quando houver novidade.
3. **Texto:**
   - Com o segredo `NVIDIA_API_KEY` (ou `ANTHROPIC_API_KEY`), a IA redige o boletim com o `prompts/radio_pt.md`.
   - Sem chave, ou se a IA falhar, sai um boletim simples com os títulos e resumos.
   - Se Braga não tiver novidade, há uma frase-ponte, sem inventar nada.
4. **Voz:** usa o `edge-tts` com `pt-PT-DuarteNeural` (gratuito). Se falhar, usa a voz Duarte do servidor da app, frase a frase. O volume é igualado com ffmpeg.
5. **Hora certa:** o GitHub corre aos :17. Depois dos :15, o boletim é feito **para a hora seguinte**, e a app só o toca se for dessa hora.

## Agendamento
- **Já está ligado:** o passo "Boletim de notícias da IronWave" no `.github/workflows/pages.yml` corre de hora a hora. Para usar IA, junta o segredo `NVIDIA_API_KEY` no GitHub (Settings → Secrets and variables → Actions). Uma chave gratuita do build.nvidia.com chega.
- **No PC (Linux/macOS, `crontab -e`):**
  ```
  50 * * * * cd /caminho/SteelDeck && NVIDIA_API_KEY=nvapi-... node scripts/gerar_boletim.mjs --local >> logs/cron.log 2>&1
  ```
- **No Windows (Agendador de Tarefas):** cria uma tarefa → "Diariamente", repetir a cada 1 hora → Programa: `node` → Argumentos: `scripts\gerar_boletim.mjs --local` → Iniciar em: a pasta do SteelDeck.
- **Com o Claude Code em modo não-interativo e pesquisa web** (por exemplo no cron, em vez da IA da NVIDIA):
  ```
  claude -p "$(cat prompts/radio_pt.md) Pesquisa na web as notícias da última hora de Portugal e de Braga (Europe/Lisbon) e escreve o boletim desta hora." --allowedTools WebSearch,WebFetch > output/boletim-claude.md
  ```

## Opções do script
`--local` (pastas output/state/logs) · `--no-audio` · `--voz=pt-PT-RaquelNeural` · `--esta-hora` (não passa para a hora seguinte) · `--forcar` (refaz mesmo que já exista)

## Ouvir sem a IronWave
- **Grátis, na web:** cola o `script_tts.txt` no Clipchamp, no CapCut ou num leitor de voz do browser.
- **Grátis, na linha de comandos:**
  ```
  edge-tts --voice pt-PT-DuarteNeural --file output/AAAA-MM-DD/HH-00/script_tts.txt --write-media boletim.mp3
  ```
  Também serve o Piper: `piper -m pt_PT-tugão-medium.onnx -f boletim.wav < script_tts.txt`.
