"""Alloy-C backend (um só ficheiro).
- PDF: Chromium headless (Playwright) abre a página e gera um PDF A4.
- MP3/MP4: ffmpeg converte links DIRETOS de áudio/vídeo (MP3 320/128 kbps, MP4 1080p/720p).
- O download do link está isolado em fetch_media_file(); links que não sejam ficheiros diretos dão o erro normal.
Endpoints: GET /health · POST /api/convert/url (devolve o ficheiro) · POST /convert + GET /progress/{id} (SSE) + GET /download/{id} + POST /cancel/{id}
"""
import asyncio, ipaddress, json, os, re, shutil, socket, time, uuid
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel
from starlette.background import BackgroundTask

ORIGINS = os.environ.get("ALLOWED_ORIGINS", "https://steeldeck.github.io,https://claude.ai,http://localhost:5173,http://localhost:5191").split(",")
TMP = os.environ.get("ALLOY_TMP", "/tmp/alloy")
TTL = 600            # ficheiros prontos vivem 10 minutos
MAX_BYTES = 500 * 1024 * 1024
MAX_SECONDS = 15 * 60

app = FastAPI(title="Alloy-C")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"], expose_headers=["X-Filename", "X-File-Size"])
os.makedirs(TMP, exist_ok=True)
JOBS: dict = {}


class ConvertReq(BaseModel):
    url: str
    format: str
    quality: str = ""
    job_id: str = ""


def check_url(u: str) -> str:
    p = urlparse(u.strip())
    if p.scheme not in ("http", "https") or not p.hostname:
        raise HTTPException(400, "Link inválido.")
    try:  # não deixar o servidor ser usado para chegar à rede interna
        for info in socket.getaddrinfo(p.hostname, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                raise HTTPException(400, "Endereço não permitido.")
    except socket.gaierror:
        raise HTTPException(400, "Não foi possível encontrar o site (DNS).")
    return u.strip()


def mb(b): return f"{b / 1048576:.1f} MB"


def setp(job, pct, phase, detail=""):
    job.update(pct=max(0, min(100, pct)), phase=phase, detail=detail)


def cleanup(job_id):
    job = JOBS.pop(job_id, None)
    if job:
        shutil.rmtree(job["dir"], ignore_errors=True)


async def run_ffmpeg(job, src, out, args):
    # duração para calcular a percentagem
    probe = await asyncio.create_subprocess_exec("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src,
                                                 stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    job["proc"] = probe
    dur = float((await probe.communicate())[0].decode().strip() or 0) or 0
    proc = await asyncio.create_subprocess_exec("ffmpeg", "-y", "-i", src, *args, "-progress", "pipe:1", "-nostats", out,
                                                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    job["proc"] = proc
    t0 = time.time()
    async for line in proc.stdout:
        m = re.match(rb"out_time_us=(\d+)", line)
        if m and dur:
            setp(job, 60 + int(m.group(1)) / 1e6 / dur * 38, "A converter…")
        if time.time() - t0 > MAX_SECONDS:
            proc.kill(); raise RuntimeError("Tempo máximo de conversão excedido.")
    if await proc.wait() != 0:
        raise RuntimeError("O ffmpeg não conseguiu converter (ficheiro corrompido ou formato não suportado).")


"""Alloy-C backend (um só ficheiro).
- PDF: Chromium headless (Playwright) abre a página e gera um PDF A4.
- MP3/MP4: ffmpeg converte links DIRETOS de áudio/vídeo (MP3 320/128 kbps, MP4 1080p/720p).
- O download do link está isolado em fetch_media_file(); links que não sejam ficheiros diretos dão o erro normal.
Endpoints: GET /health · POST /api/convert/url (devolve o ficheiro) · POST /convert + GET /progress/{id} (SSE) + GET /download/{id} + POST /cancel/{id}
"""
import asyncio, ipaddress, json, os, re, shutil, socket, time, uuid
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel
from starlette.background import BackgroundTask

ORIGINS = os.environ.get("ALLOWED_ORIGINS", "https://steeldeck.github.io,https://claude.ai,http://localhost:5173,http://localhost:5191").split(",")
TMP = os.environ.get("ALLOY_TMP", "/tmp/alloy")
TTL = 600            # ficheiros prontos vivem 10 minutos
MAX_BYTES = 500 * 1024 * 1024
MAX_SECONDS = 15 * 60

app = FastAPI(title="Alloy-C")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"], expose_headers=["X-Filename", "X-File-Size"])
os.makedirs(TMP, exist_ok=True)
JOBS: dict = {}


class ConvertReq(BaseModel):
    url: str
    format: str
    quality: str = ""
    job_id: str = ""


def check_url(u: str) -> str:
    p = urlparse(u.strip())
    if p.scheme not in ("http", "https") or not p.hostname:
        raise HTTPException(400, "Link inválido.")
    try:  # não deixar o servidor ser usado para chegar à rede interna
        for info in socket.getaddrinfo(p.hostname, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                raise HTTPException(400, "Endereço não permitido.")
    except socket.gaierror:
        raise HTTPException(400, "Não foi possível encontrar o site (DNS).")
    return u.strip()


def mb(b): return f"{b / 1048576:.1f} MB"


def setp(job, pct, phase, detail=""):
    job.update(pct=max(0, min(100, pct)), phase=phase, detail=detail)


def cleanup(job_id):
    job = JOBS.pop(job_id, None)
    if job:
        shutil.rmtree(job["dir"], ignore_errors=True)


async def run_ffmpeg(job, src, out, args):
    # duração para calcular a percentagem
    probe = await asyncio.create_subprocess_exec("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src,
                                                 stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    job["proc"] = probe
    dur = float((await probe.communicate())[0].decode().strip() or 0) or 0
    proc = await asyncio.create_subprocess_exec("ffmpeg", "-y", "-i", src, *args, "-progress", "pipe:1", "-nostats", out,
                                                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    job["proc"] = proc
    t0 = time.time()
    async for line in proc.stdout:
        m = re.match(rb"out_time_us=(\d+)", line)
        if m and dur:
            setp(job, 60 + int(m.group(1)) / 1e6 / dur * 38, "A converter…")
        if time.time() - t0 > MAX_SECONDS:
            proc.kill(); raise RuntimeError("Tempo máximo de conversão excedido.")
    if await proc.wait() != 0:
        raise RuntimeError("O ffmpeg não conseguiu converter (ficheiro corrompido ou formato não suportado).")


def fetch_media_file(url: str, fmt: str, quality: str, out_dir: str, *, on_progress=None, should_cancel=None) -> str:
    import glob, os, subprocess

    if should_cancel and should_cancel():
        raise RuntimeError("Cancelado pelo utilizador.")

    if on_progress:
        on_progress(10, "A obter vídeo/áudio...")

    out_tpl = os.path.join(out_dir, "media.%(ext)s")
    cookies_txt = os.environ.get("YT_COOKIES", "").strip()

    if cookies_txt:
        lines = ["# Netscape HTTP Cookie File"]
        for raw in cookies_txt.replace("\r\n", "\n").splitlines():
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split("\t") if "\t" in line else line.split()
            if len(parts) >= 7:
                lines.append("\t".join(parts[:6] + [" ".join(parts[6:])]))
        cookies_path = "/tmp/yt_cookies.txt"
        with open(cookies_path, "w", encoding="utf-8") as cf:
            cf.write("\n".join(lines) + "\n")
        extra = ["--cookies", cookies_path]
    else:
        extra = ["--extractor-args", "youtube:player_client=tv,android_vr,mweb,web"]

    if fmt == "mp3":
        cmd = ["yt-dlp", *extra, "-f", "bestaudio/best", "--no-playlist", "-o", out_tpl, url]
    else:
        height = "".join(c for c in (quality or "1080") if c.isdigit()) or "1080"
        cmd = [
            "yt-dlp",
            *extra,
            "-f", f"bestvideo[height<={height}]+bestaudio/best[height<={height}]/best",
            "--merge-output-format", "mp4",
            "--no-playlist",
            "-o", out_tpl,
            url,
        ]

    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    while proc.poll() is None:
        if should_cancel and should_cancel():
            proc.terminate()
            raise RuntimeError("Cancelado pelo utilizador.")
        try:
            proc.wait(timeout=0.5)
        except subprocess.TimeoutExpired:
            pass

    if proc.returncode != 0:
        err_lines = [l.strip() for l in (proc.stderr.read() or "").splitlines() if l.strip()]
        last = err_lines[-1] if err_lines else "Erro ao descarregar o link."
        full_err = "\n".join(err_lines)
        if "Sign in to confirm" in full_err:
            if cookies_txt:
                raise RuntimeError(f"Cookies rejeitados ou expirados ({len(lines) - 1} lidos). Detalhe: {last}")
            raise RuntimeError("O YouTube bloqueou o IP do servidor. Adiciona a variável YT_COOKIES no Render.")
        raise RuntimeError(last)

    files = [f for f in glob.glob(os.path.join(out_dir, "media.*")) if not f.endswith(".part")]
    if not files:
        raise RuntimeError("Ficheiro descarregado não encontrado.")

    if on_progress:
        on_progress(60, "A converter...")
    return files[0]


async def download(job, url, fmt, quality):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, lambda: fetch_media_file(
        url, fmt, quality, job["dir"],
        on_progress=lambda pct, txt: setp(job, 5 + pct * 0.55, "A descarregar…", txt),
        should_cancel=lambda: job.get("cancel")))


# esconde avisos de cookies, popups e barras fixas que tapam o texto no PDF
CLEAN_CSS = """
[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[class*=popup i],[class*=modal i],[class*=newsletter i],
[class*=paywall i],[aria-modal=true],iframe[src*=ads],.ad,.ads,[class*=advert i]{display:none!important}
html,body{overflow:visible!important;height:auto!important}
"""
EBOOK_CSS = """
body{max-width:720px!important;margin:0 auto!important;font-size:15px!important;line-height:1.55!important}
nav,header,footer,aside,form,video,audio,[role=navigation],[role=complementary],[class*=share i],[class*=related i],[class*=comment i]{display:none!important}
img{max-width:100%!important;height:auto!important}
"""


async def make_pdf(job, url, out, ebook=False):
    from playwright.async_api import async_playwright
    setp(job, 10, "A abrir página…")
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=["--no-sandbox"])
        job["browser"] = browser
        try:
            page = await browser.new_page(viewport={"width": 1100, "height": 1400})
            try:
                await page.goto(url, wait_until="networkidle", timeout=45000)
            except Exception as e:  # noqa: BLE001
                if "Timeout" not in str(e): raise
                await page.wait_for_load_state("load", timeout=15000)  # sites que nunca ficam "quietos"
            setp(job, 40, "A carregar imagens…")
            # rola até ao fim para carregar imagens "lazy"
            await page.evaluate("""async () => { for (let y = 0; y < document.body.scrollHeight; y += 900) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } window.scrollTo(0, 0); }""")
            await page.add_style_tag(content=CLEAN_CSS + (EBOOK_CSS if ebook else ""))
            # barras e janelas fixas (cookies, chat, "subscreve") desaparecem; o resto da página fica igual
            await page.evaluate("""() => { for (const el of document.querySelectorAll('body *')) { const p = getComputedStyle(el).position; if (p === 'fixed' || p === 'sticky') el.style.setProperty('display', 'none', 'important'); } }""")
            setp(job, 70, "A renderizar página…")
            await page.emulate_media(media="print" if ebook else "screen")
            await page.pdf(path=out, format="A4", print_background=not ebook, scale=0.95 if ebook else 1,
                           margin={"top": "14mm", "bottom": "14mm", "left": "12mm", "right": "12mm"})
        finally:
            await browser.close()


async def worker(job_id, req: ConvertReq):
    job = JOBS[job_id]
    try:
        name = re.sub(r"[^\w.-]+", "_", os.path.basename(urlparse(req.url).path) or "ficheiro").rsplit(".", 1)[0][:60] or "ficheiro"
        if req.format == "pdf":
            out = os.path.join(job["dir"], f"{name}.pdf")
            await make_pdf(job, req.url, out, ebook="ebook" in req.quality)
        else:
            src = await download(job, req.url, req.format, req.quality)
            if req.format == "mp3":
                kbps = "128k" if "128" in req.quality else "192k" if "192" in req.quality else "320k"
                out = os.path.join(job["dir"], f"{name}.mp3")
                await run_ffmpeg(job, src, out, ["-vn", "-acodec", "libmp3lame", "-b:a", kbps])
            elif req.format == "mp4":
                h = 480 if "480" in req.quality else 720 if "720" in req.quality else 1080
                out = os.path.join(job["dir"], f"{name}.mp4")
                await run_ffmpeg(job, src, out, ["-vf", f"scale=-2:'min({h},ih)'", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart"])
            else:
                raise RuntimeError("Formato desconhecido.")
            os.remove(src)
        job.update(file=out, name=os.path.basename(out), done_at=time.time())
        setp(job, 100, "Concluído", os.path.basename(out))
        job["status"] = "done"
    except asyncio.CancelledError:
        job["status"] = "cancelled"; cleanup(job_id)
    except HTTPException as e:
        job.update(status="error", error=e.detail); shutil.rmtree(job["dir"], ignore_errors=True)
    except Exception as e:  # noqa: BLE001
        msg = str(e)
        if "Timeout" in msg or "timed out" in msg: msg = "A página/servidor demorou demasiado a responder (timeout)."
        elif "No space" in msg: msg = "Sem espaço no servidor."
        job.update(status="error", error=msg or "Erro inesperado."); shutil.rmtree(job["dir"], ignore_errors=True)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/convert")
async def convert(req: ConvertReq):
    if req.format not in ("pdf", "mp3", "mp4"):
        raise HTTPException(400, "Formato inválido.")
    url = check_url(req.url)
    if any(j["url"] == url and j["format"] == req.format and j["status"] == "running" for j in JOBS.values()):
        raise HTTPException(409, "Este link já está a ser convertido.")
    job_id = re.sub(r"[^\w-]", "", req.job_id)[:40] or uuid.uuid4().hex
    if job_id in JOBS: raise HTTPException(409, "job_id repetido.")
    d = os.path.join(TMP, job_id); os.makedirs(d, exist_ok=True)
    JOBS[job_id] = {"url": url, "format": req.format, "status": "running", "pct": 0, "phase": "A analisar link…", "detail": "", "dir": d, "created": time.time()}
    JOBS[job_id]["task"] = asyncio.create_task(worker(job_id, req))
    return {"job_id": job_id}


@app.post("/api/convert/url")
async def convert_url(req: ConvertReq):
    """Conversão numa só chamada: espera pelo fim e devolve o ficheiro (X-Filename, X-File-Size)."""
    job_id = (await convert(req))["job_id"]
    job = JOBS[job_id]
    try:
        await asyncio.wait_for(asyncio.shield(job["task"]), timeout=MAX_SECONDS)
    except asyncio.TimeoutError:
        await cancel(job_id); raise HTTPException(504, "Tempo máximo de conversão excedido.")
    if job["status"] != "done":
        err = job.get("error") or "Conversão cancelada."; cleanup(job_id); raise HTTPException(422, err)
    size = os.path.getsize(job["file"])
    return FileResponse(job["file"], filename=job["name"], background=BackgroundTask(cleanup, job_id),
                        headers={"X-Filename": job["name"], "X-File-Size": str(size), "Access-Control-Expose-Headers": "X-Filename, X-File-Size"})


@app.get("/progress/{job_id}")
async def progress(job_id: str):
    if job_id not in JOBS: raise HTTPException(404, "Tarefa não encontrada.")

    async def stream():
        last = None
        while True:
            job = JOBS.get(job_id)
            if not job:
                yield f"data: {json.dumps({'status': 'cancelled'})}\n\n"; return
            msg = {k: job.get(k) for k in ("status", "pct", "phase", "detail", "error", "name")}
            if msg != last:
                yield f"data: {json.dumps(msg, ensure_ascii=False)}\n\n"; last = msg
            if job["status"] in ("done", "error", "cancelled"): return
            await asyncio.sleep(0.5)
    return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/download/{job_id}")
async def download_file(job_id: str):
    job = JOBS.get(job_id)
    if not job or job.get("status") != "done": raise HTTPException(404, "Ficheiro não disponível.")
    return FileResponse(job["file"], filename=job["name"], background=BackgroundTask(cleanup, job_id))


@app.post("/cancel/{job_id}")
async def cancel(job_id: str):
    job = JOBS.get(job_id)
    if not job: return {"ok": True}
    job["cancel"] = True
    for k in ("proc",):
        p = job.get(k)
        if p and p.returncode is None:
            try: p.kill()
            except ProcessLookupError: pass
    b = job.get("browser")
    if b:
        try: await b.close()
        except Exception: pass  # noqa: BLE001
    t = job.get("task")
    if t and not t.done(): t.cancel()
    cleanup(job_id)
    return {"ok": True}


@app.on_event("startup")
async def janitor():
    async def loop():
        while True:
            now = time.time()
            for jid, j in list(JOBS.items()):
                if now - j.get("done_at", j["created"]) > TTL and j["status"] != "running": cleanup(jid)
                elif now - j["created"] > MAX_SECONDS + TTL: await cancel(jid)
            for d in os.listdir(TMP):  # pastas órfãs (reinícios)
                if d not in JOBS: shutil.rmtree(os.path.join(TMP, d), ignore_errors=True)
            await asyncio.sleep(60)
    asyncio.create_task(loop())


async def download(job, url, fmt, quality):
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, lambda: fetch_media_file(
        url, fmt, quality, job["dir"],
        on_progress=lambda pct, txt: setp(job, 5 + pct * 0.55, "A descarregar…", txt),
        should_cancel=lambda: job.get("cancel")))


# esconde avisos de cookies, popups e barras fixas que tapam o texto no PDF
CLEAN_CSS = """
[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[class*=popup i],[class*=modal i],[class*=newsletter i],
[class*=paywall i],[aria-modal=true],iframe[src*=ads],.ad,.ads,[class*=advert i]{display:none!important}
html,body{overflow:visible!important;height:auto!important}
"""
EBOOK_CSS = """
body{max-width:720px!important;margin:0 auto!important;font-size:15px!important;line-height:1.55!important}
nav,header,footer,aside,form,video,audio,[role=navigation],[role=complementary],[class*=share i],[class*=related i],[class*=comment i]{display:none!important}
img{max-width:100%!important;height:auto!important}
"""


async def make_pdf(job, url, out, ebook=False):
    from playwright.async_api import async_playwright
    setp(job, 10, "A abrir página…")
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(args=["--no-sandbox"])
        job["browser"] = browser
        try:
            page = await browser.new_page(viewport={"width": 1100, "height": 1400})
            try:
                await page.goto(url, wait_until="networkidle", timeout=45000)
            except Exception as e:  # noqa: BLE001
                if "Timeout" not in str(e): raise
                await page.wait_for_load_state("load", timeout=15000)  # sites que nunca ficam "quietos"
            setp(job, 40, "A carregar imagens…")
            # rola até ao fim para carregar imagens "lazy"
            await page.evaluate("""async () => { for (let y = 0; y < document.body.scrollHeight; y += 900) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } window.scrollTo(0, 0); }""")
            await page.add_style_tag(content=CLEAN_CSS + (EBOOK_CSS if ebook else ""))
            # barras e janelas fixas (cookies, chat, "subscreve") desaparecem; o resto da página fica igual
            await page.evaluate("""() => { for (const el of document.querySelectorAll('body *')) { const p = getComputedStyle(el).position; if (p === 'fixed' || p === 'sticky') el.style.setProperty('display', 'none', 'important'); } }""")
            setp(job, 70, "A renderizar página…")
            await page.emulate_media(media="print" if ebook else "screen")
            await page.pdf(path=out, format="A4", print_background=not ebook, scale=0.95 if ebook else 1,
                           margin={"top": "14mm", "bottom": "14mm", "left": "12mm", "right": "12mm"})
        finally:
            await browser.close()


async def worker(job_id, req: ConvertReq):
    job = JOBS[job_id]
    try:
        name = re.sub(r"[^\w.-]+", "_", os.path.basename(urlparse(req.url).path) or "ficheiro").rsplit(".", 1)[0][:60] or "ficheiro"
        if req.format == "pdf":
            out = os.path.join(job["dir"], f"{name}.pdf")
            await make_pdf(job, req.url, out, ebook="ebook" in req.quality)
        else:
            src = await download(job, req.url, req.format, req.quality)
            if req.format == "mp3":
                kbps = "128k" if "128" in req.quality else "192k" if "192" in req.quality else "320k"
                out = os.path.join(job["dir"], f"{name}.mp3")
                await run_ffmpeg(job, src, out, ["-vn", "-acodec", "libmp3lame", "-b:a", kbps])
            elif req.format == "mp4":
                h = 480 if "480" in req.quality else 720 if "720" in req.quality else 1080
                out = os.path.join(job["dir"], f"{name}.mp4")
                await run_ffmpeg(job, src, out, ["-vf", f"scale=-2:'min({h},ih)'", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart"])
            else:
                raise RuntimeError("Formato desconhecido.")
            os.remove(src)
        job.update(file=out, name=os.path.basename(out), done_at=time.time())
        setp(job, 100, "Concluído", os.path.basename(out))
        job["status"] = "done"
    except asyncio.CancelledError:
        job["status"] = "cancelled"; cleanup(job_id)
    except HTTPException as e:
        job.update(status="error", error=e.detail); shutil.rmtree(job["dir"], ignore_errors=True)
    except Exception as e:  # noqa: BLE001
        msg = str(e)
        if "Timeout" in msg or "timed out" in msg: msg = "A página/servidor demorou demasiado a responder (timeout)."
        elif "No space" in msg: msg = "Sem espaço no servidor."
        job.update(status="error", error=msg or "Erro inesperado."); shutil.rmtree(job["dir"], ignore_errors=True)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/convert")
async def convert(req: ConvertReq):
    if req.format not in ("pdf", "mp3", "mp4"):
        raise HTTPException(400, "Formato inválido.")
    url = check_url(req.url)
    if any(j["url"] == url and j["format"] == req.format and j["status"] == "running" for j in JOBS.values()):
        raise HTTPException(409, "Este link já está a ser convertido.")
    job_id = re.sub(r"[^\w-]", "", req.job_id)[:40] or uuid.uuid4().hex
    if job_id in JOBS: raise HTTPException(409, "job_id repetido.")
    d = os.path.join(TMP, job_id); os.makedirs(d, exist_ok=True)
    JOBS[job_id] = {"url": url, "format": req.format, "status": "running", "pct": 0, "phase": "A analisar link…", "detail": "", "dir": d, "created": time.time()}
    JOBS[job_id]["task"] = asyncio.create_task(worker(job_id, req))
    return {"job_id": job_id}


@app.post("/api/convert/url")
async def convert_url(req: ConvertReq):
    """Conversão numa só chamada: espera pelo fim e devolve o ficheiro (X-Filename, X-File-Size)."""
    job_id = (await convert(req))["job_id"]
    job = JOBS[job_id]
    try:
        await asyncio.wait_for(asyncio.shield(job["task"]), timeout=MAX_SECONDS)
    except asyncio.TimeoutError:
        await cancel(job_id); raise HTTPException(504, "Tempo máximo de conversão excedido.")
    if job["status"] != "done":
        err = job.get("error") or "Conversão cancelada."; cleanup(job_id); raise HTTPException(422, err)
    size = os.path.getsize(job["file"])
    return FileResponse(job["file"], filename=job["name"], background=BackgroundTask(cleanup, job_id),
                        headers={"X-Filename": job["name"], "X-File-Size": str(size), "Access-Control-Expose-Headers": "X-Filename, X-File-Size"})


@app.get("/progress/{job_id}")
async def progress(job_id: str):
    if job_id not in JOBS: raise HTTPException(404, "Tarefa não encontrada.")

    async def stream():
        last = None
        while True:
            job = JOBS.get(job_id)
            if not job:
                yield f"data: {json.dumps({'status': 'cancelled'})}\n\n"; return
            msg = {k: job.get(k) for k in ("status", "pct", "phase", "detail", "error", "name")}
            if msg != last:
                yield f"data: {json.dumps(msg, ensure_ascii=False)}\n\n"; last = msg
            if job["status"] in ("done", "error", "cancelled"): return
            await asyncio.sleep(0.5)
    return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/download/{job_id}")
async def download_file(job_id: str):
    job = JOBS.get(job_id)
    if not job or job.get("status") != "done": raise HTTPException(404, "Ficheiro não disponível.")
    return FileResponse(job["file"], filename=job["name"], background=BackgroundTask(cleanup, job_id))


@app.post("/cancel/{job_id}")
async def cancel(job_id: str):
    job = JOBS.get(job_id)
    if not job: return {"ok": True}
    job["cancel"] = True
    for k in ("proc",):
        p = job.get(k)
        if p and p.returncode is None:
            try: p.kill()
            except ProcessLookupError: pass
    b = job.get("browser")
    if b:
        try: await b.close()
        except Exception: pass  # noqa: BLE001
    t = job.get("task")
    if t and not t.done(): t.cancel()
    cleanup(job_id)
    return {"ok": True}


@app.on_event("startup")
async def janitor():
    async def loop():
        while True:
            now = time.time()
            for jid, j in list(JOBS.items()):
                if now - j.get("done_at", j["created"]) > TTL and j["status"] != "running": cleanup(jid)
                elif now - j["created"] > MAX_SECONDS + TTL: await cancel(jid)
            for d in os.listdir(TMP):  # pastas órfãs (reinícios)
                if d not in JOBS: shutil.rmtree(os.path.join(TMP, d), ignore_errors=True)
            await asyncio.sleep(60)
    asyncio.create_task(loop())
