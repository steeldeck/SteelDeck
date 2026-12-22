# Alloy-C — instalador do servidor em casa (Windows 10/11).
# Corre com duplo clique em INSTALAR.bat. Pode ser corrido mais vezes: o que já existe é saltado.
# 'Continue': no Windows PowerShell 5.1, 'Stop' faz rebentar programas externos que escrevem avisos.
$ErrorActionPreference = 'Continue'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Utf8 = New-Object System.Text.UTF8Encoding $false
$Steps = 9

function Passo($n, $txt) { Write-Host ""; Write-Host "[$n/$Steps] $txt" -ForegroundColor Cyan }
function Ok($txt)        { Write-Host "  OK  $txt" -ForegroundColor Green }
function Aviso($txt)     { Write-Host "  !!  $txt" -ForegroundColor Yellow }
function Pergunta($txt)  { (Read-Host "  ?   $txt (s/n)").Trim().ToLower() -in @('s', 'sim', 'y', 'yes', '') }
function Atualizar-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                [Environment]::GetEnvironmentVariable('Path', 'User') + ';' +
                "$env:LOCALAPPDATA\Microsoft\WinGet\Links"
}

Write-Host "=== Alloy-C: instalar servidor em casa ===" -ForegroundColor Green
if (-not (Test-Path (Join-Path $Here '..\server.py'))) {
    throw "Não encontrei server.py. Esta pasta 'local' tem de estar dentro de 'alloy-c-backend'."
}

# ---------------------------------------------------------------- 1. winget
Passo 1 "Verificar o winget (instalador do Windows)"
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Aviso "O winget não existe. Abre a Microsoft Store, instala/atualiza 'Instalador de Aplicações' e volta a correr."
    Start-Process 'ms-windows-store://pdp/?productid=9NBLGGH4NNS1'
    throw "winget em falta"
}
Ok "winget disponível"

# ---------------------------------------------------------------- 2. programas
Passo 2 "Instalar Python, FFmpeg, Deno e Firefox (pode pedir autorização do Windows)"
$pacotes = @(
    @{ id = 'Python.Python.3.12'; nome = 'Python 3.12' },
    @{ id = 'Gyan.FFmpeg';        nome = 'FFmpeg' },
    @{ id = 'DenoLand.Deno';      nome = 'Deno' },
    @{ id = 'Mozilla.Firefox';    nome = 'Firefox' }
)
foreach ($p in $pacotes) {
    $lista = winget list -e --id $p.id --accept-source-agreements 2>$null | Out-String
    if ($lista -match [regex]::Escape($p.id)) { Ok "$($p.nome) já instalado"; continue }
    Write-Host "  ... a instalar $($p.nome)"
    winget install -e --id $p.id --silent --accept-package-agreements --accept-source-agreements | Out-Null
    if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1978335189) { Aviso "$($p.nome): o winget devolveu $LASTEXITCODE (vê se ficou instalado)" }
    else { Ok "$($p.nome) instalado" }
}
Atualizar-Path

# ---------------------------------------------------------------- 3. python
Passo 3 "Encontrar o Python"
$Python = $null
try { $Python = (& py -3.12 -c "import sys; print(sys.executable)" 2>$null).Trim() } catch { }
if (-not $Python -or -not (Test-Path $Python)) {
    $Python = @("$env:LOCALAPPDATA\Programs\Python\Python312\python.exe", "$env:ProgramFiles\Python312\python.exe") |
        Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $Python) { throw "Python 3.12 não encontrado. Reinicia o PC e volta a correr o INSTALAR.bat." }
$PythonW = Join-Path (Split-Path $Python) 'pythonw.exe'
Ok $Python

# ---------------------------------------------------------------- 4. pacotes python
Passo 4 "Instalar os pacotes Python (FastAPI, Uvicorn, yt-dlp)"
& $Python -m pip install --upgrade --quiet pip
& $Python -m pip install --upgrade --quiet fastapi "uvicorn[standard]" pydantic "yt-dlp[default]" edge-tts
if ($LASTEXITCODE -ne 0) { throw "O pip falhou (vê a mensagem acima)." }
Ok "pacotes instalados"
# PDF no PC (opcional): Playwright + Chromium (~150 MB). O PC tem mais memória que o Render gratuito.
Write-Host "  ... a instalar o motor de PDF (Chromium, ~150 MB, só da primeira vez)"
& $Python -m pip install --upgrade --quiet playwright
if ($LASTEXITCODE -eq 0) { & $Python -m playwright install chromium }
if ($LASTEXITCODE -eq 0) { Ok "PDF disponível no PC" } else { Aviso "PDF no PC não ficou instalado: os PDF continuam a ser feitos no Render" }
# Tape-pB (texto → audiobook): vozes offline no PC — Kokoro (senhora + homem) e Piper (Tugão)
& (Join-Path $PSScriptRoot 'setup_vozes.ps1') -Python $Python
if ($LASTEXITCODE -eq 0) { Ok "Tape-pB: vozes offline prontas" } else { Aviso "Tape-pB: vozes offline não ficaram instaladas (os audiobooks usam o Render ou o browser)" }
foreach ($c in 'ffmpeg', 'ffprobe', 'deno') {
    if (Get-Command $c -ErrorAction SilentlyContinue) { Ok "$c no PATH" } else { Aviso "$c ainda não está no PATH: reinicia a sessão do Windows antes de arrancar" }
}

# ---------------------------------------------------------------- 5. perfil firefox
Passo 5 "Perfil dedicado do Firefox (AlloyBot)"
$Firefox = @("$env:ProgramFiles\Mozilla Firefox\firefox.exe", "${env:ProgramFiles(x86)}\Mozilla Firefox\firefox.exe", "$env:LOCALAPPDATA\Mozilla Firefox\firefox.exe") |
    Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
$ProfilesIni = "$env:APPDATA\Mozilla\Firefox\profiles.ini"
$temPerfil = (Test-Path $ProfilesIni) -and ((Get-Content $ProfilesIni -Raw) -match '(?m)^Name=AlloyBot\s*$')
if (-not $Firefox) {
    Aviso "Firefox não encontrado. Instala-o e volta a correr."
} elseif ($temPerfil) {
    Ok "perfil AlloyBot já existe"
} else {
    & $Firefox -CreateProfile AlloyBot | Out-Null
    Start-Sleep -Seconds 2
    Ok "perfil AlloyBot criado"
}
if ($Firefox) {
    Write-Host ""
    Write-Host "  Vai abrir o Firefox no perfil AlloyBot." -ForegroundColor White
    Write-Host "  -> Entra no YouTube com uma conta Google SECUNDÁRIA e depois FECHA essa janela." -ForegroundColor White
    Write-Host "  -> Não uses esse perfil para navegar no dia a dia." -ForegroundColor White
    Start-Process $Firefox -ArgumentList '-P', 'AlloyBot', '-no-remote', 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https://www.youtube.com/'
    Read-Host "  Carrega Enter depois de teres entrado e fechado o Firefox"
}

# ---------------------------------------------------------------- 6. token + gist
Passo 6 "GitHub: token e Gist do endereço"
$CfgPath = Join-Path $Here 'alloy_config.json'
$cfg = if (Test-Path $CfgPath) { Get-Content $CfgPath -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{} }
foreach ($k in 'github_token', 'gist_id') { if (-not ($cfg.PSObject.Properties.Name -contains $k)) { $cfg | Add-Member $k '' } }
foreach ($k in @{ cookies_browser = 'firefox:AlloyBot'; port = 8787 }.GetEnumerator()) {
    if (-not ($cfg.PSObject.Properties.Name -contains $k.Key)) { $cfg | Add-Member $k.Key $k.Value }
}
$Api = @{ 'User-Agent' = 'alloy-instalador'; Accept = 'application/vnd.github+json' }

if (-not $cfg.github_token -or $cfg.github_token -like 'COLOCA*') {
    Write-Host "  Vai abrir a página para criares um token (a permissão 'gist' já vem marcada)." -ForegroundColor White
    Write-Host "  Em 'Expiration' escolhe 'No expiration', carrega 'Generate token' e copia-o." -ForegroundColor White
    Start-Process 'https://github.com/settings/tokens/new?scopes=gist&description=Alloy-C%20servidor%20em%20casa'
    $cfg.github_token = (Read-Host "  Cola aqui o token").Trim()
}
$Api.Authorization = "Bearer $($cfg.github_token)"
try { Invoke-RestMethod -Uri 'https://api.github.com/gists?per_page=1' -Headers $Api -ErrorAction Stop | Out-Null; Ok "token válido" }
catch { throw "Token recusado pelo GitHub. Apaga 'github_token' em alloy_config.json e volta a correr." }

$gistOk = $false
if ($cfg.gist_id -and $cfg.gist_id -notlike 'COLOCA*') {
    try { Invoke-RestMethod -Uri "https://api.github.com/gists/$($cfg.gist_id)" -Headers $Api -ErrorAction Stop | Out-Null; $gistOk = $true; Ok "Gist já existe: $($cfg.gist_id)" } catch { }
}
if (-not $gistOk) {
    $body = @{ description = 'Alloy-C: endereço do servidor em casa (não pôr cookies aqui)'; public = $false;
               files = @{ 'alloy-api.json' = @{ content = '{"online": false}' } } } | ConvertTo-Json -Depth 5
    $g = Invoke-RestMethod -Method Post -Uri 'https://api.github.com/gists' -Headers $Api -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json; charset=utf-8' -ErrorAction Stop
    $cfg.gist_id = $g.id
    Ok "Gist criado: $($g.id)"
}
# Pasta de vídeos do SteelCine+ (opcional): ficam no PC e vêem-se no telemóvel
if (-not ($cfg.PSObject.Properties.Name -contains 'videos_dir')) { $cfg | Add-Member 'videos_dir' '' }
$pastaAtual = @($cfg.videos_dir) -join '; '
if ($pastaAtual) { $r = (Read-Host "  ?   Pasta de vídeos: $pastaAtual (Enter = manter, m = mudar)").Trim().ToLower(); $escolher = $r -eq 'm' }
else { $escolher = Pergunta "Escolher uma pasta de vídeos deste PC para ver no SteelCine+?" }
if ($escolher) {
    Add-Type -AssemblyName System.Windows.Forms
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.Description = 'Pasta com os vídeos (as subpastas também entram)'
    $dono = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
    if ($dlg.ShowDialog($dono) -eq [System.Windows.Forms.DialogResult]::OK) { $cfg.videos_dir = $dlg.SelectedPath; Ok "pasta de vídeos: $($dlg.SelectedPath)" }
    else { Aviso "nenhuma pasta escolhida" }
    $dono.Dispose()
}
[IO.File]::WriteAllText($CfgPath, ($cfg | ConvertTo-Json), $Utf8)
Ok "configuração guardada em alloy_config.json"

# ---------------------------------------------------------------- 7. energia
Passo 7 "Energia"
if (Pergunta "Impedir que o PC adormeça quando está ligado à corrente? (recomendado)") {
    powercfg /change standby-timeout-ac 0 | Out-Null
    if ($LASTEXITCODE -eq 0) { Ok "suspensão desligada (na corrente)" }
    else { Aviso "não consegui mudar: Definições -> Sistema -> Energia -> Suspender = Nunca (na corrente)" }
} else { Aviso "se o PC adormecer, o servidor fica offline" }

# ---------------------------------------------------------------- 8. arranque automático
Passo 8 "Arranque automático ao entrar no Windows"
$Script = Join-Path $Here 'start_alloy.py'
# Atalho na pasta Arranque do Windows (não precisa de administrador). O start_alloy.py reinicia sozinho o que cair.
$Atalho = Join-Path ([Environment]::GetFolderPath('Startup')) 'Alloy-C servidor.lnk'
$sh = New-Object -ComObject WScript.Shell
$lnk = $sh.CreateShortcut($Atalho)
$lnk.TargetPath = $PythonW
$lnk.Arguments = "`"$Script`""
$lnk.WorkingDirectory = $Here
$lnk.Description = 'Alloy-C: servidor em casa (MP3/MP4)'
$lnk.Save()
Ok "arranca sozinho ao entrar no Windows (atalho em Arranque)"

# ---------------------------------------------------------------- 9. arrancar
Passo 9 "Arrancar e testar"
# Se já estava a correr (ex.: ao atualizar para uma versão nova), pára primeiro o servidor, o backend e o túnel.
$antigos = Get-CimInstance Win32_Process | Where-Object {
    $_.CommandLine -and (
        $_.CommandLine -like '*start_alloy.py*' -or
        $_.CommandLine -like '*uvicorn*server:app*' -or
        ($_.Name -like 'cloudflared*' -and $_.CommandLine -like '*tunnel*'))
}
if ($antigos) {
    $antigos | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 2
    Ok "versão anterior parada"
}
Start-Process -FilePath $PythonW -ArgumentList "`"$Script`"" -WorkingDirectory $Here
$Log = Join-Path $Here 'alloy.log'
$fim = (Get-Date).AddSeconds(150)
$publicado = $false
$ultimoErro = ''
$inicio = if (Test-Path $Log) { (Get-Content $Log -Encoding UTF8).Count } else { 0 }
while ((Get-Date) -lt $fim) {
    Start-Sleep -Seconds 5
    if (-not (Test-Path $Log)) { continue }
    $novas = (Get-Content $Log -Encoding UTF8 | Select-Object -Skip $inicio) -join "`n"
    if ($novas -match 'gist\] publicado: (https://\S+)') { $publicado = $Matches[1]; break }
    if ($novas -match '\[erro\] (.+)' -and $Matches[1] -ne $ultimoErro) { $ultimoErro = $Matches[1]; Aviso $ultimoErro }
}
if ($publicado) { Ok "servidor online em $publicado" }
else { Aviso "ainda não ficou online. Vê alloy.log e backend.log nesta pasta." }

Set-Clipboard -Value $cfg.gist_id
Write-Host ""
Write-Host "=== Falta só 1 coisa (uma vez) ===" -ForegroundColor Green
Write-Host "No GitHub: repositório SteelDeck -> Settings -> Secrets and variables -> Actions -> Variables"
Write-Host "Cria a variável  ALLOY_GIST_ID  com o valor (já está copiado, é só colar):"
Write-Host "  $($cfg.gist_id)" -ForegroundColor Yellow
Write-Host "Depois corre o workflow 'Publicar no GitHub Pages' (ou faz um push)."
Start-Process 'https://github.com/steeldeck/SteelDeck/settings/variables/actions/new'
