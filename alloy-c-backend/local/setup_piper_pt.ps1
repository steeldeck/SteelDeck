# Tape-pB — instala o Piper TTS e a voz PT-PT "tugão" (medium) no PC (Windows), para audiobooks 100% offline.
# Uso: powershell -ExecutionPolicy Bypass -File setup_piper_pt.ps1 [-Python C:\caminho\python.exe]
# A voz fica em alloy-c-backend\piper\ (o server.py encontra-a sozinho; ou define PIPER_MODEL_PATH).
param([string]$Python = "python")
$ErrorActionPreference = "Stop"
$Dir = Join-Path (Split-Path $PSScriptRoot -Parent) "piper"
$Base = "https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_PT/tug%C3%A3o/medium"
$Name = "pt_PT-tug$([char]0xE3)o-medium"   # pt_PT-tugão-medium
try {
    Write-Host "  ... a instalar o Piper (piper-tts)"
    & $Python -m pip install --upgrade --quiet piper-tts
    if ($LASTEXITCODE -ne 0) { throw "pip falhou" }
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    foreach ($ext in ".onnx", ".onnx.json") {
        $dest = Join-Path $Dir "$Name$ext"
        if ((Test-Path $dest) -and (Get-Item $dest).Length -gt 1000) { continue }
        Write-Host "  ... a descarregar $Name$ext (~63 MB na primeira vez)"
        Invoke-WebRequest -UseBasicParsing -Uri "$Base/pt_PT-tug%C3%A3o-medium$ext" -OutFile $dest
    }
    $test = Join-Path $env:TEMP "tape-pb-teste.wav"
    "Olá. O Tape-pB está pronto." | & $Python -m piper -m (Join-Path $Dir "$Name.onnx") -f $test
    if (-not (Test-Path $test)) { throw "o teste de voz não criou áudio" }
    Remove-Item $test -ErrorAction SilentlyContinue
    exit 0
} catch {
    Write-Host "  ! Piper: $_" -ForegroundColor Yellow
    exit 1
}
