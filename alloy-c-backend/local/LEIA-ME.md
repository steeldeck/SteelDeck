# Alloy-C — servidor em casa (grátis, sem domínio)

O PC converte MP3/MP4 com o IP de casa (o YouTube quase não bloqueia) e lê as cookies diretamente
de um perfil do Firefox — acabou recolocar cookies à mão. PDF e links diretos continuam no Render.
Se o PC estiver desligado, o site usa o Render como antes.

## Uma vez só

1. **Programas** (PowerShell):
   ```
   winget install Python.Python.3.12
   winget install Gyan.FFmpeg
   winget install DenoLand.Deno
   ```
   Fecha e abre o PowerShell e depois:
   ```
   pip install -U fastapi "uvicorn[standard]" pydantic "yt-dlp[default]"
   ```
2. **Perfil do Firefox**: `about:profiles` → criar perfil **AlloyBot** → abrir → entrar no YouTube com uma
   conta **secundária** → fechar. Não navegues com esse perfil.
3. **Gist do endereço** (NOVO — não uses o gist das cookies do Render, este fica visível no site):
   gist.github.com → gist secreto com o ficheiro `alloy-api.json` e o conteúdo `{}` → copia o ID (fim do URL).
4. **Token**: github.com/settings/tokens → token clássico só com a permissão **gist**.
5. **Site**: no repositório SteelDeck → Settings → Secrets and variables → Actions → separador **Variables** →
   `ALLOY_GIST_ID` = o ID do passo 3. Depois corre o workflow "Publicar no GitHub Pages".
6. **Configuração**: nesta pasta copia `alloy_config.exemplo.json` para `alloy_config.json` e preenche
   `github_token` e `gist_id`. (Este ficheiro está no .gitignore — nunca o envies.)

## Arrancar

- Teste: `python start_alloy.py` → no `alloy.log` deves ver `backend pronto`, `tunnel ativo`, `gist publicado`.
- No site: Definições → Servidor Alloy-C → "Servidor em casa (MP3/MP4): ONLINE".
- Automático: duplo clique em `instalar_arranque_automatico.bat` (arranca ao entrar no Windows, sem janela).

## Problemas

- `Não encontrei server.py` → esta pasta tem de estar dentro de `alloy-c-backend/`.
- `gist HTTP 401/404` → token sem permissão gist, ou gist_id errado.
- "O YouTube pediu sessão iniciada" → abre o perfil AlloyBot, confirma a sessão no YouTube e fecha.
- Registos: `alloy.log` (arranque/túnel) e `backend.log` (conversões).
