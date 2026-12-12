@echo off
REM Faz o Alloy arrancar sozinho sempre que entras no Windows (sem janela).
cd /d "%~dp0"
for /f "delims=" %%i in ('where pythonw') do set PYW=%%i & goto :found
echo Nao encontrei o pythonw. Instala o Python a partir de python.org (marca "Add to PATH").
pause
exit /b 1
:found
schtasks /Create /TN "AlloyServer" /TR "\"%PYW%\" \"%~dp0start_alloy.py\"" /SC ONLOGON /RL LIMITED /F
if %errorlevel%==0 (
  echo.
  echo Feito. O Alloy arranca no proximo login.
  echo Para arrancar ja: schtasks /Run /TN AlloyServer
  echo Para remover:     schtasks /Delete /TN AlloyServer /F
)
pause
