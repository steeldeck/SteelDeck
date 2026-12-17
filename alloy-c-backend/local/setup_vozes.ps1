# Tape-pB — vozes OFFLINE no PC (Windows), sem chave de API:
#   • Kokoro-82M (kokoro-onnx, Apache-2.0): Dora (senhora) e Alex (homem), sotaque PT-BR — ~115 MB
#   • Piper (pt_PT-tugão-medium): Tugão, PT-PT — ~63 MB
# Uso: powershell -ExecutionPolicy Bypass -File setup_vozes.ps1 [-Python C:\caminho\python.exe]
# Os modelos ficam em alloy-c-backend\kokoro\ e alloy-c-backend\piper\ (o server.py encontra-os sozinho).
param([string]$Python = "python")
$ErrorActionPreference = "Stop"
$Root = Split-Path $PSScriptRoot -Parent
function Get-File($url, $dest) {
    if ((Test-Path $dest) -and (Get-Item $dest).Length -gt 1000) { return }
    Write-Host "  ... a descarregar $(Split-Path $dest -Leaf)"
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $dest
}
$ok = 0
try {
    Write-Host "  ... Kokoro (senhora e homem)"
    & $Python -m pip install --upgrade --quiet kokoro-onnx
    if ($LASTEXITCODE -ne 0) { throw "pip kokoro-onnx falhou" }
    $K = Join-Path $Root "kokoro"; New-Item -ItemType Directory -Force -Path $K | Out-Null
    $KB = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
    Get-File "$KB/kokoro-v1.0.int8.onnx" (Join-Path $K "kokoro-v1.0.int8.onnx")
    Get-File "$KB/voices-v1.0.bin" (Join-Path $K "voices-v1.0.bin")
    $ok++
} catch { Write-Host "  ! Kokoro: $_" -ForegroundColor Yellow }
try {
    Write-Host "  ... Piper (Tugão)"
    & $Python -m pip install --upgrade --quiet piper-tts
    if ($LASTEXITCODE -ne 0) { throw "pip piper-tts falhou" }
    $P = Join-Path $Root "piper"; New-Item -ItemType Directory -Force -Path $P | Out-Null
    $PB = "https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_PT/tug%C3%A3o/medium/pt_PT-tug%C3%A3o-medium"
    $Name = "pt_PT-tug$([char]0xE3)o-medium"
    Get-File "$PB.onnx" (Join-Path $P "$Name.onnx")
    Get-File "$PB.onnx.json" (Join-Path $P "$Name.onnx.json")
    $ok++
} catch { Write-Host "  ! Piper: $_" -ForegroundColor Yellow }
# diagnóstico: que vozes de senhora/homem ficaram mesmo disponíveis
Push-Location $Root; & $Python server.py --check; Pop-Location
if ($ok -gt 0) { exit 0 } else { exit 1 }
