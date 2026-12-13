@echo off
REM Alloy-C: instala e configura o servidor em casa. Pode ser corrido mais vezes.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar.ps1"
echo.
pause
