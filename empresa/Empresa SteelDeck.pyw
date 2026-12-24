"""Abre a Empresa SteelDeck numa janela própria. Fechar a janela desliga tudo."""
import os, subprocess, sys, threading, time, urllib.request, webbrowser

AQUI = os.path.dirname(os.path.abspath(__file__))
os.chdir(AQUI); sys.path.insert(0, AQUI)
if sys.stdout is None:  # pythonw não tem consola
    sys.stdout = sys.stderr = open(os.devnull, "w")
import empresa

URL = "http://localhost:5195"


def ligada():
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(URL + "/estado.json", timeout=2) as r:
            return b'"ciclos"' in r.read(40)
    except OSError:
        return False


if not ligada():
    threading.Thread(target=empresa.painel, args=(5195,), daemon=True).start()
    for _ in range(40):
        if ligada():
            break
        time.sleep(.25)
nav = next((p for p in (os.path.expandvars(x) for x in (r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe", r"%ProgramFiles%\Google\Chrome\Application\chrome.exe", r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe")) if os.path.isfile(p)), None)
if nav:
    subprocess.run([nav, "--app=" + URL, "--user-data-dir=" + os.path.expandvars(r"%LOCALAPPDATA%\EmpresaSteelDeck"), "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--window-size=1280,920"])
else:
    webbrowser.open(URL); time.sleep(8 * 3600)
