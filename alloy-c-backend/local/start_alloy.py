"""Alloy — servidor local automático (backend no PC + Cloudflare Quick Tunnel + Gist).

O que faz sozinho:
  1. Arranca o backend (uvicorn server:app) no teu PC.
  2. Descarrega o cloudflared se não existir e abre um túnel público grátis.
  3. Escreve o URL do túnel no teu GitHub Gist (o site no GitHub Pages lê-o de lá).
  4. Vigia tudo: se o backend ou o túnel caírem, reinicia e publica o URL novo.
  5. Atualiza o yt-dlp uma vez por dia e reinicia o backend.
  6. Ao fechar, marca o Gist como offline (o site passa logo para o Render).

Configuração: alloy_config.json na mesma pasta (ver alloy_config.exemplo.json e LEIA-ME.md).
Execução:     python start_alloy.py      (ou pythonw para correr sem janela)
"""
from __future__ import annotations

import atexit
import json
import logging
import os
import platform
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONFIG_PATH = HERE / "alloy_config.json"
LOG_PATH = HERE / "alloy.log"
IS_WINDOWS = os.name == "nt"
NO_WINDOW = 0x08000000 if IS_WINDOWS else 0  # evita janelas pretas com pythonw

TUNNEL_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")

# ---------------------------------------------------------------- config / log

DEFAULTS = {
    "backend_dir": "..",
    "port": 8787,
    "github_token": "",
    "gist_id": "",
    "gist_file": "alloy-api.json",
    "cookies_browser": "firefox:AlloyBot",
    "fallback_api": "https://steeldeck.onrender.com",
    "tunnel_token": "",   # opcional: túnel com nome (domínio próprio)
    "public_url": "",     # ex.: https://api.o-teu-dominio.com (só com tunnel_token)
    "videos_dir": "",     # SteelCine+: pasta (ou lista de pastas) de vídeos para ver no telemóvel; vazio = desligado
    "check_every_sec": 30,
    "public_check_every_sec": 120,
    "update_ytdlp_every_hours": 24,
}


def load_config() -> dict:
    cfg = dict(DEFAULTS)
    if CONFIG_PATH.exists():
        cfg.update(json.loads(CONFIG_PATH.read_text(encoding="utf-8-sig")))
    # variáveis de ambiente têm prioridade (útil para não guardar o token em ficheiro)
    cfg["github_token"] = os.environ.get("ALLOY_GITHUB_TOKEN", cfg["github_token"])
    cfg["gist_id"] = os.environ.get("ALLOY_GIST_ID", cfg["gist_id"])
    cfg["tunnel_token"] = os.environ.get("ALLOY_TUNNEL_TOKEN", cfg["tunnel_token"])
    if cfg["tunnel_token"] and not cfg["public_url"]:
        raise SystemExit("Com tunnel_token tens de definir public_url (ex.: https://api.o-teu-dominio.com).")
    backend = Path(cfg["backend_dir"])
    cfg["backend_dir"] = str(backend if backend.is_absolute() else (HERE / backend).resolve())
    return cfg


def setup_log() -> logging.Logger:
    log = logging.getLogger("alloy")
    log.setLevel(logging.INFO)
    fmt = logging.Formatter("%(asctime)s  %(message)s", "%Y-%m-%d %H:%M:%S")
    fh = RotatingFileHandler(LOG_PATH, maxBytes=1_000_000, backupCount=3, encoding="utf-8")
    fh.setFormatter(fmt)
    log.addHandler(fh)
    if sys.stdout and sys.stdout.isatty():
        sh = logging.StreamHandler(sys.stdout)
        sh.setFormatter(fmt)
        log.addHandler(sh)
    return log


CFG = load_config()
LOG = setup_log()

# ---------------------------------------------------------------- utilitários HTTP


def http_ok(url: str, timeout: float = 8) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return 200 <= r.status < 300
    except Exception:
        return False


def publish(api_url: str | None) -> None:
    """Escreve o estado no Gist. O site lê este JSON para saber onde está a API."""
    if not CFG["github_token"] or not CFG["gist_id"]:
        LOG.warning("[gist] github_token/gist_id em falta — URL não publicado: %s", api_url)
        return
    content = {
        "api": api_url,
        "online": bool(api_url),
        "fallback": CFG["fallback_api"] or None,
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    body = json.dumps({"files": {CFG["gist_file"]: {"content": json.dumps(content, indent=2)}}}).encode()
    req = urllib.request.Request(
        f"https://api.github.com/gists/{CFG['gist_id']}",
        data=body,
        method="PATCH",
        headers={
            "Authorization": f"Bearer {CFG['github_token']}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "alloy-local",
        },
    )
    for attempt in range(1, 4):
        try:
            with urllib.request.urlopen(req, timeout=20):
                LOG.info("[gist] publicado: %s", api_url or "OFFLINE")
                return
        except urllib.error.HTTPError as e:
            LOG.error("[gist] HTTP %s (token sem permissão 'gist' ou gist_id errado?)", e.code)
            if e.code in (401, 403, 404):
                return
        except Exception as e:
            LOG.error("[gist] falhou (%s/3): %s", attempt, e)
        time.sleep(5 * attempt)


# ---------------------------------------------------------------- cloudflared


def find_cloudflared() -> str:
    found = shutil.which("cloudflared")
    if found:
        return found
    local = HERE / ("cloudflared.exe" if IS_WINDOWS else "cloudflared")
    if local.exists():
        return str(local)

    arch = platform.machine().lower()
    arch = "arm64" if arch in ("arm64", "aarch64") else "amd64"
    if IS_WINDOWS:
        asset = f"cloudflared-windows-{arch}.exe"
    elif sys.platform.startswith("linux"):
        asset = f"cloudflared-linux-{arch}"
    else:
        raise SystemExit("Instala o cloudflared (macOS: brew install cloudflared) e volta a correr.")

    url = f"https://github.com/cloudflare/cloudflared/releases/latest/download/{asset}"
    LOG.info("[tunnel] a descarregar cloudflared: %s", url)
    urllib.request.urlretrieve(url, local)
    if not IS_WINDOWS:
        local.chmod(0o755)
    return str(local)


# ---------------------------------------------------------------- processos


class Backend:
    def __init__(self) -> None:
        self.proc: subprocess.Popen | None = None
        self.log_file = open(HERE / "backend.log", "a", encoding="utf-8", buffering=1)

    def start(self) -> None:
        env = os.environ.copy()
        env["ALLOY_COOKIES_BROWSER"] = CFG["cookies_browser"]
        env["PORT"] = str(CFG["port"])
        dirs = CFG["videos_dir"] if isinstance(CFG["videos_dir"], list) else [CFG["videos_dir"]]
        env["ALLOY_VIDEOS_DIR"] = os.pathsep.join(str(d).strip() for d in dirs if str(d or "").strip())
        env["ALLOY_CINE_STATE"] = str(HERE / "steelcine_acesso.json")
        cmd = [sys.executable.replace("pythonw", "python"), "-m", "uvicorn", "server:app",
               "--host", "127.0.0.1", "--port", str(CFG["port"])]
        LOG.info("[backend] a arrancar em %s", CFG["backend_dir"])
        self.proc = subprocess.Popen(cmd, cwd=CFG["backend_dir"], env=env, stdout=self.log_file,
                                     stderr=subprocess.STDOUT, creationflags=NO_WINDOW)
        local = f"http://127.0.0.1:{CFG['port']}/health"
        for _ in range(60):
            if self.proc.poll() is not None:
                raise RuntimeError("o backend fechou ao arrancar — vê backend.log")
            if http_ok(local, timeout=2):
                LOG.info("[backend] pronto")
                return
            time.sleep(1)
        raise RuntimeError("o backend não respondeu em 60 s — vê backend.log")

    def alive(self) -> bool:
        return bool(self.proc and self.proc.poll() is None) and http_ok(
            f"http://127.0.0.1:{CFG['port']}/health", timeout=5)

    def stop(self) -> None:
        stop_proc(self.proc)
        self.proc = None


class Tunnel:
    def __init__(self, binary: str) -> None:
        self.binary = binary
        self.proc: subprocess.Popen | None = None
        self.url: str | None = None
        self._found = threading.Event()

    def _reader(self, stream) -> None:
        for line in iter(stream.readline, ""):
            m = TUNNEL_RE.search(line)
            if m and not self._found.is_set():
                self.url = m.group(0)
                self._found.set()
            if " ERR " in line:
                LOG.info("[cloudflared] %s", line.strip())

    def start(self) -> str:
        self.url = None
        self._found.clear()
        named = bool(CFG.get("tunnel_token"))
        if named:
            # Túnel com nome (domínio próprio): URL fixo, sem limite de 200 pedidos.
            cmd = [self.binary, "tunnel", "--no-autoupdate", "run", "--token", CFG["tunnel_token"]]
        else:
            # Quick Tunnel: grátis sem domínio, mas o URL muda a cada arranque.
            cmd = [self.binary, "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{CFG['port']}"]
        self.proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                     encoding="utf-8", errors="replace", creationflags=NO_WINDOW)
        threading.Thread(target=self._reader, args=(self.proc.stdout,), daemon=True).start()
        if named:
            self.url = CFG["public_url"].rstrip("/")
        elif not self._found.wait(60):
            self.stop()
            raise RuntimeError("o cloudflared não devolveu URL (tens ~/.cloudflared/config.yml? renomeia-o)")
        # o DNS do trycloudflare pode demorar uns segundos a propagar
        for _ in range(30):
            if http_ok(f"{self.url}/health", timeout=8):
                break
            time.sleep(2)
        LOG.info("[tunnel] ativo: %s", self.url)
        return self.url

    def alive(self) -> bool:
        return bool(self.proc and self.proc.poll() is None)

    def stop(self) -> None:
        stop_proc(self.proc)
        self.proc = None


def stop_proc(proc: subprocess.Popen | None) -> None:
    if not proc or proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(10)
    except subprocess.TimeoutExpired:
        proc.kill()


def update_ytdlp() -> None:
    LOG.info("[yt-dlp] a atualizar…")
    py = sys.executable.replace("pythonw", "python")
    r = subprocess.run([py, "-m", "pip", "install", "-U", "--quiet", "yt-dlp[default]"],
                       capture_output=True, text=True, creationflags=NO_WINDOW)
    LOG.info("[yt-dlp] %s", "atualizado" if r.returncode == 0 else f"falhou: {r.stderr.strip()[-300:]}")


# ---------------------------------------------------------------- ciclo principal

STOP = threading.Event()


def main() -> None:
    LOG.info("==== Alloy local a arrancar ====")
    if not (Path(CFG["backend_dir"]) / "server.py").exists():
        raise SystemExit(f"Não encontrei server.py em {CFG['backend_dir']} — corrige 'backend_dir'.")

    backend = Backend()
    tunnel = Tunnel(find_cloudflared())

    def shutdown(*_):
        STOP.set()

    atexit.register(lambda: (tunnel.stop(), backend.stop(), publish(None)))
    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)

    update_ytdlp()
    last_update = time.time()
    last_public_check = time.time()
    public_fails = 0
    backoff = 5

    while not STOP.is_set():
        try:
            if not backend.alive():
                backend.stop()
                backend.start()

            if not tunnel.alive():
                publish(None)
                publish(tunnel.start())
                public_fails = 0

            if time.time() - last_public_check >= CFG["public_check_every_sec"]:
                last_public_check = time.time()
                if http_ok(f"{tunnel.url}/health", timeout=15):
                    public_fails = 0
                else:
                    public_fails += 1
                    LOG.warning("[tunnel] sem resposta pública (%s/3)", public_fails)
                    if public_fails >= 3:
                        tunnel.stop()  # o próximo ciclo cria um túnel novo e publica-o

            if time.time() - last_update >= CFG["update_ytdlp_every_hours"] * 3600:
                last_update = time.time()
                update_ytdlp()
                backend.stop()  # reinicia no próximo ciclo com o yt-dlp novo

            backoff = 5
            STOP.wait(CFG["check_every_sec"])
        except Exception as e:
            LOG.error("[erro] %s — nova tentativa em %ss", e, backoff)
            STOP.wait(backoff)
            backoff = min(backoff * 2, 300)

    LOG.info("==== a terminar ====")


if __name__ == "__main__":
    main()
