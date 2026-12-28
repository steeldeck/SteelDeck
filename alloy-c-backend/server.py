"""Alloy-C backend (um só ficheiro).
- PDF: Chromium headless (Playwright) abre a página e gera um PDF A4 (sem limite de tempo).
- MP3/MP4: yt-dlp + ffmpeg com cascata de 10 fallbacks e persistência de cookies (Render + GitHub Gist).
Endpoints: GET /health · Tape-pB (texto → audiobook): GET /tts/health · POST /tts/preview · POST /tts/job (+ /status, /download, /cancel) · · GET /cooldown · GET /subs/search + GET /subs/file/{id} (legendas PT) · POST /api/convert/url · POST /convert + GET /status/{id} (JSON) ou /progress/{id} (SSE) + GET /download/{id} + POST /cancel/{id}
"""
import asyncio
import glob
import hashlib
import hmac
import html
import http.client
import ipaddress
import json
import math
import os
import re
import secrets
import shutil
import sys
import socket
import struct
import subprocess
import threading
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote, urlparse
from zoneinfo import ZoneInfo

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel
from starlette.background import BackgroundTask

ORIGINS = os.environ.get(
    "ALLOWED_ORIGINS",
    "https://steeldeck.github.io,https://claude.ai,http://localhost:5173,http://localhost:5191",
).split(",")
TMP = os.environ.get("ALLOY_TMP", "/tmp/alloy")
TTL = 600  # ficheiros prontos vivem 10 minutos
MAX_BYTES = 500 * 1024 * 1024
MAX_SECONDS = 15 * 60

# Limites de pedidos por utilizador (IP)
MAX_REQ_PER_MIN = 5           # máximo de pedidos por minuto (anti-spam)
# Intervalo entre conversões por link (PDF = livre), por formato e por utilizador:
#   normal: MP3 3 min, MP4 5 min  |  com mais de um utilizador ao mesmo tempo: MP3 5 min, MP4 10 min
MEDIA_COOLDOWN_SECONDS = {"mp3": 180, "mp4": 300}
MEDIA_COOLDOWN_BUSY_SECONDS = {"mp3": 300, "mp4": 600}
ACTIVE_WINDOW = 300  # um utilizador conta como "ativo" durante 5 min depois do último pedido MP3/MP4

# Persistência e maximização de vida útil dos cookies no Render + GitHub Gist
MASTER_COOKIES_PATH = "/tmp/alloy_master_cookies.txt"
COOKIE_META_PATH = "/tmp/alloy_master_cookies.meta"
COOKIE_LOCK = threading.Lock()
VOLATILE_COOKIES = {
    "YSC",
    "VISITOR_INFO1_LIVE",
    "VISITOR_PRIVACY_METADATA",
    "GPS",
    "PREF",
    "CONSISTENCY",
}
DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/134.0.0.0 Safari/537.36"
)

app = FastAPI(title="Alloy-C")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    expose_headers=["X-Filename", "X-File-Size", "Retry-After", "X-Cooldown"],
)
os.makedirs(TMP, exist_ok=True)
JOBS: dict = {}
REQ_HISTORY: dict[str, list[float]] = {}
MEDIA_COOLDOWN: dict[str, float] = {}  # chave "ip|formato"
MEDIA_ACTIVE: dict[str, float] = {}    # ip -> último pedido MP3/MP4


class ConvertReq(BaseModel):
    url: str
    format: str
    quality: str = ""
    job_id: str = ""


# Modo "servidor em casa": cookies lidos diretamente de um perfil do browser (ex.: "firefox:AlloyBot").
# Definido pelo alloy-c-backend/local/start_alloy.py. Vazio = modo Render (YT_COOKIES / Gist).
COOKIES_BROWSER = os.environ.get("ALLOY_COOKIES_BROWSER", "").strip()
YTDLP = [sys.executable, "-m", "yt_dlp"]  # não depende do PATH (Windows)
# No Windows sem consola (pythonw), cada ffmpeg/yt-dlp abria uma janela preta: isto esconde-as.
NO_WINDOW = {"creationflags": 0x08000000} if os.name == "nt" else {}
# No PC de casa, MP3/MP4 só de sites de vídeo/áudio conhecidos: um link qualquer podia redirecionar
# para a rede de casa (router, NAS…). PDF: qualquer site público, com os pedidos à rede local bloqueados.
LOCAL_ALLOWED_HOSTS = (
    "youtube.com", "youtu.be", "vimeo.com", "tiktok.com", "instagram.com", "facebook.com", "fb.watch",
    "twitter.com", "x.com", "dailymotion.com", "twitch.tv", "soundcloud.com",
)


def check_local_mode(url: str, fmt: str):
    if not COOKIES_BROWSER:
        return
    if fmt == "pdf":
        if not pdf_available():
            raise HTTPException(400, "O PDF não está instalado no servidor em casa (corre o INSTALAR.bat outra vez).")
        return  # qualquer site público; pedidos para a rede local são cortados dentro do Chromium
    host = (urlparse(url).hostname or "").lower()
    if not any(host == h or host.endswith("." + h) for h in LOCAL_ALLOWED_HOSTS):
        raise HTTPException(400, "O servidor em casa só aceita links de sites de vídeo/áudio (YouTube, Vimeo, TikTok…).")


def get_client_ip(request: Request) -> str:
    # Pedidos vindos do túnel Cloudflare chegam de 127.0.0.1; o IP real vem no CF-Connecting-IP.
    # Só confiamos nesse cabeçalho quando a ligação é local (senão qualquer um o podia falsificar).
    peer = request.client.host if request.client else ""
    if peer in ("127.0.0.1", "::1"):
        cf = request.headers.get("cf-connecting-ip", "").strip()
        if cf:
            return cf
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def get_media_remaining(ip: str, fmt: str) -> int:
    until = MEDIA_COOLDOWN.get(f"{ip}|{fmt}", 0)
    return max(0, int(until - time.time()))


def server_busy(ip: str) -> bool:
    """Há outro utilizador a usar MP3/MP4 (pedido recente ou conversão em curso)?"""
    now = time.time()
    if any(other != ip and now - t < ACTIVE_WINDOW for other, t in MEDIA_ACTIVE.items()):
        return True
    return any(j.get("ip") != ip and j.get("format") in ("mp3", "mp4") and j.get("status") == "running" for j in JOBS.values())


def cooldown_for(ip: str, fmt: str) -> int:
    table = MEDIA_COOLDOWN_BUSY_SECONDS if server_busy(ip) else MEDIA_COOLDOWN_SECONDS
    return table.get(fmt, 0)


def start_media_cooldown(ip: str, fmt: str) -> int:
    """Começa o intervalo depois de uma conversão MP3/MP4 concluída. Devolve os segundos."""
    if fmt not in ("mp3", "mp4") or not ip:
        return 0
    secs = cooldown_for(ip, fmt)
    MEDIA_COOLDOWN[f"{ip}|{fmt}"] = time.time() + secs
    return secs


def check_rate_limit(ip: str, fmt: str):
    now = time.time()
    recent = [t for t in REQ_HISTORY.get(ip, []) if now - t < 60]
    if len(recent) >= MAX_REQ_PER_MIN:
        wait_min = max(1, int(60 - (now - recent[0])))
        raise HTTPException(
            status_code=429,
            detail=f"Limite de pedidos por minuto atingido. Aguarda {wait_min}s.",
            headers={"Retry-After": str(wait_min)},
        )
    recent.append(now)
    REQ_HISTORY[ip] = recent

    # PDF não tem limitação de tempo; MP3 e MP4 têm cada um o seu intervalo
    if fmt in ("mp3", "mp4"):
        MEDIA_ACTIVE[ip] = now
        rem = get_media_remaining(ip, fmt)
        if rem > 0:
            mins, secs = divmod(rem, 60)
            raise HTTPException(
                status_code=429,
                detail=f"Aguarda {mins:02d}:{secs:02d} para converter outro {fmt.upper()} (PDF continua livre).",
                headers={"Retry-After": str(rem)},
            )


def check_url(u: str) -> str:
    p = urlparse(u.strip())
    if p.scheme not in ("http", "https") or not p.hostname:
        raise HTTPException(400, "Link inválido.")
    try:
        for info in socket.getaddrinfo(p.hostname, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                raise HTTPException(400, "Endereço não permitido.")
    except socket.gaierror:
        raise HTTPException(400, "Não foi possível encontrar o site (DNS).")
    return u.strip()


def setp(job, pct, phase, detail=""):
    job.update(pct=max(0, min(100, pct)), phase=phase, detail=detail)


def cleanup(job_id):
    job = JOBS.pop(job_id, None)
    if job:
        shutil.rmtree(job["dir"], ignore_errors=True)


# --- GESTÃO E PERSISTÊNCIA DE COOKIES (RENDER + GITHUB GIST) ---


def normalize_netscape_cookies(raw_txt: str, strip_volatile: bool = True) -> tuple[str, int]:
    cookie_map: dict[tuple[str, str, str], str] = {}
    for raw in raw_txt.replace("\r\n", "\n").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t") if "\t" in line else line.split()
        if len(parts) >= 7:
            name = parts[5]
            if strip_volatile and name in VOLATILE_COOKIES:
                continue
            key = (parts[0], parts[2], name)
            cookie_map[key] = "\t".join(parts[:6] + [" ".join(parts[6:])])
    if not cookie_map:
        return "", 0
    lines = ["# Netscape HTTP Cookie File", *cookie_map.values()]
    return "\n".join(lines) + "\n", len(cookie_map)


def pull_cookies_from_github_gist() -> str:
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    gist_id = os.environ.get("COOKIE_GIST_ID", "").strip()
    if not token or not gist_id:
        return ""
    req = urllib.request.Request(
        f"https://api.github.com/gists/{gist_id}",
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "User-Agent": "Alloy-C-Backend",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            files = data.get("files") or {}
            entry = files.get("yt_cookies.txt") or next(iter(files.values()), None)
            if entry and entry.get("content"):
                return entry["content"].strip()
    except Exception:  # noqa: BLE001
        pass
    return ""


def push_cookies_to_github_gist(cookies_content: str):
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    gist_id = os.environ.get("COOKIE_GIST_ID", "").strip()
    if not token or not gist_id or not cookies_content.strip():
        return
    payload = json.dumps({"files": {"yt_cookies.txt": {"content": cookies_content}}}).encode("utf-8")
    req = urllib.request.Request(
        f"https://api.github.com/gists/{gist_id}",
        data=payload,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "Alloy-C-Backend",
        },
        method="PATCH",
    )
    try:
        with urllib.request.urlopen(req, timeout=10):
            pass
    except Exception:  # noqa: BLE001
        pass


def ensure_master_cookies() -> int:
    """Carrega os cookies mais recentes (GitHub Gist ou YT_COOKIES do Render) para o ficheiro mestre."""
    env_cookies = os.environ.get("YT_COOKIES", "").strip()
    env_hash = hashlib.sha256(env_cookies.encode("utf-8")).hexdigest()[:16] if env_cookies else ""

    with COOKIE_LOCK:
        saved_hash = ""
        if os.path.exists(COOKIE_META_PATH):
            try:
                with open(COOKIE_META_PATH, "r", encoding="utf-8") as mf:
                    saved_hash = mf.read().strip()
            except OSError:
                pass

        # Se YT_COOKIES mudou no Render ou ainda não existe ficheiro mestre, inicializa
        if not os.path.exists(MASTER_COOKIES_PATH) or saved_hash != env_hash:
            source_txt = env_cookies
            # Se existir backup mais recente no GitHub Gist para a mesma conta, dá prioridade ao Gist
            gist_txt = pull_cookies_from_github_gist()
            if gist_txt and ("LOGIN_INFO" in gist_txt or "__Secure-3PSID" in gist_txt):
                if not env_cookies or saved_hash == env_hash:
                    source_txt = gist_txt

            if not source_txt:
                return 0

            normalized, count = normalize_netscape_cookies(source_txt, strip_volatile=True)
            if count > 0:
                with open(MASTER_COOKIES_PATH, "w", encoding="utf-8") as cf:
                    cf.write(normalized)
                with open(COOKIE_META_PATH, "w", encoding="utf-8") as mf:
                    mf.write(env_hash)
                return count
            return 0

        try:
            with open(MASTER_COOKIES_PATH, "r", encoding="utf-8") as cf:
                _, count = normalize_netscape_cookies(cf.read(), strip_volatile=False)
                return count
        except OSError:
            return 0


def prepare_job_cookies(out_dir: str) -> tuple[str | None, int]:
    count = ensure_master_cookies()
    if count <= 0 or not os.path.exists(MASTER_COOKIES_PATH):
        return None, 0
    job_cookie_file = os.path.join(out_dir, "yt_cookies.txt")
    with COOKIE_LOCK:
        shutil.copy2(MASTER_COOKIES_PATH, job_cookie_file)
    return job_cookie_file, count


def persist_rotated_cookies(job_cookie_file: str | None):
    """Guarda os cookies renovados pelo yt-dlp (SIDCC / PSIDTS) após cada download bem-sucedido."""
    if not job_cookie_file or not os.path.exists(job_cookie_file):
        return
    try:
        with open(job_cookie_file, "r", encoding="utf-8") as cf:
            updated_raw = cf.read()
        normalized, count = normalize_netscape_cookies(updated_raw, strip_volatile=False)
        if count <= 0:
            return
        with COOKIE_LOCK:
            old_content = ""
            if os.path.exists(MASTER_COOKIES_PATH):
                with open(MASTER_COOKIES_PATH, "r", encoding="utf-8") as mf:
                    old_content = mf.read()
            if normalized != old_content:
                with open(MASTER_COOKIES_PATH, "w", encoding="utf-8") as mf:
                    mf.write(normalized)
                threading.Thread(
                    target=push_cookies_to_github_gist,
                    args=(normalized,),
                    daemon=True,
                ).start()
    except OSError:
        pass


# --- CONVERSÃO FFMPEG E MOTOR YT-DLP COM FALLBACK TOTAL ---


async def run_ffmpeg(job, src, out, args):
    probe = await asyncio.create_subprocess_exec(
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
        src,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        **NO_WINDOW,
    )
    job["proc"] = probe
    dur = float((await probe.communicate())[0].decode().strip() or 0) or 0
    proc = await asyncio.create_subprocess_exec(
        "ffmpeg",
        "-y",
        "-i",
        src,
        *args,
        "-progress",
        "pipe:1",
        "-nostats",
        out,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        **NO_WINDOW,
    )
    job["proc"] = proc
    t0 = time.time()
    async for line in proc.stdout:
        m = re.match(rb"out_time_us=(\d+)", line)
        if m and dur:
            setp(job, 60 + int(m.group(1)) / 1e6 / dur * 38, "A converter…")
        if time.time() - t0 > MAX_SECONDS:
            proc.kill()
            raise RuntimeError("Tempo máximo de conversão excedido.")
    if await proc.wait() != 0:
        raise RuntimeError("O ffmpeg não conseguiu converter (ficheiro corrompido ou formato não suportado).")


def _detect_js_runtime_args() -> list[str]:
    node_bin = shutil.which("node") or shutil.which("nodejs")
    if node_bin:
        return ["--js-runtimes", f"node:{node_bin}"]
    deno_bin = shutil.which("deno")
    if deno_bin:
        return ["--js-runtimes", f"deno:{deno_bin}"]
    return []


def _run_ytdlp(cmd: list[str], should_cancel=None) -> tuple[int, str]:
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, **NO_WINDOW)
    while proc.poll() is None:
        if should_cancel and should_cancel():
            proc.terminate()
            raise RuntimeError("Cancelado pelo utilizador.")
        try:
            proc.wait(timeout=0.5)
        except subprocess.TimeoutExpired:
            pass
    return proc.returncode, (proc.stderr.read() or "")


def _clean_partial_files(out_dir: str):
    for f in glob.glob(os.path.join(out_dir, "media.*")):
        if not f.endswith("yt_cookies.txt"):
            try:
                os.remove(f)
            except OSError:
                pass


def fetch_media_file(
    url: str,
    fmt: str,
    quality: str,
    out_dir: str,
    *,
    on_progress=None,
    should_cancel=None,
) -> str:
    if should_cancel and should_cancel():
        raise RuntimeError("Cancelado pelo utilizador.")

    out_tpl = os.path.join(out_dir, "media.%(ext)s")
    cookies_txt = os.environ.get("YT_COOKIES", "").strip()
    if COOKIES_BROWSER:
        job_cookie_file, cookie_count = None, 0
    else:
        job_cookie_file, cookie_count = prepare_job_cookies(out_dir)
    user_agent = os.environ.get("YT_USER_AGENT", "").strip() or DEFAULT_USER_AGENT
    js_args = _detect_js_runtime_args()
    ejs_args = ["--remote-components", "ejs:github"]

    if fmt == "mp3":
        primary_fmt = "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best/b"
        fallback_fmt = "bestaudio/best/b/worstaudio/worst"
    else:
        height = "".join(c for c in (quality or "1080") if c.isdigit()) or "1080"
        primary_fmt = (
            f"bestvideo[height<={height}][ext=mp4]+bestaudio[ext=m4a]/"
            f"bestvideo[height<={height}]+bestaudio/"
            f"best[height<={height}]/bestvideo+bestaudio/best/b"
        )
        fallback_fmt = "best[ext=mp4]/best/b/worst"

    strategies: list[tuple[str, list[str], str, bool]] = []

    # 1 a 5: Estratégias autenticadas (com cookies + renovação automática de sessão)
    if job_cookie_file or COOKIES_BROWSER:
        if COOKIES_BROWSER:
            # Lê o perfil dedicado no momento: sem ficheiros para expirar nem para renovar à mão.
            cookie_base = ["--cookies-from-browser", COOKIES_BROWSER, "--sleep-requests", "1"]
        else:
            cookie_base = ["--cookies", job_cookie_file, "--user-agent", user_agent, "--sleep-requests", "1"]
        strategies.extend([
            (
                "Cliente TV autenticado",
                [*cookie_base, *js_args, "--extractor-args", "youtube:player_client=tv"],
                primary_fmt,
                True,
            ),
            (
                "Cliente Web Safari HLS autenticado",
                [*cookie_base, *js_args, "--extractor-args", "youtube:player_client=web_safari"],
                primary_fmt,
                True,
            ),
            (
                "Cliente Mobile Web autenticado",
                [*cookie_base, *js_args, "--extractor-args", "youtube:player_client=mweb"],
                primary_fmt,
                True,
            ),
            (
                "Cliente Web + Solver JS remoto autenticado",
                [*cookie_base, *js_args, *ejs_args, "--extractor-args", "youtube:player_client=web"],
                primary_fmt,
                True,
            ),
            (
                "Negociação automática autenticada",
                [*cookie_base, *js_args, *ejs_args],
                fallback_fmt,
                True,
            ),
        ])

    # 6 a 10: Estratégias alternativas sem cookies (contornam bloqueios de conta ou PO Token)
    strategies.extend([
        (
            "Cliente Android VR",
            [*js_args, "--extractor-args", "youtube:player_client=android_vr"],
            primary_fmt,
            False,
        ),
        (
            "Cliente TV Simply + Android SDK-less",
            [*js_args, "--extractor-args", "youtube:player_client=tv_simply,android_sdkless"],
            primary_fmt,
            False,
        ),
        (
            "Clientes nativos iOS + Android",
            [*js_args, "--extractor-args", "youtube:player_client=ios,android"],
            primary_fmt,
            False,
        ),
        (
            "Rota IPv4 + Clientes combinados",
            [
                "--force-ipv4",
                *js_args,
                *ejs_args,
                "--extractor-args",
                "youtube:player_client=tv,android_vr,web_safari,web",
            ],
            fallback_fmt,
            False,
        ),
        (
            "Modo compatibilidade total (último recurso)",
            [
                "--force-ipv4",
                "--geo-bypass",
                "--no-check-certificates",
                *js_args,
                *ejs_args,
            ],
            fallback_fmt,
            False,
        ),
    ])

    all_errors: list[str] = []
    total = len(strategies)

    for idx, (label, extra_args, fmt_selector, used_cookies) in enumerate(strategies, start=1):
        if should_cancel and should_cancel():
            raise RuntimeError("Cancelado pelo utilizador.")

        if on_progress:
            pct = min(55, 8 + int((idx - 1) * (45 / total)))
            on_progress(pct, f"Tentativa {idx}/{total}: {label}…")

        _clean_partial_files(out_dir)
        cmd = [*YTDLP, "--no-playlist", "--no-warnings", *extra_args, "-f", fmt_selector]
        if fmt == "mp4":
            cmd += ["--merge-output-format", "mp4"]
        # Guarda o título do vídeo para o nome do ficheiro (antes saía "watch.mp3" ou o código do vídeo).
        cmd += ["--no-simulate", "--print-to-file", "%(title)s", os.path.join(out_dir, "title.txt")]
        cmd += ["-o", out_tpl, url]

        rc, stderr_txt = _run_ytdlp(cmd, should_cancel=should_cancel)
        if rc == 0:
            files = [
                f
                for f in glob.glob(os.path.join(out_dir, "media.*"))
                if not f.endswith(".part") and not f.endswith("yt_cookies.txt") and os.path.getsize(f) > 1024
            ]
            if files:
                if used_cookies and job_cookie_file:
                    persist_rotated_cookies(job_cookie_file)
                if on_progress:
                    on_progress(60, "A converter…")
                return files[0]

        if stderr_txt.strip():
            all_errors.append(stderr_txt.strip())

    full_err = "\n".join(all_errors)
    err_lines = [l.strip() for l in full_err.splitlines() if l.strip()]
    err_msg = next(
        (l for l in reversed(err_lines) if l.startswith("ERROR:")),
        err_lines[-1] if err_lines else "Não foi possível descarregar o vídeo após 10 tentativas.",
    )
    if "Sign in to confirm" in full_err:
        if COOKIES_BROWSER:
            raise RuntimeError(
                f"O YouTube pediu sessão iniciada. Abre o perfil '{COOKIES_BROWSER}' no browser, confirma que tens sessão no YouTube e fecha-o."
            )
        if cookie_count > 0:
            raise RuntimeError(
                f"O YouTube rejeitou os cookies ({cookie_count} lidos) em todas as rotas. Exporta novos cookies numa janela anónima e atualiza YT_COOKIES no Render."
            )
        if cookies_txt:
            raise RuntimeError(
                "A variável YT_COOKIES no Render está mal formatada (0 cookies válidos). Cola o conteúdo completo do ficheiro Netscape .txt."
            )
        raise RuntimeError("O YouTube bloqueou o IP do servidor em todas as rotas. Configura YT_COOKIES no Render.")
    raise RuntimeError(err_msg)


def read_title(out_dir: str) -> str:
    """Título que o yt-dlp gravou em title.txt (última linha não vazia), ou ''."""
    try:
        with open(os.path.join(out_dir, "title.txt"), encoding="utf-8", errors="replace") as f:
            lines = [l.strip() for l in f if l.strip()]
        return lines[-1] if lines else ""
    except OSError:
        return ""


def safe_name(text: str, fallback: str = "ficheiro") -> str:
    """Nome de ficheiro legível e válido em Windows/Android/iOS (mantém acentos e espaços)."""
    t = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", text or "")
    t = re.sub(r"\s+", " ", t).strip(" .")[:80].rstrip(" .")
    return t or fallback


async def download(job, url, fmt, quality):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        None,
        lambda: fetch_media_file(
            url,
            fmt,
            quality,
            job["dir"],
            on_progress=lambda pct, txt: setp(job, 5 + pct * 0.55, "A descarregar…", txt),
            should_cancel=lambda: job.get("cancel"),
        ),
    )


# --- CONVERSÃO PDF (PLAYWRIGHT) ---


CLEAN_CSS = """
html,body{overflow:visible!important;height:auto!important}
"""
# Seletores de "lixo" (cookies, pop-ups, anúncios). Aplicados por JS e só a elementos pequenos:
# antes iam por CSS e apanhavam também o <body class="modal-open">/<html class="cookie-…"> → PDF em branco.
JUNK_SELECTOR = (
    "[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[class*=popup i],[class*=modal i],"
    "[class*=newsletter i],[class*=paywall i],[aria-modal=true],iframe[src*=ads],.ad,.ads,[class*=advert i]"
)
CLEAN_JS = """(sel) => {
  const body = document.body;
  const total = Math.max(1, (body.innerText || '').length);
  const main = document.querySelector('main, article, [role=main]');
  const big = (el) => el === body || el === document.documentElement || (main && el.contains(main))
    || (el.innerText || '').length / total > 0.3;
  const hide = (el) => el.style.setProperty('display', 'none', 'important');
  const fixed = [];
  for (const el of document.querySelectorAll('body *')) {
    const p = getComputedStyle(el).position;
    if (p === 'fixed' || p === 'sticky') fixed.push(el);
  }
  for (const el of document.querySelectorAll(sel)) if (!big(el)) hide(el);
  for (const el of fixed) {
    if (!big(el)) { hide(el); continue; }
    // Sites com o conteúdo todo numa "caixa" fixa com scroll próprio: solta-a para o PDF ter todas as páginas.
    for (const [k, v] of [['position', 'static'], ['height', 'auto'], ['max-height', 'none'], ['overflow', 'visible']])
      el.style.setProperty(k, v, 'important');
  }
}"""
# Conteúdo realmente visível: texto + imagens com tamanho (as escondidas não contam).
VISIBLE_JS = """() => {
  const media = [...document.querySelectorAll('img, svg, canvas, video')].filter((el) => {
    const r = el.getBoundingClientRect(); return r.width * r.height > 2500;
  }).length;
  return (document.body.innerText || '').trim().length + media * 50;
}"""
SERVER_VERSION = "2026-12-28.3"  # muda sempre que alteras este ficheiro (o deploy automático confirma por aqui)
BLOCK_TITLES = ("just a moment", "attention required", "access denied", "are you a robot", "verify you are human", "um momento")
CHROME_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
EBOOK_CSS = """
body{max-width:720px!important;margin:0 auto!important;font-size:15px!important;line-height:1.55!important}
img{max-width:100%!important;height:auto!important}
"""
# Modo e-book: também por JS e com a mesma proteção (há sites com a página inteira dentro de um <form>).
EBOOK_JUNK = (
    "nav,header,footer,aside,form,video,audio,[role=navigation],[role=complementary],"
    "[class*=share i],[class*=related i],[class*=comment i]"
)


PDF_MAX_PAGES = 120          # páginas infinitas (feeds, leitores) não rebentam a memória
PDF_MAX_SCROLL_PX = 60000    # até onde se faz scroll para carregar imagens "lazy"
PDF_BLOCKED_TYPES = {"media", "websocket", "eventsource"}  # vídeo/áudio e ligações vivas não entram num PDF


def pdf_available() -> bool:
    """O Playwright e o Chromium estão instalados? (No PC de casa são opcionais.)"""
    try:
        import playwright  # noqa: F401
    except ImportError:
        return False
    base = os.environ.get("PLAYWRIGHT_BROWSERS_PATH") or (
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "ms-playwright") if os.name == "nt"
        else os.path.expanduser("~/.cache/ms-playwright")
    )
    return bool(glob.glob(os.path.join(base, "chromium*")))


_HOST_OK: dict[str, bool] = {}


def _public_host(host: str) -> bool:
    """True se o nome só aponta para IPs públicos (com cache). Protege a rede de casa."""
    host = (host or "").lower()
    if host in _HOST_OK:
        return _HOST_OK[host]
    try:
        ok = all(
            not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast)
            for ip in (ipaddress.ip_address(i[4][0]) for i in socket.getaddrinfo(host, None))
        )
    except (socket.gaierror, ValueError):
        ok = False
    _HOST_OK[host] = ok
    return ok


async def make_pdf(job, url, out, ebook=False):
    from playwright.async_api import async_playwright

    setp(job, 10, "A abrir página…")
    async with async_playwright() as pw:
        # --disable-dev-shm-usage: no Docker o /dev/shm tem só 64 MB e páginas pesadas faziam o Chromium rebentar
        browser = await pw.chromium.launch(
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--disable-extensions", "--mute-audio"]
        )
        job["browser"] = browser
        try:
            # User-agent normal: muitos sites recusam o "HeadlessChrome" por omissão.
            page = await browser.new_page(
                viewport={"width": 1100, "height": 1400}, user_agent=CHROME_UA, locale="pt-PT"
            )
            crashed = []
            page.on("crash", lambda *_: crashed.append(True))

            async def guard(route):
                # Corta o que só gasta memória e, no PC de casa, qualquer pedido para a rede local
                # (um site podia redirecionar para o router/NAS).
                req = route.request
                if req.resource_type in PDF_BLOCKED_TYPES:
                    return await route.abort()
                u = urlparse(req.url)
                if u.scheme in ("http", "https") and COOKIES_BROWSER:
                    if not await asyncio.to_thread(_public_host, u.hostname or ""):
                        return await route.abort()
                await route.continue_()

            await page.route("**/*", guard)
            try:
                await page.goto(url, wait_until="networkidle", timeout=45000)
            except Exception as e:  # noqa: BLE001
                if "Timeout" not in str(e):
                    raise
                await page.wait_for_load_state("load", timeout=15000)
            await page.wait_for_timeout(1500)  # sites em React/Next acabam de desenhar depois do "networkidle"
            title = (await page.title() or "").lower()
            if any(t in title for t in BLOCK_TITLES):
                raise RuntimeError("O site bloqueou o acesso automático (verificação anti-robô). Experimenta outra página.")
            setp(job, 40, "A carregar imagens…")
            await page.evaluate(
                """async (max) => { const t0 = Date.now();
                  for (let y = 0; y < Math.min(document.body.scrollHeight, max) && Date.now() - t0 < 25000; y += 900) {
                    window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); }
                  window.scrollTo(0, 0); }""",
                PDF_MAX_SCROLL_PX,
            )
            await page.add_style_tag(content=CLEAN_CSS + (EBOOK_CSS if ebook else ""))
            await page.evaluate(CLEAN_JS, JUNK_SELECTOR + ("," + EBOOK_JUNK if ebook else ""))
            visible = await page.evaluate(VISIBLE_JS)
            if visible < 20:
                raise RuntimeError("A página abriu vazia (o site pode estar a bloquear robôs ou precisa de sessão iniciada).")
            setp(job, 70, "A renderizar página…")
            await page.emulate_media(media="print" if ebook else "screen")
            await page.pdf(
                path=out,
                format="A4",
                print_background=not ebook,
                scale=0.95 if ebook else 1,
                margin={"top": "14mm", "bottom": "14mm", "left": "12mm", "right": "12mm"},
                page_ranges=f"1-{PDF_MAX_PAGES}",
            )
        except Exception as e:  # noqa: BLE001
            if crashed or "crash" in str(e).lower() or "Target closed" in str(e):
                raise RuntimeError("A página é demasiado pesada e o navegador do servidor rebentou (falta de memória).")
            raise
        finally:
            await browser.close()


# --- ENDPOINTS FASTAPI ---


async def worker(job_id, req: ConvertReq):
    job = JOBS[job_id]
    try:
        name = (
            re.sub(r"[^\w.-]+", "_", os.path.basename(urlparse(req.url).path) or "ficheiro").rsplit(".", 1)[0][:60]
            or "ficheiro"
        )
        if req.format == "pdf":
            out = os.path.join(job["dir"], f"{name}.pdf")
            await make_pdf(job, req.url, out, ebook="ebook" in req.quality)
        else:
            src = await download(job, req.url, req.format, req.quality)
            title = read_title(job["dir"])
            if title:
                name = safe_name(title, name)
            if req.format == "mp3":
                kbps = "128k" if "128" in req.quality else "192k" if "192" in req.quality else "320k"
                out = os.path.join(job["dir"], f"{name}.mp3")
                await run_ffmpeg(job, src, out, ["-vn", "-acodec", "libmp3lame", "-b:a", kbps])
            elif req.format == "mp4":
                h = 480 if "480" in req.quality else 720 if "720" in req.quality else 1080
                out = os.path.join(job["dir"], f"{name}.mp4")
                await run_ffmpeg(
                    job,
                    src,
                    out,
                    [
                        "-vf",
                        f"scale=-2:'min({h},ih)'",
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-crf",
                        "23",
                        "-c:a",
                        "aac",
                        "-b:a",
                        "160k",
                        "-movflags",
                        "+faststart",
                    ],
                )
            else:
                raise RuntimeError("Formato desconhecido.")
            os.remove(src)
            job["cooldown"] = start_media_cooldown(job.get("ip"), req.format)
        job.update(file=out, name=os.path.basename(out), done_at=time.time())
        setp(job, 100, "Concluído", os.path.basename(out))
        job["status"] = "done"
    except asyncio.CancelledError:
        job["status"] = "cancelled"
        cleanup(job_id)
    except HTTPException as e:
        job.update(status="error", error=e.detail)
        shutil.rmtree(job["dir"], ignore_errors=True)
    except Exception as e:  # noqa: BLE001
        msg = str(e)
        if "Timeout" in msg or "timed out" in msg:
            msg = "A página/servidor demorou demasiado a responder (timeout)."
        elif "No space" in msg:
            msg = "Sem espaço no servidor."
        job.update(status="error", error=msg or "Erro inesperado.")
        shutil.rmtree(job["dir"], ignore_errors=True)


@app.get("/health")
async def health():
    if COOKIES_BROWSER:
        return {
            "status": "ok", "mode": "local", "version": SERVER_VERSION,
            "pdf": pdf_available(), "cookies_browser": COOKIES_BROWSER.split(":")[0],
        }
    count = ensure_master_cookies()
    gist_active = bool(os.environ.get("GITHUB_TOKEN", "").strip() and os.environ.get("COOKIE_GIST_ID", "").strip())
    return {
        "status": "ok",
        "version": SERVER_VERSION,
        "cookies_loaded": count,
        "github_gist_sync": gist_active,
    }


# ---------- Legendas (SteelCine+): procura e descarrega legendas PT no OpenSubtitles ----------
# A chave e a conta ficam só nas variáveis de ambiente do servidor (OS_API_KEY, OS_USERNAME, OS_PASSWORD).
# As legendas já descarregadas ficam guardadas no disco (poupa a quota diária da conta).
OS_API = "https://api.opensubtitles.com/api/v1"
OS_UA = "SteelDeck v1.0"
SUBS_DIR = os.path.join(TMP, "subs")
_os_token = {"value": "", "at": 0.0}
_subs_hits: dict = {}
SUBS_PER_HOUR = 20


def _os_key() -> str:
    return os.environ.get("OS_API_KEY", "").strip()


def _os_call(method: str, path: str, body=None, token: str = ""):
    headers = {"Api-Key": _os_key(), "User-Agent": OS_UA, "Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(OS_API + path, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8", "replace"))


def _os_login() -> str:
    """Token da conta (dá mais descargas por dia do que sem conta); renovado a cada 20 h."""
    user, pwd = os.environ.get("OS_USERNAME", "").strip(), os.environ.get("OS_PASSWORD", "").strip()
    if not (user and pwd):
        return ""
    if _os_token["value"] and time.time() - _os_token["at"] < 20 * 3600:
        return _os_token["value"]
    try:
        j = _os_call("POST", "/login", {"username": user, "password": pwd})
        _os_token.update(value=j.get("token", ""), at=time.time())
    except Exception as e:  # noqa: BLE001
        print(f"[subs] login falhou: {e}", flush=True)
        _os_token.update(value="", at=0.0)
    return _os_token["value"]


def _subs_rate(ip: str):
    now = time.time()
    hits = [t for t in _subs_hits.get(ip, []) if now - t < 3600]
    if len(hits) >= SUBS_PER_HOUR:
        raise HTTPException(429, "Demasiados pedidos de legendas. Tenta daqui a pouco.")
    hits.append(now)
    _subs_hits[ip] = hits


@app.get("/subs/search")
async def subs_search(request: Request, q: str = "", year: int = 0, season: int = 0, episode: int = 0, hash: str = ""):
    if not _os_key():
        raise HTTPException(503, "Legendas automáticas ainda não configuradas no servidor.")
    q = re.sub(r"\s+", " ", q).strip()[:120]
    if not q and not re.fullmatch(r"[0-9a-f]{16}", hash or ""):
        raise HTTPException(400, "Falta o nome do filme.")
    _subs_rate(get_client_ip(request))
    params = {"languages": "pt-pt,pt-br", "order_by": "download_count"}
    if q:
        params["query"] = q
    if year:
        params["year"] = str(year)
    if season:
        params["season_number"] = str(season)
    if episode:
        params["episode_number"] = str(episode)
    if re.fullmatch(r"[0-9a-f]{16}", hash or ""):
        params["moviehash"] = hash
    path = "/subtitles?" + "&".join(f"{k}={quote(v)}" for k, v in sorted(params.items()))
    try:
        j = await asyncio.to_thread(_os_call, "GET", path)
    except urllib.error.HTTPError as e:
        raise HTTPException(502, f"OpenSubtitles respondeu {e.code}.")
    except Exception:  # noqa: BLE001
        raise HTTPException(502, "OpenSubtitles indisponível.")
    out = []
    for it in j.get("data", []):
        a = it.get("attributes", {})
        files = a.get("files") or []
        if not files:
            continue
        lang = (a.get("language") or "").lower()
        fd = a.get("feature_details") or {}
        out.append({
            "file_id": files[0].get("file_id"),
            "lang": "pt-PT" if lang == "pt-pt" else "pt-BR" if lang == "pt-br" else lang,
            "release": (a.get("release") or files[0].get("file_name") or "")[:140],
            "title": fd.get("title") or fd.get("movie_name") or "",
            "parent": fd.get("parent_title") or "",
            "year": fd.get("year") or 0,
            "season": fd.get("season_number") or 0,
            "episode": fd.get("episode_number") or 0,
            "fps": a.get("fps") or 0,
            "downloads": a.get("download_count") or 0,
            "match": bool(a.get("moviehash_match")),
        })
    # PT-PT primeiro, depois as que batem certo com o ficheiro (hash), depois as mais descarregadas
    out.sort(key=lambda x: (x["lang"] != "pt-PT", not x["match"], -x["downloads"]))
    return {"results": out[:30]}


@app.get("/subs/file/{file_id}")
async def subs_file(file_id: int, request: Request):
    if not _os_key():
        raise HTTPException(503, "Legendas automáticas ainda não configuradas no servidor.")
    os.makedirs(SUBS_DIR, exist_ok=True)
    cached = os.path.join(SUBS_DIR, f"{file_id}.vtt")
    if not os.path.exists(cached):
        _subs_rate(get_client_ip(request))

        def fetch():
            token = _os_login()
            j = _os_call("POST", "/download", {"file_id": file_id, "sub_format": "webvtt"}, token)
            link = j.get("link")
            if not link:
                raise HTTPException(502, j.get("message") or "Sem ligação para a legenda.")
            with urllib.request.urlopen(urllib.request.Request(link, headers={"User-Agent": OS_UA}), timeout=30) as r:
                raw = r.read(3 * 1024 * 1024)
            for enc in ("utf-8", "cp1252", "latin-1"):
                try:
                    return raw.decode(enc)
                except UnicodeDecodeError:
                    continue
            return raw.decode("utf-8", "replace")
        try:
            text = await asyncio.to_thread(fetch)
        except urllib.error.HTTPError as e:
            msg = "Limite diário de legendas atingido. Tenta amanhã." if e.code in (406, 429) else f"OpenSubtitles respondeu {e.code}."
            raise HTTPException(502, msg)
        if "-->" not in text:
            raise HTTPException(502, "Legenda inválida.")
        if not text.lstrip("\ufeff").startswith("WEBVTT"):
            text = "WEBVTT\n\n" + re.sub(r"(\d{2}:\d{2}:\d{2}),(\d{3})", r"\1.\2", text)
        with open(cached, "w", encoding="utf-8") as f:
            f.write(text)
    return FileResponse(cached, media_type="text/vtt; charset=utf-8")


@app.get("/cooldown")
async def cooldown_status(request: Request):
    ip = get_client_ip(request)
    busy = server_busy(ip)
    return {
        "remaining": {f: get_media_remaining(ip, f) for f in ("mp3", "mp4")},
        "cooldown_seconds": MEDIA_COOLDOWN_BUSY_SECONDS if busy else MEDIA_COOLDOWN_SECONDS,
        "busy": busy,
    }


@app.post("/convert")
async def convert(req: ConvertReq, request: Request):
    if req.format not in ("pdf", "mp3", "mp4"):
        raise HTTPException(400, "Formato inválido.")
    ip = get_client_ip(request)
    check_rate_limit(ip, req.format)
    url = check_url(req.url)
    check_local_mode(url, req.format)
    if any(j["url"] == url and j["format"] == req.format and j["status"] == "running" for j in JOBS.values()):
        raise HTTPException(409, "Este link já está a ser convertido.")
    job_id = re.sub(r"[^\w-]", "", req.job_id)[:40] or uuid.uuid4().hex
    if job_id in JOBS:
        raise HTTPException(409, "job_id repetido.")
    d = os.path.join(TMP, job_id)
    os.makedirs(d, exist_ok=True)
    JOBS[job_id] = {
        "url": url,
        "format": req.format,
        "ip": ip,
        "status": "running",
        "pct": 0,
        "phase": "A analisar link…",
        "detail": "",
        "dir": d,
        "created": time.time(),
    }
    JOBS[job_id]["task"] = asyncio.create_task(worker(job_id, req))
    return {"job_id": job_id}


@app.post("/api/convert/url")
async def convert_url(req: ConvertReq, request: Request):
    """Conversão numa só chamada: espera pelo fim e devolve o ficheiro (X-Filename, X-File-Size)."""
    job_id = (await convert(req, request))["job_id"]
    job = JOBS[job_id]
    try:
        await asyncio.wait_for(asyncio.shield(job["task"]), timeout=MAX_SECONDS)
    except asyncio.TimeoutError:
        await cancel(job_id)
        raise HTTPException(504, "Tempo máximo de conversão excedido.")
    if job["status"] != "done":
        err = job.get("error") or "Conversão cancelada."
        cleanup(job_id)
        raise HTTPException(422, err)
    cd = job.get("cooldown") or start_media_cooldown(job.get("ip"), req.format)
    size = os.path.getsize(job["file"])
    return FileResponse(
        job["file"],
        filename=job["name"],
        background=BackgroundTask(cleanup, job_id),
        headers={
            "X-Filename": quote(job["name"]),  # codificado: cabeçalhos HTTP não aceitam acentos
            "X-File-Size": str(size),
            "X-Cooldown": str(cd or 0),
            "Access-Control-Expose-Headers": "X-Filename, X-File-Size, X-Cooldown",
        },
    )


@app.get("/status/{job_id}")
async def status(job_id: str):
    """Estado da tarefa em JSON (o site consulta a cada segundo; funciona através do túnel Cloudflare, que não suporta SSE)."""
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "Tarefa não encontrada.")
    out = {k: job.get(k) for k in ("status", "pct", "phase", "detail", "error", "name")}
    if job.get("manifest") is not None:  # Tape-pB: capítulos do audiobook
        out["manifest"] = job["manifest"]
    return out


@app.get("/progress/{job_id}")
async def progress(job_id: str):
    if job_id not in JOBS:
        raise HTTPException(404, "Tarefa não encontrada.")

    async def stream():
        last = None
        while True:
            job = JOBS.get(job_id)
            if not job:
                yield f"data: {json.dumps({'status': 'cancelled'})}\n\n"
                return
            msg = {k: job.get(k) for k in ("status", "pct", "phase", "detail", "error", "name")}
            if msg != last:
                yield f"data: {json.dumps(msg, ensure_ascii=False)}\n\n"
                last = msg
            if job["status"] in ("done", "error", "cancelled"):
                return
            await asyncio.sleep(0.5)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/download/{job_id}")
async def download_file(job_id: str, request: Request):
    job = JOBS.get(job_id)
    if not job or job.get("status") != "done":
        raise HTTPException(404, "Ficheiro não disponível.")
    cd = 0
    if job.get("format") in ("mp3", "mp4"):
        cd = job.get("cooldown") or start_media_cooldown(job.get("ip") or get_client_ip(request), job["format"])
    return FileResponse(job["file"], filename=job["name"], background=BackgroundTask(cleanup, job_id),
                        headers={"X-Cooldown": str(cd), "Access-Control-Expose-Headers": "X-Cooldown"})


@app.post("/cancel/{job_id}")
async def cancel(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        return {"ok": True}
    job["cancel"] = True
    for k in ("proc",):
        p = job.get(k)
        if p and p.returncode is None:
            try:
                p.kill()
            except ProcessLookupError:
                pass
    b = job.get("browser")
    if b:
        try:
            await b.close()
        except Exception:  # noqa: BLE001
            pass
    t = job.get("task")
    if t and not t.done():
        t.cancel()
    cleanup(job_id)
    return {"ok": True}


# ---------- Tape-pB: texto → audiobook ----------
# Motores (adaptadores), todos sem chave de API:
#   kokoro — Kokoro-82M (kokoro-onnx, Apache-2.0), offline no CPU: voz de SENHORA (pf_dora) e de HOMEM (pm_alex), sotaque PT-BR.
#   piper  — Piper (pt_PT-tugão-medium), offline no CPU: voz "Tugão", PT-PT (o modelo não indica o género).
#   edge   — edge-tts, ONLINE (o texto vai para a Microsoft): Raquel (senhora) e Duarte (homem), PT-PT.
# Vozes verificadas e mapeadas em voices.json (senhora/homem por motor). A extração do PDF e a limpeza do texto
# são feitas no site (pdf.js); aqui chegam capítulos limpos, divididos em parágrafos ("\n\n").
# Narração: pausas entre parágrafos e capítulos, título do capítulo lido, micro-fades nas junções e volume
# normalizado (loudnorm) para não haver saltos entre vozes.
# Variáveis: TTS_ENGINE · PIPER_BIN · PIPER_MODEL_PATH · KOKORO_MODEL_PATH · KOKORO_VOICES_PATH · API_TOKEN ·
#            TTS_MAX_CHARS · JOB_TTL_MINUTES · TTS_MAX_SECONDS · TTS_PAUSE_PARAGRAPH · TTS_PAUSE_CHAPTER (ver .env.example)
import array  # noqa: E402
import importlib.util  # noqa: E402
import wave  # noqa: E402

TTS_ENGINE = os.environ.get("TTS_ENGINE", "auto").strip().lower()  # auto | kokoro | piper | edge (só esse motor)
PIPER_BIN = os.environ.get("PIPER_BIN", "").strip()
_HERE = os.path.dirname(os.path.abspath(__file__))
PIPER_MODEL_PATH = os.environ.get("PIPER_MODEL_PATH", "").strip() or os.path.join(_HERE, "piper", "pt_PT-tugão-medium.onnx")
KOKORO_MODEL_PATH = os.environ.get("KOKORO_MODEL_PATH", "").strip() or os.path.join(_HERE, "kokoro", "kokoro-v1.0.int8.onnx")
KOKORO_VOICES_PATH = os.environ.get("KOKORO_VOICES_PATH", "").strip() or os.path.join(_HERE, "kokoro", "voices-v1.0.bin")
API_TOKEN = os.environ.get("API_TOKEN", "").strip()
TTS_MAX_CHARS = int(os.environ.get("TTS_MAX_CHARS", "800000"))
TTS_JOB_TTL = int(os.environ.get("JOB_TTL_MINUTES", "30")) * 60
TTS_MAX_SECONDS = int(os.environ.get("TTS_MAX_SECONDS", "10800"))
PAUSE_PARAGRAPH = float(os.environ.get("TTS_PAUSE_PARAGRAPH", "0.65"))
PAUSE_CHAPTER = float(os.environ.get("TTS_PAUSE_CHAPTER", "2.0"))
TTS_SEG = 1200  # caracteres por bloco (parágrafos inteiros; RAM baixa e progresso fino)
RATE = 24000    # todo o áudio é juntado a 24 kHz mono 16-bit
TTS_ACTIVE: dict[str, str] = {}

with open(os.path.join(_HERE, "voices.json"), encoding="utf-8") as _fh:
    VOICES = json.load(_fh)["voices"]  # id -> {engine, gender, lang, model_voice, private}


def piper_cmd() -> list[str] | None:
    if PIPER_BIN:
        return [PIPER_BIN]
    if importlib.util.find_spec("piper"):
        return [sys.executable, "-m", "piper"]
    w = shutil.which("piper")
    return [w] if w else None


def _engine_on(name: str) -> bool:
    return TTS_ENGINE in ("auto", name)


def piper_ok() -> bool:
    return _engine_on("piper") and piper_cmd() is not None and os.path.isfile(PIPER_MODEL_PATH)


def kokoro_ok() -> bool:
    return (_engine_on("kokoro") and importlib.util.find_spec("kokoro_onnx") is not None
            and os.path.isfile(KOKORO_MODEL_PATH) and os.path.isfile(KOKORO_VOICES_PATH))


def edge_ok() -> bool:
    return _engine_on("edge") and importlib.util.find_spec("edge_tts") is not None


def ffmpeg_ok() -> bool:
    return shutil.which("ffmpeg") is not None


ENGINE_OK = {"kokoro": kokoro_ok, "piper": piper_ok, "edge": edge_ok}


def voices_available() -> list[str]:
    return [v for v, d in VOICES.items() if ENGINE_OK[d["engine"]]()]


def tts_auth(request: Request):
    if API_TOKEN and request.headers.get("x-api-token", "") != API_TOKEN:
        raise HTTPException(401, "Token em falta ou errado (API_TOKEN).")


def tts_voice(voice: str) -> dict:
    d = VOICES.get((voice or "").lower())
    if not d:
        raise HTTPException(400, f"Voz desconhecida: {voice}")
    if not ENGINE_OK[d["engine"]]():
        raise HTTPException(503, f"A voz {voice} ({d['engine']}) não está instalada neste servidor.")
    return d


# ---------- texto → blocos ----------
_TAG = re.compile(r"\[(?:voz|pausa)\s*:[^\]]*\]", re.I)  # marcações internas: nunca chegam ao motor (não são lidas)


def paragraphs(text: str) -> list[str]:
    return [re.sub(r"\s+", " ", _TAG.sub("", p)).strip() for p in re.split(r"\n\s*\n", text) if _TAG.sub("", p).strip()]


def blocks_of(text: str, size: int = TTS_SEG) -> list[str]:
    """Agrupa parágrafos inteiros em blocos ≤ size; um parágrafo enorme divide-se em frases completas."""
    out = []
    for p in paragraphs(text):
        if len(p) <= size:
            out.append(p)
            continue
        cur = ""
        for s in re.split(r"(?<=[.!?…])\s+", p):
            while len(s) > size:  # frase sem pontuação
                cut = s.rfind(" ", 0, size) or size
                out.append((cur + " " + s[:cut]).strip()); cur = ""; s = s[cut:].strip()
            if cur and len(cur) + len(s) + 1 > size:
                out.append(cur); cur = s
            else:
                cur = f"{cur} {s}".strip()
        if cur:
            out.append(cur)
    return out


# ---------- motores ----------
_kokoro = {"inst": None}
_kokoro_lock = threading.Lock()


def _kokoro_synth(text: str, model_voice: str, speed: float):
    with _kokoro_lock:  # um modelo carregado (≈300 MB de RAM) e uma síntese de cada vez
        if _kokoro["inst"] is None:
            from kokoro_onnx import Kokoro  # noqa: PLC0415
            _kokoro["inst"] = Kokoro(KOKORO_MODEL_PATH, KOKORO_VOICES_PATH)
        samples, sr = _kokoro["inst"].create(text, voice=model_voice, speed=speed, lang="pt-br")
    return samples, sr


def _write_wav_float(path: str, samples, sr: int):
    import numpy as np  # noqa: PLC0415 (vem com o kokoro-onnx)
    pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes()
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm)


async def _proc(job, cmd, stdin: bytes | None = None, timeout: float = 900):
    p = await asyncio.create_subprocess_exec(*cmd, stdin=asyncio.subprocess.PIPE if stdin is not None else None,
                                             stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE, **NO_WINDOW)
    if job is not None:
        job["proc"] = p
    try:
        _, err = await asyncio.wait_for(p.communicate(stdin), timeout)
    except asyncio.TimeoutError:
        p.kill()
        raise RuntimeError("A síntese demorou demasiado.")
    if p.returncode != 0:
        lines = (err or b"").decode(errors="ignore").strip().splitlines()
        raise RuntimeError(lines[-1] if lines else "Falha na síntese.")


async def synth_block(job, voice: dict, text: str, out_base: str, speed: float = 1.0) -> str:
    """Sintetiza um bloco com a voz pedida; devolve o ficheiro (wav no kokoro/piper, mp3 no edge)."""
    eng = voice["engine"]
    if eng == "kokoro":
        out = out_base + ".wav"
        samples, sr = await asyncio.to_thread(_kokoro_synth, text, voice["model_voice"], max(0.5, min(2.0, speed)))
        await asyncio.to_thread(_write_wav_float, out, samples, sr)
        return out
    if eng == "piper":
        out = out_base + ".wav"
        await _proc(job, piper_cmd() + ["-m", PIPER_MODEL_PATH, "-f", out, "--length-scale", f"{1 / max(0.5, speed):.3f}"], stdin=text.encode("utf-8"))
        return out
    return await _edge_corrida(text, voice["model_voice"], out_base, speed)


# ---------- montagem do áudio (pausas, micro-fades) ----------
async def to_pcm(job, path: str) -> tuple[array.array, int]:
    """Lê um bloco como PCM 16-bit mono. Com ffmpeg tudo passa a 24 kHz; sem ffmpeg só WAV (taxa original)."""
    if ffmpeg_ok():
        raw = path + ".raw"
        await _proc(job, ["ffmpeg", "-y", "-v", "error", "-i", path, "-ac", "1", "-ar", str(RATE), "-f", "s16le", raw])
        a = array.array("h"); a.frombytes(open(raw, "rb").read()); os.remove(raw)
        return a, RATE
    with wave.open(path, "rb") as r:
        a = array.array("h"); a.frombytes(r.readframes(r.getnframes()))
        return a, r.getframerate()


def fade(a: array.array, sr: int, ms: float = 18.0):
    """Micro-fade de entrada e saída (evita estalos nas junções com silêncio)."""
    n = min(len(a) // 2, int(sr * ms / 1000))
    for i in range(n):
        g = i / n
        a[i] = int(a[i] * g); a[-1 - i] = int(a[-1 - i] * g)
    return a


def trim(a: array.array, sr: int, thr: int = 300) -> array.array:
    """Corta silêncio a mais no início/fim do bloco (as pausas passam a ser só as configuradas)."""
    i, j = 0, len(a)
    while i < j and abs(a[i]) < thr:
        i += 1
    while j > i and abs(a[j - 1]) < thr:
        j -= 1
    pad = int(sr * 0.06)
    return a[max(0, i - pad):min(len(a), j + pad)]


class TtsChapter(BaseModel):
    title: str = ""
    text: str


class TtsJobReq(BaseModel):
    title: str = "Audiobook"
    voice: str = "dora"           # ver voices.json: dora/alex (kokoro), tugao (piper), raquel/duarte (edge)
    format: str = "mp3"           # mp3 | m4b | wav
    bitrate: int = 64             # 64 (MODO BUNKER) | 128 (QUALIDADE)
    channels: int = 1             # 1 mono | 2 estéreo
    speed: float = 1.0            # ritmo de narração (0.8–1.2; audiobooks soam bem a 0.92–1.0)
    read_titles: bool = True      # lê o título de cada capítulo
    pause_paragraph: float = PAUSE_PARAGRAPH
    pause_chapter: float = PAUSE_CHAPTER
    chapters: list[TtsChapter]


class TtsPreviewReq(BaseModel):
    text: str
    voice: str = "dora"
    speed: float = 1.0


OUTRA_VOZ = {"raquel": "duarte", "duarte": "raquel"}


async def tts_worker(job_id: str, req: TtsJobReq, voice: dict, reserva: bool = False):
    job = JOBS[job_id]
    d = job["dir"]
    tasks: dict = {}
    trocar = ""
    try:
        chapters = [c for c in req.chapters if c.text.strip()]
        plans = []
        for c in chapters:
            bl = blocks_of(c.text)
            if req.read_titles and c.title.strip():
                bl = [("T", re.sub(r"\s+", " ", c.title).strip().rstrip(".") + ".")] + [("P", b) for b in bl]
            else:
                bl = [("P", b) for b in bl]
            plans.append(bl)
        total = sum(len(p) for p in plans) or 1
        done = 0
        pp = max(0.0, min(3.0, req.pause_paragraph)); pc = max(0.0, min(6.0, req.pause_chapter))
        raw_path = os.path.join(d, "livro.raw")
        sr_all = None; frames = 0; ch_meta = []
        # vozes online: pede 4 blocos de cada vez (a espera é da internet, não do processador); as locais, um de cada vez
        flat = [(txt, os.path.join(d, f"b{ci:03d}_{bi:04d}")) for ci, plan in enumerate(plans) for bi, (_, txt) in enumerate(plan)]
        ahead = 4 if voice["engine"] == "edge" else 1
        with open(raw_path, "wb") as fo:
            for ci, (c, plan) in enumerate(zip(chapters, plans)):
                start = frames
                for bi, (kind, txt) in enumerate(plan):
                    if job.get("cancel"):
                        return
                    setp(job, 2 + done / total * 86, f"Síntese capítulo {ci + 1}/{len(chapters)}", c.title or "")
                    for k in range(done, min(done + ahead, len(flat))):
                        if k not in tasks:
                            tasks[k] = asyncio.create_task(synth_block(job, voice, *flat[k], req.speed))
                    f = await tasks.pop(done)
                    a, sr = await to_pcm(job, f); os.remove(f)
                    sr_all = sr_all or sr
                    a = fade(trim(a, sr), sr)
                    gap = (1.1 if kind == "T" else pp) if bi < len(plan) - 1 else (pc if ci < len(chapters) - 1 else 0.0)
                    a.extend([0] * int(sr * gap))
                    fo.write(a.tobytes()); frames += len(a); done += 1
                ch_meta.append({"title": c.title or f"Capítulo {ci + 1}", "start": round(start / (sr_all or RATE), 2)})
        sr_all = sr_all or RATE
        duration = frames / sr_all
        setp(job, 90, "A juntar áudio…")
        name = safe_name(req.title, "audiobook")
        fmt = req.format if req.format in ("mp3", "m4b", "wav") else "mp3"
        if not ffmpeg_ok():
            fmt = "wav"
        out = os.path.join(d, f"livro.{fmt}")
        if not ffmpeg_ok():
            with wave.open(out, "wb") as w, open(raw_path, "rb") as fi:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr_all); w.writeframes(fi.read())
        else:
            ac = "2" if req.channels == 2 else "1"
            br = f"{128 if req.bitrate >= 128 else 64}k"
            args = ["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(sr_all), "-ac", "1", "-i", raw_path]
            norm = ["-af", "loudnorm=I=-18:TP=-1.5:LRA=11"]  # volume uniforme (voz falada)
            if fmt == "m4b":
                meta = os.path.join(d, "meta.txt")
                with open(meta, "w", encoding="utf-8") as fh:
                    fh.write(f";FFMETADATA1\ntitle={_meta_escape(req.title)}\nartist=Tape-pB\ngenre=Audiobook\n")
                    for k, m in enumerate(ch_meta):
                        end = ch_meta[k + 1]["start"] if k + 1 < len(ch_meta) else duration
                        fh.write(f"[CHAPTER]\nTIMEBASE=1/1000\nSTART={int(m['start'] * 1000)}\nEND={int(end * 1000)}\ntitle={_meta_escape(m['title'])}\n")
                args += ["-i", meta, "-map_metadata", "1", "-map_chapters", "1", "-map", "0:a", *norm, "-ar", "44100", "-c:a", "aac", "-b:a", br, "-ac", ac, "-movflags", "+faststart", "-f", "mp4"]
            elif fmt == "mp3":
                args += [*norm, "-ar", "44100", "-c:a", "libmp3lame", "-b:a", br, "-ac", ac, "-metadata", f"title={req.title}", "-metadata", "artist=Tape-pB"]
            else:
                args += [*norm, "-ac", ac]
            setp(job, 93, "A normalizar o volume…")
            await _proc(job, args + [out], timeout=TTS_MAX_SECONDS)
        os.remove(raw_path)
        job.update(file=out, name=f"{name}.{fmt}", status="done", pct=100, phase="Pronto", done_at=time.time(),
                   manifest={"title": req.title, "format": fmt, "duration": round(duration, 2), "chapters": ch_meta,
                             "engine": voice["engine"], "voice": req.voice})
    except asyncio.CancelledError:
        raise
    except Exception as e:  # noqa: BLE001
        outra = None if reserva or job.get("cancel") else OUTRA_VOZ.get(req.voice.lower())
        if outra and voice["engine"] == "edge" and job.get("pct", 0) < 90:
            trocar = outra  # a voz pedida não responde: faz o livro todo com a outra, para não mudar de voz a meio
        else:
            job.update(status="error", error="A voz online não respondeu. Tenta mais tarde." if voice["engine"] == "edge" and job.get("pct", 0) < 90 else str(e) or "Falha na síntese.", done_at=time.time())
    finally:
        for x in tasks.values():
            x.cancel()
        await asyncio.gather(*tasks.values(), return_exceptions=True)
        if not trocar and TTS_ACTIVE.get(job.get("ip")) == job_id:
            TTS_ACTIVE.pop(job.get("ip"), None)
    if trocar:
        await tts_worker(job_id, req.model_copy(update={"voice": trocar}), VOICES[trocar], True)


def _meta_escape(v: str) -> str:
    return re.sub(r"([=;#\\\n])", r"\\\1", v)


def tts_check() -> dict:
    """Diagnóstico: o que está instalado e que vozes de senhora/homem estão mesmo disponíveis."""
    inst = {
        "ffmpeg": ffmpeg_ok(), "kokoro": kokoro_ok(), "piper": piper_ok(), "edge": edge_ok(),
        "kokoro_model": os.path.isfile(KOKORO_MODEL_PATH), "piper_model": os.path.isfile(PIPER_MODEL_PATH),
    }
    avail = voices_available()
    by = {g: [v for v in avail if VOICES[v]["gender"] == g] for g in ("female", "male")}
    missing = []
    if not inst["kokoro"]:
        missing.append("Kokoro (senhora/homem offline): local/setup_vozes.ps1 ou local/setup_vozes.sh")
    if not inst["piper"]:
        missing.append("Piper (Tugão offline): local/setup_vozes.ps1 ou local/setup_vozes.sh")
    if not inst["ffmpeg"]:
        missing.append("ffmpeg (MP3/M4B, pausas e volume): winget install Gyan.FFmpeg / apt install ffmpeg")
    return {"installed": inst, "voices": {v: VOICES[v] for v in avail}, "female": by["female"], "male": by["male"],
            "warnings": [f"Sem voz de {'senhora' if g == 'female' else 'homem'} neste servidor." for g in by if not by[g]], "install": missing}


@app.get("/tts/health")
async def tts_health():
    avail = voices_available()
    return {
        "status": "ok", "host": "pc" if COOKIES_BROWSER else "cloud", "engine": TTS_ENGINE,
        "kokoro": kokoro_ok(), "piper": piper_ok(), "edge": edge_ok(), "ffmpeg": ffmpeg_ok(), "token": bool(API_TOKEN),
        "voices": avail, "voice_info": {v: {k: VOICES[v][k] for k in ("engine", "gender", "lang", "private")} for v in avail},
        "max_chars": TTS_MAX_CHARS,
    }


@app.get("/tts/check")
async def tts_check_route():
    return tts_check()


@app.post("/tts/preview")
async def tts_preview(req: TtsPreviewReq, request: Request):
    """Pré-escuta (~10–15 s): devolve o áudio dos primeiros ~220 caracteres."""
    tts_auth(request)
    voice = tts_voice(req.voice)
    text = _TAG.sub("", req.text).strip()[:420]
    m = re.match(r"^(.{120,280}?[.!?…])\s", text + " ", re.S)
    text = re.sub(r"\s+", " ", (m.group(1) if m else text[:260])).strip()
    if not text:
        raise HTTPException(400, "Sem texto.")
    d = os.path.join(TMP, "prev-" + uuid.uuid4().hex)
    os.makedirs(d, exist_ok=True)
    try:
        f = await synth_block(None, voice, text, os.path.join(d, "p"), req.speed)
        if f.endswith(".wav") and ffmpeg_ok():
            mp3 = os.path.join(d, "p.mp3")
            await _proc(None, ["ffmpeg", "-y", "-v", "error", "-i", f, "-af", "loudnorm=I=-18:TP=-1.5:LRA=11", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "64k", "-ac", "1", mp3]); f = mp3
    except HTTPException:
        raise
    except Exception as e:  # noqa: BLE001
        shutil.rmtree(d, ignore_errors=True)
        raise HTTPException(500, str(e) or "Falha na pré-escuta.")
    return FileResponse(f, media_type="audio/mpeg" if f.endswith(".mp3") else "audio/wav",
                        background=BackgroundTask(shutil.rmtree, d, True))


# ================= IronWave: notícias ao minuto e locução =================
# O GitHub só recolhe notícias algumas vezes por dia; a rádio precisa delas à hora certa, por isso lê aqui os RSS (cache de 8 min).
_RN = "https://www.noticiasaominuto.com/rss/"
_RT = "https://www.rtp.pt/noticias/rss/"
RADIO_FEEDS = [  # (jornal, endereço, tema; "" = a app escolhe o tema pelo texto)
    ("RTP", _RT + "pais", ""), ("Notícias ao Minuto", _RN + "pais", ""), ("Notícias ao Minuto", _RN + "ultima-hora", ""),
    ("RTP", _RT + "mundo", "internacional"), ("RTP", _RT + "politica", "politica"), ("Notícias ao Minuto", _RN + "politica", "politica"),
    ("RTP", _RT + "economia", "economia"), ("ECO", "https://eco.sapo.pt/feed/", "economia"),
    ("RTP", _RT + "desporto", "desporto"), ("Notícias ao Minuto", _RN + "desporto", "desporto"),
    ("RTP", _RT + "cultura", "cultura"), ("Notícias ao Minuto", _RN + "cultura", "cultura"),
    ("SAPO Tek", "https://tek.sapo.pt/rss", "ciencia"), ("Notícias ao Minuto", _RN + "tech", "ciencia"),
]
_feed_cache: dict = {}  # endereço -> (hora, notícias)
_RTAG = re.compile(r"<[^>]+>")


_SEC = {"mundo": "internacional", "politica": "politica", "economia": "economia", "desporto": "desporto", "cultura": "cultura", "tech": "ciencia"}


def _limpa(t: str) -> str:
    t = re.sub(r"\s+", " ", _RTAG.sub(" ", html.unescape(html.unescape(t)))).strip()
    return re.sub(r"\s*(O conteúdo .* aparece primeiro em|The post .* appeared first on).*$", "", t).strip()  # rodapé do WordPress


def _rss_text(item: str, name: str) -> str:
    m = re.search(rf"<{name}[^>]*>(.*?)</{name}>", item, re.S | re.I)
    t = re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", m.group(1), flags=re.S) if m else ""
    return _limpa(t)


def _rss_date(s: str) -> float:
    try:
        return parsedate_to_datetime(s).timestamp()
    except (TypeError, ValueError, IndexError):
        pass
    try:  # Notícias ao Minuto: "2026-12-28 09:41:29", hora de Lisboa
        d = datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return 0
    try:
        return d.replace(tzinfo=ZoneInfo("Europe/Lisbon")).timestamp()
    except Exception:  # noqa: BLE001 (sistema sem fusos horários)
        return d.replace(tzinfo=timezone.utc).timestamp()


def _rss(fonte: str, url: str, tema: str = "", local: bool = False) -> list[dict]:
    hit = _feed_cache.get(url)
    if hit and time.time() - hit[0] < 480:
        return hit[1]
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; rss-reader)"})
        with urllib.request.urlopen(req, timeout=12) as r:
            raw = r.read(3_000_000)
    except (OSError, ValueError, http.client.HTTPException):
        return hit[1] if hit and time.time() - hit[0] < 3600 else []
    enc = "latin-1" if re.search(rb"encoding=[\"'](iso-8859|latin|windows-1252)", raw[:200], re.I) else "utf-8"
    out, now = [], time.time()
    for it in re.findall(r"<item[\s>].*?</item>", raw.decode(enc, "replace"), re.S | re.I)[:40]:
        titulo, quem = _rss_text(it, "title"), _rss_text(it, "source")
        google = "news.google.com" in url
        if google and quem and titulo.endswith(" - " + quem):
            titulo = titulo[:-len(quem) - 3]
        data, link = _rss_date(_rss_text(it, "pubDate") or _rss_text(it, "dc:date")), _rss_text(it, "link")
        resumo = "" if google else _rss_text(it, "description")
        if not google and len(resumo) < 40:  # sem resumo: o 1.º parágrafo do texto
            resumo = next((t for t in map(_limpa, re.findall(r"<p[^>]*>(.*?)</p>", it, re.S | re.I)[:4]) if len(t) > 60), resumo)
        sec = re.match(r"https?://[^/]*noticiasaominuto\.com/([a-z-]+)/", link)
        if sec and sec.group(1) in ("fama", "lifestyle", "casa", "auto"):
            continue
        if titulo and link.startswith("http") and now - 12 * 3600 < data < now + 600:
            out.append({"title": titulo[:220], "summary": resumo[:700], "url": link, "date": int(data * 1000),
                        "source": quem if google and quem else fonte, "tema": (_SEC.get(sec.group(1), tema) if sec else tema), "local": local})
    if len(_feed_cache) > 120:
        _feed_cache.pop(next(iter(_feed_cache)))
    _feed_cache[url] = (now, out)
    return out


@app.get("/radio/noticias")
def radio_noticias(cidade: str = "", area: str = ""):
    """Notícias das últimas 12 h para o noticiário da IronWave: nacionais por tema e as da cidade do ouvinte."""
    nome = re.sub(r"[^\w\s'-]", "", cidade).strip()[:40]
    feeds = [(f, u, t, False) for f, u, t in RADIO_FEEDS]
    if nome:
        feeds.append(("Google News", "https://news.google.com/rss/search?q=" + quote(f'"{nome}" when:12h') + "&hl=pt-PT&gl=PT&ceid=PT:pt-150", "", True))
    if area in ("BRG", "VCT"):
        feeds.append(("O Minho", "https://ominho.pt/feed/", "", True))
    with ThreadPoolExecutor(8) as ex:
        itens = [n for lista in ex.map(lambda f: _rss(*f), feeds) for n in lista]
    return {"generated": int(time.time() * 1000), "itens": itens}


class RadioVozReq(BaseModel):
    text: str
    voz: str = "duarte"
    ritmo: float = 1.0


RADIO_VOZ_DIR = os.path.join(TMP, "radio-voz")
_radio_voz_sem = asyncio.Semaphore(4)
_radio_voz_locks: dict[str, asyncio.Lock] = {}


async def _edge_corrida(text: str, model: str, base: str, ritmo: float) -> str:
    """A voz online às vezes emperra: se não acabar a tempo (5 s; mais nos textos longos), parte outro pedido ao lado e vale o primeiro que chegar (até 4)."""
    import edge_tts  # noqa: PLC0415
    rate, espera, falha, prazo = f"{round((ritmo - 1) * 100):+d}%", set(), None, max(5, len(text) / 80)

    async def um(k: int) -> str:
        f = f"{base}-{k}.mp3"
        await edge_tts.Communicate(text, model, rate=rate).save(f)
        if not os.path.getsize(f):
            raise RuntimeError("sem áudio")
        return f

    try:
        for k in range(4):
            espera.add(asyncio.create_task(um(k)))
            fim = time.monotonic() + prazo * (1 if k < 3 else 4)
            while espera and time.monotonic() < fim:
                feitas, espera = await asyncio.wait(espera, timeout=fim - time.monotonic(), return_when=asyncio.FIRST_COMPLETED)
                for t in feitas:
                    if not t.exception():
                        return t.result()
                    falha = t.exception()
        raise falha or RuntimeError("A voz não respondeu a tempo.")
    finally:
        for t in espera:
            t.cancel()


@app.post("/radio/voz")
async def radio_voz(req: RadioVozReq):
    """Uma fala do noticiário, inteira. A mesma fala pedida por vários ouvintes só é gravada uma vez (guardada 3 h)."""
    text = re.sub(r"\s+", " ", req.text).strip()
    if not 2 <= len(text) <= 900 or req.voz not in ("raquel", "duarte"):
        raise HTTPException(400, "Fala inválida.")
    voice, ritmo = tts_voice(req.voz), max(0.85, min(1.15, req.ritmo))
    key = hashlib.sha256(f"{req.voz}|{ritmo:.2f}|{text}".encode()).hexdigest()[:32]
    out = os.path.join(RADIO_VOZ_DIR, key + ".mp3")
    async with _radio_voz_locks.setdefault(key, asyncio.Lock()):
        if not os.path.isfile(out):
            os.makedirs(RADIO_VOZ_DIR, exist_ok=True)
            for f in os.scandir(RADIO_VOZ_DIR):
                if time.time() - f.stat().st_mtime > 3 * 3600:
                    os.remove(f.path)
            try:
                async with _radio_voz_sem:
                    tmp = await _edge_corrida(text, voice["model_voice"], out[:-4], ritmo)
                os.replace(tmp, out)
            except Exception as e:  # noqa: BLE001
                raise HTTPException(502, "A voz não respondeu.") from e
    if len(_radio_voz_locks) > 500:
        _radio_voz_locks.clear()
    with open(out, "rb") as fh:
        return Response(fh.read(), media_type="audio/mpeg")


@app.post("/tts/job")
async def tts_job(req: TtsJobReq, request: Request):
    tts_auth(request)
    voice = tts_voice(req.voice)
    chars = sum(len(c.text) for c in req.chapters)
    if not chars:
        raise HTTPException(400, "Sem texto para converter.")
    if chars > TTS_MAX_CHARS:
        raise HTTPException(413, f"Texto demasiado grande ({chars} caracteres; máximo {TTS_MAX_CHARS}).")
    ip = get_client_ip(request)
    old = TTS_ACTIVE.get(ip)
    if old and JOBS.get(old, {}).get("status") == "running":
        raise HTTPException(429, "Já tens um audiobook a converter. Espera ou cancela.")
    job_id = uuid.uuid4().hex
    d = os.path.join(TMP, job_id)
    os.makedirs(d, exist_ok=True)
    JOBS[job_id] = {"status": "running", "pct": 0, "phase": "A preparar…", "detail": "", "error": "", "name": "",
                    "dir": d, "created": time.time(), "ip": ip, "format": "tts", "ttl": TTS_JOB_TTL, "max": TTS_MAX_SECONDS}
    TTS_ACTIVE[ip] = job_id
    JOBS[job_id]["task"] = asyncio.create_task(tts_worker(job_id, req, voice))
    return {"job_id": job_id, "engine": voice["engine"]}


if __name__ == "__main__" and len(sys.argv) > 1 and sys.argv[1] == "--check":
    print(json.dumps(tts_check(), ensure_ascii=False, indent=2))
    sys.exit(0)


@app.on_event("startup")
async def janitor():
    if not COOKIES_BROWSER:
        await asyncio.to_thread(ensure_master_cookies)

    async def loop():
        while True:
            now = time.time()
            for jid, j in list(JOBS.items()):
                if now - j.get("done_at", j["created"]) > j.get("ttl", TTL) and j["status"] != "running":
                    cleanup(jid)
                elif now - j["created"] > j.get("max", MAX_SECONDS) + TTL:
                    await cancel(jid)
            for ip in list(REQ_HISTORY.keys()):
                REQ_HISTORY[ip] = [t for t in REQ_HISTORY[ip] if now - t < 60]
                if not REQ_HISTORY[ip]:
                    del REQ_HISTORY[ip]
            for key, until in list(MEDIA_COOLDOWN.items()):
                if until <= now:
                    del MEDIA_COOLDOWN[key]
            for ip, last in list(MEDIA_ACTIVE.items()):
                if now - last >= ACTIVE_WINDOW:
                    del MEDIA_ACTIVE[ip]
            for d in os.listdir(TMP):
                if d not in JOBS:
                    shutil.rmtree(os.path.join(TMP, d), ignore_errors=True)
            await asyncio.sleep(60)

    asyncio.create_task(loop())


# ---------- Passagem para a NVIDIA (NIM) ----------
# A API da NVIDIA (integrate.api.nvidia.com) não envia cabeçalhos CORS, por isso o browser não a pode chamar.
# Esta rota só reencaminha os pedidos do assistente da app: a chave nvapi-… vem em cada pedido e não é guardada
# nem escrita nos registos. Só dois caminhos são permitidos (lista de modelos e conversa).
NVIDIA_API = "https://integrate.api.nvidia.com/v1/"
NV_HISTORY: dict[str, list[float]] = {}


@app.api_route("/ai/nvidia/{path:path}", methods=["GET", "POST"])
async def nvidia_proxy(path: str, request: Request):
    if path not in ("models", "chat/completions"):
        raise HTTPException(404, "Caminho não permitido.")
    auth = request.headers.get("authorization", "")
    if not re.match(r"(?i)^bearer nvapi-[A-Za-z0-9_\-]{20,}$", auth):
        raise HTTPException(401, "Chave NVIDIA em falta ou inválida (nvapi-...).")
    ip = get_client_ip(request)
    now = time.time()
    hist = [t for t in NV_HISTORY.get(ip, []) if now - t < 60]
    if len(hist) >= 40:
        raise HTTPException(429, "Demasiados pedidos. Espera um minuto.")
    NV_HISTORY[ip] = hist + [now]
    body = None
    if request.method == "POST":
        body = await request.body()
        if len(body) > 2_000_000:
            raise HTTPException(413, "Pedido demasiado grande.")
    req = urllib.request.Request(NVIDIA_API + path, data=body, method=request.method, headers={
        "Authorization": auth, "Content-Type": "application/json",
        "Accept": request.headers.get("accept", "application/json"), "User-Agent": "SteelDeck",
    })
    try:
        resp = await asyncio.to_thread(urllib.request.urlopen, req, timeout=120)
    except urllib.error.HTTPError as e:
        return Response(e.read(), status_code=e.code, media_type=e.headers.get("content-type", "application/json"))
    except Exception:
        raise HTTPException(502, "Sem ligação à NVIDIA.")

    def gen():
        try:
            while True:
                chunk = resp.read1(8192) if hasattr(resp, "read1") else resp.read(8192)
                if not chunk:
                    break
                yield chunk
        finally:
            resp.close()

    return StreamingResponse(gen(), status_code=resp.status, media_type=resp.headers.get("content-type", "application/json"),
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ---------- SteelCine+: vídeos do PC de casa (streaming privado) ----------
# Só existe no servidor em casa e só quando há pastas em "videos_dir" (alloy_config.json). No Render responde 404.
# O nome e a senha ficam só no PC, num ficheiro à parte (CINE_STATE), com a senha em scrypt. Enquanto esse ficheiro não
# existe vale o acesso inicial, que serve apenas para criar a senha definitiva; depois nunca mais é aceite.
# Senha esquecida: apagar o ficheiro no PC.
CINE_DIRS = [d for d in os.environ.get("ALLOY_VIDEOS_DIR", "").split(os.pathsep) if d.strip()]
CINE_STATE = os.environ.get("ALLOY_CINE_STATE", "").strip()
CINE_FIRST = ("Mr.Steel", "admin")
CINE_EXT = {".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska",
            ".mov": "video/quicktime", ".ogv": "video/ogg", ".avi": "video/x-msvideo", ".ts": "video/mp2t", ".3gp": "video/3gpp"}
CINE_SUBS = (".srt", ".vtt", ".ass", ".ssa")
CINE_IMG = (".jpg", ".jpeg", ".png", ".webp")
CINE_COVER = ("capa", "cover", "poster", "folder")
CINE_SESSION = 30 * 86400   # sessão
CINE_LINK = 12 * 3600       # link de um vídeo
CINE_LOCK = threading.Lock()
_cine_setup: dict[str, float] = {}         # autorização de uso único para criar a senha (15 min)
_cine_fails: dict[str, list[float]] = {}   # ip -> tentativas erradas ("*" = todos)
_cine_cache: dict = {"at": 0.0, "items": {}}


class CineLogin(BaseModel):
    name: str
    password: str


class CineAccess(BaseModel):
    name: str
    password: str
    current: str = ""


def _cine_on():
    if not (COOKIES_BROWSER and CINE_DIRS and CINE_STATE):
        raise HTTPException(404, "Not Found")


def _cine_load():
    """Acesso guardado, ou None se ainda não foi criado. Ficheiro estragado dá erro (nunca volta ao acesso inicial)."""
    if not os.path.exists(CINE_STATE):
        return None
    try:
        with open(CINE_STATE, encoding="utf-8") as f:
            st = json.load(f)
        return st if all(k in st for k in ("name", "salt", "hash", "secret", "tokens")) else 1 / 0
    except Exception:
        raise HTTPException(500, "O ficheiro de acesso no PC está estragado.")


def _cine_save(st: dict):
    tmp = CINE_STATE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f)
    os.replace(tmp, CINE_STATE)


def _cine_hash(pwd: str, salt: str) -> str:
    return hashlib.scrypt(pwd.encode(), salt=bytes.fromhex(salt), n=2 ** 14, r=8, p=1).hex()


def _cine_same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def _cine_name(n: str) -> str:
    return n.strip().casefold()


def _cine_guard(ip: str):
    now = time.time()
    for key, limit, window in ((ip, 5, 900), ("*", 60, 3600)):
        _cine_fails[key] = [t for t in _cine_fails.get(key, []) if now - t < window]
        if len(_cine_fails[key]) >= limit:
            raise HTTPException(429, "Demasiadas tentativas. Espera 15 minutos.")


def _cine_fail(ip: str):
    for key in (ip, "*"):
        _cine_fails.setdefault(key, []).append(time.time())


def _cine_token(st: dict) -> str:
    now = time.time()
    tok = secrets.token_urlsafe(32)
    st["tokens"] = {k: v for k, v in st["tokens"].items() if v > now}
    st["tokens"][hashlib.sha256(tok.encode()).hexdigest()] = now + CINE_SESSION
    return tok


def _cine_bearer(request: Request) -> str:
    h = request.headers.get("authorization", "")
    return h[7:].strip() if h.lower().startswith("bearer ") else ""


def _cine_auth(request: Request) -> dict:
    _cine_on()
    st = _cine_load()
    tok = _cine_bearer(request)
    if not st or not tok or st["tokens"].get(hashlib.sha256(tok.encode()).hexdigest(), 0) < time.time():
        raise HTTPException(401, "Sessão terminada. Entra outra vez.")
    return st


@app.post("/cine/login")
def cine_login(req: CineLogin, request: Request):
    _cine_on()
    ip = get_client_ip(request)
    with CINE_LOCK:
        _cine_guard(ip)
        st = _cine_load()
        if st is None:
            ok = _cine_same(_cine_name(req.name), _cine_name(CINE_FIRST[0])) and _cine_same(req.password, CINE_FIRST[1])
        else:
            ok = _cine_same(_cine_hash(req.password[:200], st["salt"]), st["hash"])
            ok = _cine_same(_cine_name(req.name), _cine_name(st["name"])) and ok
        if not ok:
            _cine_fail(ip)
            raise HTTPException(401, "Nome ou senha errados.")
        _cine_fails.pop(ip, None)
        if st is None:
            tok = secrets.token_urlsafe(32)
            _cine_setup.clear()
            _cine_setup[tok] = time.time() + 900
            return {"setup": True, "token": tok}
        tok = _cine_token(st)
        _cine_save(st)
        return {"setup": False, "token": tok, "name": st["name"]}


@app.post("/cine/access")
def cine_access(req: CineAccess, request: Request):
    """Cria o acesso definitivo (primeira vez) ou muda-o (pede a senha atual). Termina todas as outras sessões."""
    _cine_on()
    ip = get_client_ip(request)
    name, pwd = req.name.strip(), req.password
    with CINE_LOCK:
        _cine_guard(ip)
        st = _cine_load()
        if st is None:
            if _cine_setup.get(_cine_bearer(request), 0) < time.time():
                raise HTTPException(401, "Sessão terminada. Entra outra vez.")
        else:
            _cine_auth(request)
            if not _cine_same(_cine_hash(req.current[:200], st["salt"]), st["hash"]):
                _cine_fail(ip)
                raise HTTPException(403, "A senha atual está errada.")
        if not 2 <= len(name) <= 40:
            raise HTTPException(400, "O nome tem de ter entre 2 e 40 letras.")
        if not 8 <= len(pwd) <= 200:
            raise HTTPException(400, "A senha tem de ter pelo menos 8 caracteres.")
        if CINE_FIRST[1] in pwd.casefold() or _cine_name(pwd) == _cine_name(name):
            raise HTTPException(400, "Escolhe outra senha: não pode ter «admin» nem ser igual ao nome.")
        salt = secrets.token_hex(16)
        new = {"name": name, "salt": salt, "hash": _cine_hash(pwd, salt), "secret": secrets.token_hex(32), "tokens": {}}
        tok = _cine_token(new)
        _cine_save(new)
        _cine_setup.clear()
    return {"token": tok, "name": name}


@app.post("/cine/logout")
def cine_logout(request: Request):
    with CINE_LOCK:
        st = _cine_auth(request)
        st["tokens"].pop(hashlib.sha256(_cine_bearer(request).encode()).hexdigest(), None)
        _cine_save(st)
    return {"ok": True}


def _cine_scan(force: bool = False) -> dict:
    """id -> vídeo, por pasta. Só ficheiros dentro das pastas escolhidas (atalhos para fora são ignorados).
    A mesma cópia em duas pastas (igual caminho e tamanho) aparece uma vez: vale a da primeira pasta
    (com a capa da outra, se não tiver). Cache de 60 s."""
    if not force and time.time() - _cine_cache["at"] < 60:
        return _cine_cache["items"]
    items: dict = {}
    seen: dict = {}
    for root in CINE_DIRS:
        base = os.path.realpath(root)
        for cur, dirs, files in os.walk(base):
            dirs[:] = [d for d in dirs if not d.startswith((".", "$"))]
            subs = [f for f in files if f.lower().endswith(CINE_SUBS)]
            imgs = {os.path.splitext(f)[0].lower(): os.path.join(cur, f) for f in sorted(files, reverse=True) if f.lower().endswith(CINE_IMG) and not f.startswith(".")}
            # capa da pasta: capa/cover/poster/folder; senão a primeira imagem (na pasta principal não: pode ter cartazes soltos)
            cover = next((imgs[n] for n in CINE_COVER if n in imgs), None) or (imgs[min(imgs)] if imgs and cur != base else None)
            for f in files:
                stem, ext = os.path.splitext(f)
                path = os.path.join(cur, f)
                if ext.lower() not in CINE_EXT or f.startswith("."):
                    continue
                try:
                    if os.path.commonpath([base, os.path.realpath(path)]) != base:
                        continue
                    size = os.path.getsize(path)
                except (OSError, ValueError):
                    continue
                rel = os.path.relpath(path, base)
                own = stem.lower() in imgs
                pic = imgs.get(stem.lower()) or cover
                same = seen.get((rel.lower(), size))
                if same:
                    if pic and not same["cover"]:
                        same.update(cover=pic, own=own)
                    continue
                folder = os.path.dirname(rel).replace(os.sep, " / ") or os.path.basename(base) or base
                mine = sorted(s for s in subs if os.path.splitext(s)[0].lower() == stem.lower() or s.lower().startswith(stem.lower() + "."))
                items[hashlib.sha256(path.encode("utf-8", "surrogatepass")).hexdigest()[:20]] = seen[(rel.lower(), size)] = {
                    "path": path, "name": f, "folder": folder, "size": size, "type": CINE_EXT[ext.lower()], "subs": mine,
                    "cover": pic, "own": own}
    _cine_cache.update(at=time.time(), items=items)
    return items


def _cine_item(vid: str) -> dict:
    it = _cine_scan().get(vid)
    if not it or not os.path.isfile(it["path"]):
        raise HTTPException(404, "Esse vídeo já não está no PC.")
    return it


def _cine_sig(st: dict, vid: str, exp: int) -> str:
    return hmac.new(bytes.fromhex(st["secret"]), f"{vid}|{exp}".encode(), hashlib.sha256).hexdigest()[:40]


@app.get("/cine/list")
def cine_list(request: Request, refresh: bool = False):
    st = _cine_auth(request)
    items = _cine_scan(refresh)
    missing = [os.path.basename(d.rstrip("\\/")) or d for d in CINE_DIRS if not os.path.isdir(d)]
    exp = (int(time.time()) // 86400 + 2) * 86400   # o mesmo endereço o dia todo: o browser não volta a descarregar as capas
    return {"name": st["name"], "missing": missing,
            "videos": [{"id": k, "name": v["name"], "folder": v["folder"], "size": v["size"], "subs": v["subs"],
                        **({"cover": f"/cine/cover/{k}/{exp}/{_cine_sig(st, 'capa:' + k, exp)}", "own": v["own"]} if v["cover"] else {})} for k, v in items.items()]}


_cine_cover_cache: dict = {}   # imagem+data -> jpeg pequeno


@app.get("/cine/cover/{vid}/{exp}/{sig}")
def cine_cover(vid: str, exp: int, sig: str):
    """Capa reduzida (300 px de largura). Endereço assinado: o <img> não consegue enviar a sessão."""
    _cine_on()
    st = _cine_load()
    if not st or exp < time.time() or not _cine_same(sig, _cine_sig(st, "capa:" + vid, exp)):
        raise HTTPException(403, "Link expirado.")
    path = _cine_item(vid)["cover"]
    try:
        key = (path, os.path.getmtime(path)) if path else None
    except OSError:
        key = None
    if not key:
        raise HTTPException(404, "Sem capa.")
    jpg = _cine_cover_cache.get(key)
    if jpg is None:
        try:
            with _cine_ff:
                jpg = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-vf", "scale='min(300,iw)':-2", "-frames:v", "1",
                                      "-c:v", "mjpeg", "-q:v", "4", "-f", "image2pipe", "-"], capture_output=True, timeout=20, **NO_WINDOW).stdout
        except (OSError, subprocess.SubprocessError):
            jpg = b""
        if not jpg:
            raise HTTPException(404, "Sem capa.")
        while len(_cine_cover_cache) >= 200:
            _cine_cover_cache.pop(next(iter(_cine_cover_cache)), None)
        _cine_cover_cache[key] = jpg
    return Response(jpg, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400", "X-Robots-Tag": "noindex"})


@app.get("/cine/link/{vid}")
def cine_link(vid: str, request: Request):
    """Caminho assinado de um vídeo: o <video> e o VLC não conseguem enviar a sessão no pedido."""
    st = _cine_auth(request)
    it = _cine_item(vid)
    exp = int(time.time()) + CINE_LINK
    return {"path": f"/cine/stream/{vid}/{exp}/{_cine_sig(st, vid, exp)}/video{os.path.splitext(it['name'])[1].lower()}"}


@app.api_route("/cine/stream/{vid}/{exp}/{sig}/{fname}", methods=["GET", "HEAD"])
def cine_stream(vid: str, exp: int, sig: str, fname: str):
    _cine_on()
    st = _cine_load()
    if not st or exp < time.time() or not _cine_same(sig, _cine_sig(st, vid, exp)):
        raise HTTPException(403, "Link expirado.")
    it = _cine_item(vid)
    # o FileResponse trata dos pedidos por partes (Range): avançar/recuar sem descarregar o ficheiro inteiro
    return FileResponse(it["path"], media_type=it["type"], headers={"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex"})


@app.get("/cine/sub/{vid}/{n}")
def cine_sub(vid: str, n: int, request: Request):
    _cine_auth(request)
    it = _cine_item(vid)
    if not 0 <= n < len(it["subs"]):
        raise HTTPException(404, "Legenda não encontrada.")
    with open(os.path.join(os.path.dirname(it["path"]), it["subs"][n]), "rb") as f:
        raw = f.read(5_000_000)
    try:
        txt = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        txt = raw.decode("cp1252", "replace")
    return Response(txt, media_type="text/plain; charset=utf-8", headers={"Cache-Control": "private, no-store"})


# Legendas de texto que vêm dentro do próprio vídeo (.mkv/.mp4). As de imagem (PGS/VobSub) não dão para o browser.
CINE_TEXT_SUBS = {"subrip", "ass", "ssa", "webvtt", "mov_text", "text"}
CINE_LANGS = {"por": "Português", "eng": "Inglês", "spa": "Espanhol", "fre": "Francês", "fra": "Francês", "ita": "Italiano", "ger": "Alemão", "deu": "Alemão"}
_cine_tracks_cache: dict = {}   # caminho+tamanho -> lista
_cine_vtt_cache: dict = {}      # últimas legendas tiradas dos vídeos
_cine_ff = threading.Semaphore(2)


def _cine_track_info(st: dict) -> tuple:
    """(ordem, código de língua, nome) — português de Portugal primeiro, depois Brasil, inglês e o resto."""
    tags = {k.lower(): str(v) for k, v in (st.get("tags") or {}).items()}
    lang, title = tags.get("language", "").lower(), tags.get("title", "").strip()
    low = title.lower()
    forced = " (só partes)" if (st.get("disposition") or {}).get("forced") else ""
    if lang in ("por", "pt", "pob", "pt-br", "pt-pt"):
        br = "bra" in low or lang in ("pob", "pt-br")
        return (1 if br else 0, "pt-BR" if br else "pt-PT", ("Português (Brasil)" if br else "Português (Portugal)") + forced)
    if lang in ("eng", "en"):
        return (2, "en", "Inglês" + forced)
    if lang in ("", "und"):
        return (3, "", "Língua não indicada" + forced)
    return (4, lang, (CINE_LANGS.get(lang) or title[:40] or lang.upper()) + forced)


def _cine_tracks(it: dict) -> list:
    key = (it["path"], it["size"])
    if key not in _cine_tracks_cache:
        out = []
        try:
            r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "s", "-show_entries",
                                "stream=index,codec_name:stream_tags=language,title:stream_disposition=forced", "-of", "json", it["path"]],
                               capture_output=True, timeout=30, **NO_WINDOW)
            for st in json.loads(r.stdout.decode("utf-8", "replace") or "{}").get("streams", []):
                if st.get("codec_name") in CINE_TEXT_SUBS:
                    order, lang, label = _cine_track_info(st)
                    out.append({"order": order, "index": st["index"], "lang": lang, "label": label, "forced": label.endswith("(só partes)")})
        except (OSError, ValueError, subprocess.SubprocessError):
            return []
        out.sort(key=lambda x: (x["forced"], x["order"], x["label"], x["index"]))
        seen: dict = {}
        for x in out:   # nomes repetidos levam número
            seen[x["label"]] = seen.get(x["label"], 0) + 1
            if seen[x["label"]] > 1:
                x["label"] += f" {seen[x['label']]}"
        _cine_tracks_cache[key] = out
    return _cine_tracks_cache[key]


def _cine_oshash(path: str, size: int) -> str:
    """Impressão do ficheiro usada pelo OpenSubtitles (tamanho + soma dos primeiros e últimos 64 KB)."""
    ch = 65536
    if size < ch * 2:
        return ""
    with open(path, "rb") as f:
        a = f.read(ch)
        f.seek(size - ch)
        b = f.read(ch)
    if len(a) != ch or len(b) != ch:
        return ""
    n = ch // 8
    return f"{(size + sum(struct.unpack(f'<{n}Q', a)) + sum(struct.unpack(f'<{n}Q', b))) & 0xFFFFFFFFFFFFFFFF:016x}"


@app.get("/cine/tracks/{vid}")
def cine_tracks(vid: str, request: Request):
    _cine_auth(request)
    it = _cine_item(vid)
    try:
        h = _cine_oshash(it["path"], it["size"])
    except OSError:
        h = ""
    return {"hash": h, "tracks": [{k: x[k] for k in ("index", "lang", "label", "forced")} for x in _cine_tracks(it)]}


# Volume da fala ao longo do vídeo (10 valores por segundo): a app usa-o para acertar as legendas pelo som.
_cine_som: dict = {}   # caminho+tamanho -> None (a medir) ou texto (um carácter por valor)


def _cine_som_job(key: tuple):
    out = ""
    try:
        with _cine_ff:
            r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", key[0], "-map", "0:a:0", "-ac", "1", "-af",
                                "highpass=f=300,lowpass=f=3000,aresample=8000:async=1:first_pts=0,asetnsamples=800,astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level,"
                                "ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-", "-f", "null", "-"], capture_output=True, timeout=600, **NO_WINDOW)
        vals = [float(x) for x in re.findall(rb"RMS_level=(-?[\d.]+|-inf)", r.stdout)]
        out = "".join(chr(35 + min(80, max(0, round((math.log(10 ** (v / 20) * 32768 + 20) - 3) * 10)))) for v in vals)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    if out:
        _cine_som[key] = out
    else:
        _cine_som.pop(key, None)


@app.get("/cine/som/{vid}")
def cine_som(vid: str, request: Request):
    _cine_auth(request)
    it = _cine_item(vid)
    key = (it["path"], it["size"])
    if key not in _cine_som:
        while len(_cine_som) >= 40:
            _cine_som.pop(next(iter(_cine_som)), None)
        _cine_som[key] = None
        threading.Thread(target=_cine_som_job, args=(key,), daemon=True).start()
    for _ in range(90):  # filmes grandes demoram: responde "..." ao fim de 45 s e a app volta a pedir
        if _cine_som.get(key) or key not in _cine_som:
            break
        time.sleep(0.5)
    if key not in _cine_som:
        raise HTTPException(502, "Não foi possível ler o som do vídeo.")
    return Response(_cine_som[key] or "...", media_type="text/plain; charset=utf-8", headers={"Cache-Control": "private, no-store"})


@app.get("/cine/track/{vid}/{index}")
def cine_track(vid: str, index: int, request: Request):
    _cine_auth(request)
    it = _cine_item(vid)
    if index not in [x["index"] for x in _cine_tracks(it)]:
        raise HTTPException(404, "Legenda não encontrada.")
    key = (it["path"], it["size"], index)
    vtt = _cine_vtt_cache.get(key)
    if vtt is None:
        try:
            with _cine_ff:
                r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", it["path"], "-map", f"0:{index}", "-f", "webvtt", "-"],
                                   capture_output=True, timeout=85, **NO_WINDOW)
            vtt = r.stdout
        except (OSError, subprocess.SubprocessError):
            vtt = b""
        if b"-->" not in vtt:
            raise HTTPException(502, "Não foi possível tirar a legenda do vídeo.")
        while len(_cine_vtt_cache) >= 40:
            _cine_vtt_cache.pop(next(iter(_cine_vtt_cache)), None)
        _cine_vtt_cache[key] = vtt
    return Response(vtt, media_type="text/vtt; charset=utf-8", headers={"Cache-Control": "private, no-store"})
