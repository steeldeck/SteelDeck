# Alloy-C — servidor em casa (grátis, sem domínio)

O PC converte MP3/MP4 com o IP de casa (o YouTube quase não bloqueia) e lê as cookies diretamente
de um perfil do Firefox — acabou recolocar cookies à mão. PDF e links diretos continuam no Render.
Se o PC estiver desligado, o site usa o Render como antes.

## Instalar (uma vez)

1. Copia a pasta `alloy-c-backend` inteira para o PC (ex.: `C:\Alloy\alloy-c-backend`).
2. Abre `alloy-c-backend\local` e dá **duplo clique em `INSTALAR.bat`**. Ele:
   - instala Python 3.12, FFmpeg, Deno e Firefox (o Windows pode pedir autorização — aceita);
   - instala os pacotes Python (FastAPI, Uvicorn, yt-dlp);
   - cria o perfil do Firefox **AlloyBot** e abre-o: entra no YouTube com uma conta **secundária** e fecha;
   - abre a página do GitHub para criares um token (permissão `gist` já marcada) — cola-o quando pedir;
   - cria sozinho o Gist do endereço e guarda tudo em `alloy_config.json`;
   - pergunta se impede o PC de adormecer;
   - põe o servidor a arrancar sozinho ao entrar no Windows e arranca-o já.
3. No fim copia o ID do Gist para a área de transferência e abre o GitHub: cria a variável
   **`ALLOY_GIST_ID`** (Settings → Secrets and variables → Actions → Variables) e volta a publicar o site.

Podes correr o `INSTALAR.bat` mais vezes: o que já está feito é saltado.

## Confirmar que funciona

No site: menu ≡ → Servidor Alloy-C → "Servidor em casa (MP3/MP4): ONLINE".

## Problemas

- `winget em falta` → Microsoft Store → atualiza "Instalador de Aplicações".
- `ffmpeg/deno ainda não está no PATH` → termina sessão no Windows, entra outra vez e corre o INSTALAR.bat de novo.
- "O YouTube pediu sessão iniciada" → abre o Firefox no perfil AlloyBot (`firefox -P AlloyBot`), entra no YouTube e fecha.
- Registos nesta pasta: `alloy.log` (arranque/túnel) e `backend.log` (conversões).
- Para desligar o arranque automático: apaga o atalho "Alloy-C servidor" em `Win+R` → `shell:startup`.
