// Leitor da aba Multimédia — o mesmo <video> serve o modo vertical e o ecrã inteiro (não recarrega ao rodar).
// MP4/WebM locais pelo motor do browser; IPTV (.m3u8/HLS) pelo hls.js com reconexão automática.
// Ecrã inteiro: HUD que se esconde após 3 s, gestos (esquerda = volume, direita = brilho), bloqueio, faixas, velocidade e painel lateral.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Maximize, Minimize, Play, Pause, RotateCcw, RotateCw, SkipBack, SkipForward, List, Lock, Unlock, MessageSquare, Timer, Volume2, Sun, X, RefreshCw, Loader2, ExternalLink, Clapperboard, ZoomIn } from 'lucide-react';
import { loadHls } from './hlsLoader';
import { useUi, setUi, setSpeed, toggleLock, pickSubtitle, SPEEDS, playerCtl, goHome } from './mediaUi';
import { useSettings } from '@/theme';
import { fmtTime, mediaToast } from './library';
import { AMBER } from './Lists';
import { t } from '@/i18n';
import { searchSubs, applyOnlineSub, guessFor, subsCache, subsPicked, syncSub } from './subsOnline';
import { nudgeSub, cycleSubRate } from './mediaUi';

const RED = '#EF4444'; const GREEN = '#22C55E';
// Modo cinema: sala (1274x800) a ocupar o ecrã todo; vídeo dentro da moldura (x 175–1059, y 168–569, cantos r 16)
const ROOM = { w: 1274, h: 800, x: 175, y: 168, sw: 884, sh: 401, r: 16 };
// Telemóvel deitado (ecrã largo): mostra do letreiro STEELCINE até à 1.ª fileira de cadeiras, sem cortar o letreiro
const WIDE_VIEW = { x: 0, y: 42, w: 1274, h: 610 };
const LAND = '(orientation: landscape) and (max-height: 520px)';
const glass = { background: '#0e100ecc', border: '1px solid #2A2E2A', color: '#e8e8e8', backdropFilter: 'blur(6px)' };
const clock = () => new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });

// Faixas pretas gravadas no próprio vídeo (filme largo dentro de um ficheiro 16:9): mede uma imagem pequena do vídeo
// e devolve a fração de cada lado que é preto puro. null = imagem escura demais para decidir; 'na' = não se pode ler (outro domínio).
function measureBars(v, cv) {
  const W = 128; const H = Math.max(8, Math.round((W * v.videoHeight) / v.videoWidth));
  cv.width = W; cv.height = H;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  let px;
  try { cx.drawImage(v, 0, 0, W, H); px = cx.getImageData(0, 0, W, H).data; } catch { return 'na'; }
  const lum = (i) => px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
  const rowDark = (y) => { for (let x = 0; x < W; x++) if (lum((y * W + x) * 4) > 40) return false; return true; };
  const colDark = (x) => { for (let y = 0; y < H; y++) if (lum((y * W + x) * 4) > 40) return false; return true; };
  let top = 0; while (top < H && rowDark(top)) top++;
  if (top >= H * 0.45) return null; // quase tudo preto (fundido a negro, créditos): não serve para medir
  let bot = 0; while (bot < H && rowDark(H - 1 - bot)) bot++;
  let lft = 0; while (lft < W && colDark(lft)) lft++;
  let rgt = 0; while (rgt < W && colDark(W - 1 - rgt)) rgt++;
  // tira 1 linha a cada lado (fica um fio de margem em vez de cortar imagem) e ignora faixas < 3 %
  const fr = (n, total) => { const f = Math.max(0, n - 1) / total; return f < 0.03 ? 0 : f; };
  return { t: fr(top, H), b: fr(bot, H), l: fr(lft, W), r: fr(rgt, W) };
}

export default function Player({ kind, srcKey, load, url, title, startAt = 0, onProgress, onEnded, onNext, onPrev, hasNext, hasPrev, nextTitle, onStatus, onSourceFail, panel, panelLabel, badges, onBack, onHome = goHome, onExternal }) {
  const live = kind === 'live';
  const ui = useUi();
  const vref = useRef(null); const rootRef = useRef(null);
  const [st, setSt] = useState({ playing: false, time: 0, dur: 0, loading: true, error: '', w: 0, h: 0, fps: 0, buf: 0, signal: 0, bufEnd: 0 });
  const [attempt, setAttempt] = useState(0);
  const [hud, setHud] = useState(true);
  const [pop, setPop] = useState(null);
  const [vol, setVol] = useState(1); const [bri, setBri] = useState(1);
  const [gest, setGest] = useState(null);
  const [now, setNow] = useState(clock());
  const hlsRef = useRef(null);
  const cb = useRef({}); cb.current = { onProgress, onEnded, onStatus, onSourceFail, startAt };
  // fim do episódio: cartão "Próximo episódio" (contagem e avanço automático vêm de Definições > SteelCine+)
  const cfg = useSettings(); const autoNext = cfg.cineAuto !== false; const countdown = cfg.cineCountdown || 10;
  const [end, setEnd] = useState(false); const [endLeft, setEndLeft] = useState(null);

  // ---------- carregar a fonte ----------
  useEffect(() => {
    const v = vref.current; if (!v) return undefined;
    let dead = false; let objUrl = null; let retries = 0; let timer = 0; let triedNative = false;
    setSt((s) => ({ ...s, loading: true, error: '', time: 0, dur: 0, w: 0, h: 0, fps: 0 }));
    let started = false; let watch = 0;
    const fail = (msg) => {
      if (dead) return;
      // SatWave: se houver outra fonte (Player 2/3), passa para ela em vez de mostrar o erro
      if (live && cb.current.onSourceFail?.()) { dead = true; return; }
      setSt((s) => ({ ...s, loading: false, playing: false, error: msg || t('Sinal indisponível') })); cb.current.onStatus?.(false); };
    const go = () => v.play().catch(() => setSt((s) => ({ ...s, playing: false })));
    const native = (src) => {
      triedNative = true;
      v.src = src; v.load(); go();
      v.onerror = () => {
        if (dead) return;
        if (live && retries < 3) { retries++; timer = setTimeout(() => { v.load(); go(); }, 1500 * retries); return; }
        fail(live ? t('Sinal indisponível') : t('Este formato não é suportado pelo browser (experimenta MP4 H.264).'));
      };
    };
    const onPlaying = () => { started = true; clearTimeout(watch); };
    v.addEventListener('playing', onPlaying);
    // canal que não arranca em 15 s conta como falhado (passa ao Player seguinte)
    if (live) watch = setTimeout(() => { if (started || dead) return; if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; } fail(t('Sinal indisponível')); }, 15000);
    (async () => {
      try {
        if (!live) { objUrl = await load(); if (dead) { URL.revokeObjectURL(objUrl); return; } native(objUrl); return; }
        if (window.location.protocol === 'https:' && /^http:/i.test(url)) throw new Error(t('Este canal só emite em http:// e o browser bloqueia-o numa página segura.'));
        if (/\.(mp4|webm|ogg|mp3|aac)(\?|$)/i.test(url)) { native(url); return; }
        let Hls = null;
        try { Hls = await loadHls(); } catch { /* sem hls.js: tenta o leitor nativo */ }
        if (dead) return;
        if (!Hls || !Hls.isSupported()) { native(url); return; }
        const hls = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, maxBufferLength: 20, manifestLoadingMaxRetry: 2, levelLoadingMaxRetry: 4, fragLoadingMaxRetry: 6, startFragPrefetch: true });
        hlsRef.current = hls;
        hls.on(Hls.Events.FRAG_BUFFERED, () => { retries = 0; });
        hls.on(Hls.Events.MANIFEST_PARSED, () => { go(); cb.current.onStatus?.(true); });
        hls.on(Hls.Events.ERROR, (_e, d) => {
          if (!d.fatal || dead) return;
          if (d.type === Hls.ErrorTypes.MEDIA_ERROR && retries < 3) { retries++; hls.recoverMediaError(); return; }
          if (d.type === Hls.ErrorTypes.NETWORK_ERROR && retries < 4 && d.details !== 'manifestLoadError') { retries++; timer = setTimeout(() => hls.startLoad(), 1500 * retries); return; }
          hls.destroy(); hlsRef.current = null;
          // última tentativa: o leitor nativo (Safari/Android tocam HLS sozinhos e não precisam de CORS)
          if (!triedNative && v.canPlayType('application/vnd.apple.mpegurl')) { retries = 0; native(url); return; }
          fail(t('Sinal indisponível'));
        });
        hls.loadSource(url); hls.attachMedia(v);
      } catch (e) { fail(e.message); }
    })();
    return () => {
      dead = true; clearTimeout(timer); clearTimeout(watch); v.removeEventListener('playing', onPlaying);
      if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
      v.onerror = null; v.pause(); v.removeAttribute('src'); v.load();
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [srcKey, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- eventos do <video> ----------
  useEffect(() => {
    const v = vref.current; if (!v) return undefined;
    let seeked = false;
    const tracks = () => {
      const a = v.audioTracks ? [...v.audioTracks].map((x, i) => ({ i, label: x.label || x.language || `${t('Faixa')} ${i + 1}`, on: x.enabled })) : [];
      const s = [...v.textTracks].filter((x) => x.kind === 'subtitles' || x.kind === 'captions').map((x, i) => ({ i, label: x.label || x.language || `${t('Legenda')} ${i + 1}`, on: x.mode === 'showing' }));
      setUi({ audio: { list: a, idx: Math.max(0, a.findIndex((x) => x.on)) }, subs: { list: s, idx: s.findIndex((x) => x.on) } });
    };
    const on = {
      loadedmetadata: () => {
        setSt((s) => ({ ...s, w: v.videoWidth, h: v.videoHeight, dur: v.duration }));
        if (!live && !seeked && cb.current.startAt > 1 && cb.current.startAt < v.duration - 5) { seeked = true; v.currentTime = cb.current.startAt; }
        tracks();
      },
      timeupdate: () => {
        setSt((s) => ({ ...s, time: v.currentTime, dur: v.duration }));
        if (!live && v.duration) cb.current.onProgress?.(v.currentTime, v.duration, false);
      },
      play: () => setSt((s) => ({ ...s, playing: true })),
      playing: () => { setSt((s) => ({ ...s, playing: true, loading: false, error: '' })); if (live) cb.current.onStatus?.(true); },
      pause: () => { setSt((s) => ({ ...s, playing: false })); if (!live && v.duration) cb.current.onProgress?.(v.currentTime, v.duration, true); },
      waiting: () => setSt((s) => ({ ...s, loading: true })),
      canplay: () => setSt((s) => ({ ...s, loading: false })),
      ended: () => { if (!live) { cb.current.onProgress?.(v.duration, v.duration, true); cb.current.onEnded?.(); setEnd(true); } },
      volumechange: () => setVol(v.muted ? 0 : v.volume),
    };
    Object.entries(on).forEach(([k, f]) => v.addEventListener(k, f));
    v.textTracks.addEventListener?.('addtrack', tracks); v.audioTracks?.addEventListener?.('addtrack', tracks);
    return () => {
      if (!live && v.duration && v.currentTime) cb.current.onProgress?.(v.currentTime, v.duration, true);
      Object.entries(on).forEach(([k, f]) => v.removeEventListener(k, f));
      v.textTracks.removeEventListener?.('addtrack', tracks); v.audioTracks?.removeEventListener?.('addtrack', tracks);
    };
  }, [live]);

  // ---------- telemetria (buffer, fps, sinal) ----------
  useEffect(() => {
    let lastF = 0; let lastT = performance.now(); let lastFps = 0; let lastSig = 0;
    const id = setInterval(() => {
      const v = vref.current; if (!v) return;
      setNow(clock());
      let buf = 0; let bufEnd = 0;
      for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.5 && v.buffered.end(i) >= v.currentTime) { buf = v.buffered.end(i) - v.currentTime; bufEnd = v.buffered.end(i); }
      const q = v.getVideoPlaybackQuality?.(); const frames = q ? q.totalVideoFrames : v.webkitDecodedFrameCount || 0;
      const tNow = performance.now(); const fps = lastF && frames >= lastF && !v.paused ? ((frames - lastF) * 1000) / (tNow - lastT) : 0;
      lastF = frames; lastT = tNow;
      const h = hlsRef.current; let signal;
      if (h && h.currentLevel >= 0 && h.levels?.[h.currentLevel]?.bitrate) signal = Math.min(100, Math.round((h.bandwidthEstimate / h.levels[h.currentLevel].bitrate) * 50));
      else signal = Math.min(100, Math.round((buf / 6) * 100));
      if (fps) lastFps = Math.round(fps);
      if (!(v.paused && !buf)) lastSig = signal;
      setSt((s) => ({ ...s, buf, bufEnd, fps: lastFps, signal: lastSig }));
      setUi({ stats: { signal: lastSig, buf, w: v.videoWidth, h: v.videoHeight, fps: lastFps } });
    }, 1000);
    return () => { clearInterval(id); setUi({ stats: null }); };
  }, []);

  // velocidade, legendas externas e faixas
  useEffect(() => { const v = vref.current; if (v) v.playbackRate = live ? 1 : ui.speed; }, [ui.speed, live, srcKey]);
  useEffect(() => {
    const v = vref.current; if (!v || !ui.sub) return;
    const tt = [...v.textTracks]; const ext = tt.find((x) => x.label === ui.sub.name);
    tt.forEach((x) => { x.mode = x === ext ? 'showing' : 'disabled'; });
    const s = tt.filter((x) => x.kind === 'subtitles' || x.kind === 'captions').map((x, i) => ({ i, label: x.label || `${t('Legenda')} ${i + 1}`, on: x.mode === 'showing' }));
    setUi({ subs: { list: s, idx: s.findIndex((x) => x.on) } });
  }, [ui.sub]);

  // ---------- ecrã inteiro ----------
  const enterFull = useCallback(() => {
    setUi({ full: true });
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(() => window.screen?.orientation?.lock?.('landscape')).catch(() => {});
  }, []);
  const exitFull = useCallback(() => {
    setUi({ full: false, panel: false, cinema: null });
    try { window.screen?.orientation?.unlock?.(); } catch { /* */ }
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }, []);
  useEffect(() => {
    const mq = window.matchMedia(LAND);
    const f = () => { if (mq.matches) setUi({ full: true }); else if (!document.fullscreenElement) setUi({ full: false, panel: false }); };
    if (mq.matches) setUi({ full: true });
    mq.addEventListener?.('change', f);
    const fs = () => { if (!document.fullscreenElement && !mq.matches) setUi({ full: false, panel: false }); };
    document.addEventListener('fullscreenchange', fs);
    return () => {
      mq.removeEventListener?.('change', f); document.removeEventListener('fullscreenchange', fs);
      setUi({ full: false, panel: false, locked: false });
      try { window.screen?.orientation?.unlock?.(); } catch { /* */ }
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, []);
  const full = ui.full;
  // sala de cinema: escolhida no leitor (ui.cinema) ou sempre (Definições > SteelCine+)
  const cinema = full && (ui.cinema == null ? !!cfg.cineRoom : ui.cinema);
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    if (!full) return undefined;
    const f = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f);
  }, [full]);
  const stage = (() => {
    if (vp.w / vp.h > 1.75) { // ecrã largo: letreiro + 1 fileira, centrado
      const V = WIDE_VIEW; const k = Math.min(vp.w / V.w, vp.h / V.h);
      return { w: ROOM.w * k, h: ROOM.h * k, x: (vp.w - V.w * k) / 2 - V.x * k, y: (vp.h - V.h * k) / 2 - V.y * k };
    }
    const r = ROOM.w / ROOM.h; const w = Math.max(vp.w, vp.h * r); const h = w / r; return { w, h, x: (vp.w - w) / 2, y: (vp.h - h) / 2 };
  })();
  const screenBox = { left: stage.x + (ROOM.x / ROOM.w) * stage.w, top: stage.y + (ROOM.y / ROOM.h) * stage.h, width: (ROOM.sw / ROOM.w) * stage.w, height: (ROOM.sh / ROOM.h) * stage.h, borderRadius: (ROOM.r / ROOM.w) * stage.w };
  const lightsOff = cinema && st.playing;

  // ZOOM: esconde as faixas pretas gravadas no vídeo. zoom null = automático (só se forem detetadas),
  // true = ligado à mão (faixas detetadas ou, se não der para medir, encher a tela), false = desligado.
  const [zoom, setZoom] = useState(null);
  const [bars, setBars] = useState(null); // { t, b, l, r } em frações, 'na' se o vídeo não pode ser lido
  const barsDone = useRef(false);
  useEffect(() => { setBars(null); barsDone.current = false; }, [srcKey, attempt]);
  useEffect(() => {
    if (!full || !st.playing || barsDone.current) return undefined;
    const v = vref.current; if (!v) return undefined;
    const cv = document.createElement('canvas'); let good = 0; let acc = null;
    const id = setInterval(() => {
      if (!v.videoWidth || v.paused) return;
      const m = measureBars(v, cv);
      if (m === 'na') { barsDone.current = true; setBars('na'); clearInterval(id); return; }
      if (!m) return;
      // fica com a faixa mais pequena de várias imagens (uma cena escura não aumenta o corte)
      acc = acc ? { t: Math.min(acc.t, m.t), b: Math.min(acc.b, m.b), l: Math.min(acc.l, m.l), r: Math.min(acc.r, m.r) } : m;
      setBars(acc);
      if (++good >= 4) { barsDone.current = true; clearInterval(id); }
    }, 1500);
    return () => clearInterval(id);
  }, [full, st.playing]);
  const hasBars = bars && bars !== 'na' && bars.t + bars.b + bars.l + bars.r > 0;
  const zoomMode = zoom === false ? null : hasBars ? bars : zoom === true ? 'fill' : null;
  const zoomCalc = (() => {
    const box = cinema ? { w: screenBox.width, h: screenBox.height } : vp;
    if (!full || !zoomMode || !st.w || !st.h || !box.w || !box.h) return null;
    const fit = Math.min(box.w / st.w, box.h / st.h);
    let s; let dx = 0; let dy = 0;
    if (zoomMode === 'fill') s = Math.max(box.w / st.w, box.h / st.h);
    else {
      const m = zoomMode; const cw = st.w * (1 - m.l - m.r); const ch = st.h * (1 - m.t - m.b);
      s = Math.min(box.w / cw, box.h / ch);
      dx = (st.w * (m.l - m.r) / 2) * s; dy = (st.h * (m.t - m.b) / 2) * s;
    }
    const k = s / fit; if (k < 1.01) return null;
    // o <video> é o mesmo (não pode mudar de pai): amplia-se com transform e corta-se ao tamanho da tela com clip-path
    const ix = (box.w / 2) * (1 - 1 / k); const iy = (box.h / 2) * (1 - 1 / k);
    const R = cinema ? screenBox.borderRadius : 0;
    const style = {
      transform: `translate(${-dx}px, ${-dy}px) scale(${k})`,
      clipPath: `inset(${iy + dy / k}px ${ix - dx / k}px ${iy - dy / k}px ${ix + dx / k}px round ${R / k}px)`,
      transition: 'transform .4s ease, clip-path .4s ease',
    };
    // zona da tela que fica à vista, em frações do <video> (para as legendas não ficarem na parte cortada)
    const vis = { b: (iy - dy / k) / box.h, l: (ix + dx / k) / box.w, r: (ix - dx / k) / box.w };
    return { style, vis };
  })();
  const zoomStyle = zoomCalc?.style || null;
  // legendas: com zoom sobem para dentro da zona visível e ficam centradas nela; sem zoom voltam ao lugar normal
  const zv = zoomCalc?.vis;
  const zvKey = zv ? [zv.b, zv.l, zv.r].map((x) => x.toFixed(3)).join(',') : '';
  const layoutCues = useCallback(() => {
    const x = vref.current; if (!x) return;
    const z = zvKey ? zvKey.split(',').map(Number) : null;
    for (const tr of x.textTracks) {
      if (!tr.cues) continue;
      for (const c of tr.cues) {
        if (!('snapToLines' in c)) continue;
        if (z) {
          const [b, l, r] = z;
          // o Chrome não respeita lineAlign: a fala fica por cima da posição, conta-se a altura das linhas (~5,5 % cada)
          const n = String(c.text || '').split('\n').length;
          c.snapToLines = false; c.lineAlign = 'start'; c.line = Math.max(0, (1 - b) * 100 - 3 - 5.5 * n);
          c.position = ((l + (1 - r)) / 2) * 100; c.positionAlign = 'center'; c.size = Math.max(10, (1 - l - r) * 100 - 4);
        } else { c.snapToLines = true; c.line = 'auto'; c.lineAlign = 'start'; c.position = 'auto'; c.positionAlign = 'auto'; c.size = 100; }
      }
    }
  }, [zvKey]);
  useEffect(() => {
    if (!vref.current) return undefined;
    layoutCues();
    // as falas da legenda chegam depois de o <track> entrar: volta a arrumar quando acabam de carregar
    const els = [...(vref.current?.querySelectorAll('track') || [])];
    els.forEach((el) => el.addEventListener('load', layoutCues));
    return () => els.forEach((el) => el.removeEventListener('load', layoutCues));
  }, [layoutCues, ui.sub, ui.subs]);

  // HUD: esconde 3 s depois do último toque (a tocar e sem menus abertos)
  const hideTimer = useRef(0);
  const poke = useCallback(() => {
    setHud(true); clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setHud(false), 3000);
  }, []);
  useEffect(() => { if (!st.playing || pop || ui.panel) { clearTimeout(hideTimer.current); setHud(true); } else poke(); }, [st.playing, pop, ui.panel, poke]);
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  // cartão de fim: contagem até ao próximo episódio
  useEffect(() => { setEnd(false); setEndLeft(null); }, [srcKey]);
  useEffect(() => {
    if (!end || !autoNext || !hasNext) { setEndLeft(null); return undefined; }
    setEndLeft(countdown);
    const id = setInterval(() => setEndLeft((l) => (l > 0 ? l - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [end, autoNext, hasNext, countdown]);
  useEffect(() => { if (end && endLeft === 0 && hasNext) { setEnd(false); onNext?.(); } }, [endLeft]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- controlos ----------
  const v = () => vref.current;
  const toggle = () => { const x = v(); if (!x) return; if (x.paused) x.play().catch(() => {}); else x.pause(); poke(); };
  const skip = (d) => { const x = v(); if (!x || live) return; x.currentTime = Math.max(0, Math.min((x.duration || 0) - 0.5, x.currentTime + d)); poke(); };
  const seekTo = (frac) => { const x = v(); if (!x || live || !x.duration) return; x.currentTime = frac * x.duration; };
  // barras de volume/brilho: tocar na barra e arrastar para cima (sobe) ou para baixo (desce)
  const dragBar = (k) => (e) => {
    e.stopPropagation(); e.preventDefault();
    const el = e.currentTarget; const track = el.querySelector('[data-track]');
    try { el.setPointerCapture(e.pointerId); } catch { /* */ }
    const h = Math.max(60, track?.getBoundingClientRect().height || 100);
    const y0 = e.clientY; const f0 = k === 'vol' ? vol : (bri - 0.3) / 1.3;
    clearTimeout(hideTimer.current); setHud(true);
    const apply = (ev) => {
      const f = Math.max(0, Math.min(1, f0 + (y0 - ev.clientY) / h));
      if (k === 'vol') { const x = v(); if (x) { x.muted = f === 0; x.volume = f; } setVol(f); setGest({ side: 'vol', val: f }); } else { const b = 0.3 + f * 1.3; setBri(b); setGest({ side: 'bri', val: b }); }
    };
    el.onpointermove = apply;
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; el.onpointerup = null; el.onpointercancel = null; setTimeout(() => setGest(null), 700); poke(); };
  };
  const retry = () => { setSt((s) => ({ ...s, error: '' })); setAttempt((a) => a + 1); };
  const setAudio = (i) => { const x = v(); if (!x?.audioTracks) return; [...x.audioTracks].forEach((a, k) => { a.enabled = k === i; }); setUi({ audio: { ...ui.audio, idx: i } }); };
  const setSubIdx = (i) => {
    const x = v(); if (!x) return;
    const tt = [...x.textTracks].filter((a) => a.kind === 'subtitles' || a.kind === 'captions');
    tt.forEach((a, k) => { a.mode = k === i ? 'showing' : 'disabled'; });
    setUi({ subs: { ...ui.subs, idx: i } });
  };

  playerCtl.setAudio = setAudio; playerCtl.setSubIdx = setSubIdx;

  // teclado (PC) em ecrã inteiro
  useEffect(() => {
    if (!full) return undefined;
    const k = (e) => {
      if (/INPUT|TEXTAREA/.test(e.target?.tagName)) return;
      if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowRight') skip(10); else if (e.key === 'ArrowLeft') skip(-10); else if (e.key === 'Escape' && !document.fullscreenElement) exitFull();
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });

  // gestos: arrastar na vertical (esquerda = volume, direita = brilho); toque simples = mostrar/esconder HUD
  const g = useRef(null);
  const onDown = (e) => {
    if (e.target.closest('button,input,[data-no-gesture]')) return;
    const r = rootRef.current.getBoundingClientRect();
    g.current = { x: e.clientX, y: e.clientY, side: e.clientX - r.left < r.width / 2 ? 'vol' : 'bri', start: e.clientX - r.left < r.width / 2 ? vol : bri, h: r.height, moved: false };
  };
  const onMove = (e) => {
    const s = g.current; if (!s || ui.locked || !full) return;
    const dy = s.y - e.clientY;
    if (!s.moved && Math.abs(dy) < 12) return;
    s.moved = true;
    const val = Math.max(s.side === 'vol' ? 0 : 0.3, Math.min(s.side === 'vol' ? 1 : 1.6, s.start + (dy / (s.h * 0.7)) * (s.side === 'vol' ? 1 : 1.3)));
    if (s.side === 'vol') { const x = v(); if (x) { x.muted = false; x.volume = val; } setVol(val); } else setBri(val);
    setGest({ side: s.side, val }); setHud(true);
  };
  const onUp = () => {
    const s = g.current; g.current = null;
    if (!s) return;
    if (s.moved) { setTimeout(() => setGest(null), 700); poke(); return; }
    if (ui.locked) { setHud((h) => !h); return; }
    if (!full) { if (!st.playing) toggle(); else setHud((h) => { if (!h) poke(); return !h; }); return; }
    setPop(null);
    setHud((h) => { if (!h) poke(); return !h; });
  };

  // ---------- desenho ----------
  const pct = st.dur ? (st.time / st.dur) * 100 : 0;
  const bufPct = st.dur && !live ? (st.bufEnd / st.dur) * 100 : 0;
  const res = st.h ? `${st.h >= 2000 ? '4K' : `${st.h}p`}` : '';
  const showHud = hud || !st.playing || !!st.error;
  const Prog = ({ big }) => (
    <div className="flex items-center gap-2" data-no-gesture="">
      <div className="relative flex-1 h-5 flex items-center cursor-pointer touch-none" onPointerDown={(e) => {
        if (live) return; const bar = e.currentTarget; bar.setPointerCapture(e.pointerId);
        const at = (ev) => { const r = bar.getBoundingClientRect(); seekTo(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width))); };
        at(e); bar.onpointermove = at; bar.onpointerup = () => { bar.onpointermove = null; poke(); };
      }} role="slider" aria-label={t('Progresso')} aria-valuemin={0} aria-valuemax={Math.round(st.dur || 0)} aria-valuenow={Math.round(st.time)}>
        <div className="absolute inset-x-0 rounded-full" style={{ height: big ? 4 : 3, background: '#ffffff30' }} />
        {!live && <div className="absolute left-0 rounded-full" style={{ height: big ? 4 : 3, width: `${bufPct}%`, background: '#ffffff45' }} />}
        <div className="absolute left-0 rounded-full" style={{ height: big ? 4 : 3, width: live ? '100%' : `${pct}%`, background: live ? RED : `linear-gradient(90deg, ${RED}, ${AMBER})` }} />
        {!live && <div className="absolute rounded-full" style={{ left: `calc(${pct}% - 7px)`, width: 14, height: 14, background: AMBER, boxShadow: `0 0 8px ${AMBER}` }} />}
      </div>
      <span className="text-[11px] tabular-nums shrink-0" style={{ color: live ? RED : '#f3f3f3' }}>{live ? `● ${t('DIRETO')}` : `${fmtTime(st.time)} / ${fmtTime(st.dur)}`}</span>
    </div>
  );

  const errorBox = st.error && (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 p-4 text-center" style={{ background: '#0E100Ef0' }} data-no-gesture="">
      <p className="text-[11px] max-w-[320px]" style={{ color: '#fca5a5' }}>⚠ {st.error}</p>
      <button type="button" onClick={retry} className="flex items-center gap-2 px-3 py-2 rounded-sm text-[11px] font-bold uppercase tracking-wider" style={{ border: `1px solid ${AMBER}`, color: AMBER, background: '#181A18' }}>
        <RefreshCw size={13} /> [ {t('SINAL INDISPONÍVEL - TENTAR NOVAMENTE')} ]
      </button>
      {live && onExternal && <button type="button" onClick={onExternal} className="flex items-center gap-2 px-3 py-2 rounded-sm text-[11px] font-bold uppercase tracking-wider" style={{ border: '1px solid #ffffff55', color: '#f3f3f3', background: '#181A18' }}><ExternalLink size={13} /> {t('Abrir no VLC')}</button>}
      {live && hasNext && <button type="button" onClick={onNext} className="text-[10px] uppercase tracking-wider underline" style={{ color: '#ddd' }}>{t('Canal seguinte')}</button>}
    </div>
  );

  const toolBtn = 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm text-[11px] whitespace-nowrap';

  return (
    <div ref={rootRef}
      className={full ? 'fixed inset-0 z-[70] bg-black select-none overflow-hidden' : 'relative w-full bg-black select-none overflow-hidden'}
      style={full ? { paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)', cursor: showHud ? 'auto' : 'none' } : { aspectRatio: '16 / 9', borderBottom: '1px solid #2A2E2A' }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { g.current = null; }}>
      {cinema && (
        <div className="absolute pointer-events-none" style={{ left: stage.x, top: stage.y, width: stage.w, height: stage.h }} aria-hidden="true">
          <img src="./cinema/sala-luz.webp?v=3" alt="" className="absolute inset-0 w-full h-full" draggable={false} />
          <img src="./cinema/sala-escura.webp?v=3" alt="" className="absolute inset-0 w-full h-full" draggable={false} style={{ opacity: lightsOff ? 1 : 0, transition: 'opacity 1.8s ease' }} />
          {/* luz do projetor a espalhar-se pela sala às escuras */}
          <div className="absolute" style={{ left: `${(ROOM.x / ROOM.w) * 100 - 6}%`, top: `${(ROOM.y / ROOM.h) * 100 - 4}%`, width: `${(ROOM.sw / ROOM.w) * 100 + 12}%`, height: `${(ROOM.sh / ROOM.h) * 100 + 30}%`, background: 'radial-gradient(ellipse at 50% 35%, rgb(255 245 220 / .18), transparent 65%)', opacity: lightsOff ? 1 : 0, transition: 'opacity 1.8s ease' }} />
        </div>
      )}
      <video ref={vref} playsInline preload="auto" className={cinema ? 'absolute object-contain' : 'absolute inset-0 w-full h-full object-contain'} style={{ filter: bri !== 1 ? `brightness(${bri})` : undefined, ...(cinema ? { ...screenBox, background: '#000', boxShadow: lightsOff ? '0 0 40px rgb(255 240 210 / .25)' : 'none' } : {}), ...(zoomStyle || {}) }}>
        {ui.sub && <track key={ui.sub.url} kind="subtitles" label={ui.sub.name} src={ui.sub.url} default />}
      </video>

      {st.loading && !st.error && <div className="absolute inset-0 flex items-center justify-center pointer-events-none"><Loader2 size={34} className="animate-spin" style={{ color: AMBER }} /></div>}
      {errorBox}

      {/* bloqueado: só o cadeado */}
      {ui.locked && showHud && (
        <button type="button" onClick={() => { toggleLock(); poke(); }} className="absolute z-30 top-3 left-3 flex items-center gap-1.5 px-3 py-2 rounded-full text-[11px]" style={glass} aria-label={t('Desbloquear')}>
          <Unlock size={14} /> {t('Desbloquear')}
        </button>
      )}

      {/* ---- vertical ---- */}
      {!full && !ui.locked && (
        <>
          {live && badges && (
            <>
              <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-sm text-[10px] font-bold tracking-wider pointer-events-none" style={{ background: RED, color: '#fff' }}>● {t('DIRETO')}</span>
              {badges.logo && <img src={badges.logo} alt="" referrerPolicy="no-referrer" className="absolute top-2 right-2 h-8 max-w-[70px] object-contain pointer-events-none" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              {badges.country && <span className="absolute bottom-9 left-2 px-1.5 py-0.5 rounded-sm text-[10px] font-bold tracking-wider uppercase pointer-events-none" style={{ background: '#B91C1C', color: '#fff' }}>{badges.country}</span>}
            </>
          )}
          {!st.playing && !st.loading && !st.error && <button type="button" onClick={toggle} className="absolute inset-0 m-auto w-14 h-14 rounded-full flex items-center justify-center" style={glass} aria-label="Play"><Play size={24} fill="#fff" /></button>}
          {showHud && (
            <div className="absolute inset-x-0 bottom-0 px-2 pb-1 pt-6" style={{ background: 'linear-gradient(transparent, #000000d0)' }} data-no-gesture="">
              {!live && <Prog />}
              <div className="flex items-center gap-2 text-[12px] text-white">
                <button type="button" onClick={onBack} className="p-1" aria-label={t('Voltar')}><ArrowLeft size={18} /></button>
                <span className="flex-1 truncate text-center">{title}</span>
                {live && res && <span className="text-[10px] opacity-90">{res}{st.fps ? ` | ${st.fps}fps` : ''}</span>}
                <button type="button" onClick={toggle} className="p-1" aria-label={st.playing ? 'Pause' : 'Play'}>{st.playing ? <Pause size={16} /> : <Play size={16} />}</button>
                <button type="button" onClick={() => { setUi({ cinema: true }); enterFull(); }} className="p-1" aria-label={t('Modo cinema')} title={t('Modo cinema')}><Clapperboard size={17} /></button>
                <button type="button" onClick={() => { setUi({ cinema: false }); enterFull(); }} className="p-1" aria-label={t('Ecrã inteiro')}><Maximize size={17} /></button>
              </div>
            </div>
          )}
        </>
      )}

      {/* ---- ecrã inteiro ---- */}
      {full && !ui.locked && showHud && (
        <>
          <div className="absolute inset-x-0 top-0 flex items-center gap-3 px-4 pt-3 pb-8 text-white" style={{ background: 'linear-gradient(#000000c0, transparent)' }} data-no-gesture="">
            <button type="button" onClick={() => { exitFull(); }} className="p-1" aria-label={t('Sair do ecrã inteiro')}><ArrowLeft size={20} /></button>
            <span className="flex-1 truncate text-[13px]">{title}</span>
            <span className="text-[11px] opacity-90 tabular-nums">{now}{res ? ` | ${res}` : ''}</span>
          </div>
          {/* barras de volume e brilho */}
          {[['vol', vol, t('VOLUME'), Volume2, 'left-4'], ['bri', (bri - 0.3) / 1.3, t('BRILHO'), Sun, 'left-[4.25rem]']].map(([k, val, label, Icon, pos]) => (
            <div key={k} className={`absolute ${pos} top-1/2 -translate-y-1/2 w-11 flex flex-col items-center gap-1.5 py-3 rounded-md touch-none cursor-ns-resize`} style={{ ...glass, opacity: gest && gest.side !== k ? 0.4 : 1, borderColor: gest?.side === k ? AMBER : '#2A2E2A' }}
              data-no-gesture="" onPointerDown={dragBar(k)} role="slider" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.max(0, Math.min(1, val)) * 100)}>
              <span className="w-full px-0.5 text-[6px] text-center truncate opacity-80">{label}</span>
              <div data-track="" className="relative w-2 h-28 rounded-full" style={{ background: '#ffffff30' }}>
                <div className="absolute bottom-0 inset-x-0 rounded-full" style={{ height: `${Math.round(Math.max(0, Math.min(1, val)) * 100)}%`, background: '#fff' }} />
              </div>
              <Icon size={12} />
            </div>
          ))}
          <div className="absolute inset-0 m-auto h-16 flex items-center justify-center gap-8 pointer-events-none">
            {live ? (
              <button type="button" disabled={!hasPrev} onClick={onPrev} className="pointer-events-auto w-12 h-12 rounded-full flex items-center justify-center disabled:opacity-30" style={glass} aria-label={t('Canal anterior')}><SkipBack size={20} /></button>
            ) : (
              <button type="button" onClick={() => skip(-10)} className="pointer-events-auto w-12 h-12 rounded-full flex flex-col items-center justify-center" style={glass} aria-label={t('Recuar 10 segundos')}><RotateCcw size={18} /><span className="text-[8px] -mt-0.5">10</span></button>
            )}
            <button type="button" onClick={toggle} className="pointer-events-auto w-16 h-16 rounded-full flex items-center justify-center" style={glass} aria-label={st.playing ? 'Pause' : 'Play'}>{st.playing ? <Pause size={28} fill="#fff" /> : <Play size={28} fill="#fff" />}</button>
            {live ? (
              <button type="button" disabled={!hasNext} onClick={onNext} className="pointer-events-auto w-12 h-12 rounded-full flex items-center justify-center disabled:opacity-30" style={glass} aria-label={t('Canal seguinte')}><SkipForward size={20} /></button>
            ) : (
              <button type="button" onClick={() => skip(10)} className="pointer-events-auto w-12 h-12 rounded-full flex flex-col items-center justify-center" style={glass} aria-label={t('Avançar 10 segundos')}><RotateCw size={18} /><span className="text-[8px] -mt-0.5">10</span></button>
            )}
          </div>
          <div className="absolute inset-x-0 bottom-0 px-4 pb-3 pt-10" style={{ background: 'linear-gradient(transparent, #000000d0)' }} data-no-gesture="">
            <Prog big />
            <div className="flex items-center justify-center gap-2 mt-1.5 overflow-x-auto no-scrollbar">
              <button type="button" onClick={() => { setUi({ panel: !ui.panel }); setPop(null); }} className={toolBtn} style={{ ...glass, borderColor: ui.panel ? AMBER : '#2A2E2A' }}><List size={13} /> {panelLabel}</button>
              <button type="button" onClick={() => { toggleLock(); setPop(null); poke(); }} className={toolBtn} style={glass}><Lock size={13} /> {t('Bloquear')}</button>
              <button type="button" onClick={() => setPop(pop === 'av' ? null : 'av')} className={toolBtn} style={{ ...glass, borderColor: pop === 'av' ? AMBER : '#2A2E2A' }}><MessageSquare size={13} /> {t('Áudio & Legendas')}</button>
              {!live && <button type="button" onClick={() => setPop(pop === 'speed' ? null : 'speed')} className={toolBtn} style={{ ...glass, borderColor: pop === 'speed' ? AMBER : '#2A2E2A' }}><Timer size={13} /> {t('Velocidade')}{ui.speed !== 1 ? ` ${ui.speed}x` : ''}</button>}
              <button type="button" onClick={() => setUi({ cinema: !cinema })} className={toolBtn} style={{ ...glass, borderColor: cinema ? AMBER : '#2A2E2A' }} aria-pressed={cinema}><Clapperboard size={13} /> {t('Modo cinema')}</button>
              <button type="button" onClick={() => { setZoom(!zoomStyle); poke(); }} className={toolBtn} style={{ ...glass, borderColor: zoomStyle ? AMBER : '#2A2E2A' }} aria-pressed={!!zoomStyle} title={t('Esconder as faixas pretas do vídeo')}><ZoomIn size={13} /> {t('Zoom')}</button>
              <button type="button" disabled={!hasNext} onClick={onNext} className={`${toolBtn} disabled:opacity-40`} style={glass}><SkipForward size={13} /> {t('Próximo')}</button>
            </div>
          </div>
          {pop && (
            <div className="absolute bottom-24 left-1/2 -translate-x-1/2 w-[min(420px,90vw)] p-3 rounded-md text-[11px]" style={{ ...glass, background: '#121412f2' }} data-no-gesture="">
              {pop === 'speed' ? (
                <div className="flex flex-wrap gap-1.5 justify-center">
                  {SPEEDS.map((s) => <button key={s} type="button" onClick={() => setSpeed(s)} className="px-2.5 py-1.5 rounded-sm" style={{ border: `1px solid ${ui.speed === s ? AMBER : '#2A2E2A'}`, color: ui.speed === s ? AMBER : '#eee' }}>{s}x</button>)}
                </div>
              ) : (
                <AvPicker ui={ui} setAudio={setAudio} setSubIdx={setSubIdx} live={live} />
              )}
            </div>
          )}
        </>
      )}

      {/* painel lateral (episódios / canais) sem sair do ecrã inteiro */}
      {full && ui.panel && !ui.locked && (
        <div className="absolute top-0 right-0 bottom-0 w-[min(340px,70vw)] p-3 flex flex-col gap-2 z-30" style={{ background: '#0E100Ef2', borderLeft: '1px solid #2A2E2A', color: 'rgb(var(--c))' }} data-no-gesture="">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider" style={{ color: AMBER }}>
            <List size={13} /> <span className="flex-1 truncate">[ ≡ {panelLabel} ]</span>
            <button type="button" onClick={() => setUi({ panel: false })} aria-label={t('Fechar')}><X size={15} /></button>
          </div>
          <div className="flex-1 min-h-0">{panel?.(() => {})}</div>
        </div>
      )}

      {/* fim do episódio: próximo episódio / fim da pasta */}
      {end && !live && !ui.locked && (
        <div className={`absolute z-[25] right-3 ${full ? 'bottom-28' : 'bottom-10'} p-3 rounded-md text-[11px] w-[min(260px,80%)]`} style={{ ...glass, background: '#121412f2', borderColor: AMBER }} data-no-gesture="">
          {hasNext ? (
            <>
              <p className="font-bold tracking-wider" style={{ color: AMBER }}>{t('PRÓXIMO EPISÓDIO')}</p>
              <p className="truncate mb-2">{nextTitle}</p>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => { setEnd(false); onNext?.(); }} className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-sm font-bold uppercase tracking-wider" style={{ border: `1px solid ${AMBER}`, color: '#121412', background: AMBER }}><SkipForward size={13} /> {t('Próximo EP')}{endLeft != null ? ` (${endLeft})` : ''}</button>
                <button type="button" onClick={() => setEnd(false)} className="px-2 py-1.5 rounded-sm uppercase tracking-wider" style={{ border: '1px solid #555', color: '#ddd' }}>{t('Cancelar')}</button>
              </div>
            </>
          ) : (
            <>
              <p className="font-bold tracking-wider mb-2" style={{ color: AMBER }}>{t('FIM DA PASTA')}</p>
              <button type="button" onClick={() => { exitFull(); onHome(); }} className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-sm uppercase tracking-wider" style={{ border: `1px solid ${AMBER}`, color: AMBER }}><ArrowLeft size={13} /> {t('Voltar ao menu')}</button>
            </>
          )}
        </div>
      )}

      {/* volume/brilho a mudar */}
      {gest && full && (
        <div className="absolute top-6 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full text-[12px] pointer-events-none" style={glass}>
          {gest.side === 'vol' ? `🔊 ${Math.round(gest.val * 100)}%` : `☀ ${Math.round(gest.val * 100)}%`}
        </div>
      )}
    </div>
  );
}

export function AvPicker({ ui, setAudio, setSubIdx, live }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <p className="mb-1.5 font-bold tracking-wider" style={{ color: AMBER }}>{t('ÁUDIO')}</p>
        {ui.audio.list.length > 1 ? ui.audio.list.map((a) => (
          <button key={a.i} type="button" onClick={() => setAudio(a.i)} className="block w-full text-left px-2 py-1 rounded-sm mb-1" style={{ border: `1px solid ${ui.audio.idx === a.i ? AMBER : '#2A2E2A'}`, color: ui.audio.idx === a.i ? AMBER : '#eee' }}>{a.label}</button>
        )) : <p className="opacity-60">{t('Só uma faixa disponível.')}</p>}
      </div>
      <div>
        <p className="mb-1.5 font-bold tracking-wider" style={{ color: AMBER }}>{t('LEGENDAS')}</p>
        <button type="button" onClick={() => setSubIdx(-1)} className="block w-full text-left px-2 py-1 rounded-sm mb-1" style={{ border: `1px solid ${ui.subs.idx < 0 ? AMBER : '#2A2E2A'}`, color: ui.subs.idx < 0 ? AMBER : '#eee' }}>{t('Desligadas')}</button>
        {ui.subs.list.filter((s) => !ui.tracks.some((x) => x.label === s.label)).map((s) => (
          <button key={s.i} type="button" onClick={() => setSubIdx(s.i)} className="block w-full text-left px-2 py-1 rounded-sm mb-1 truncate" style={{ border: `1px solid ${ui.subs.idx === s.i ? AMBER : '#2A2E2A'}`, color: ui.subs.idx === s.i ? AMBER : '#eee' }}>{s.label}</button>
        ))}
        {!live && ui.tracks.length > 0 && (
          <div className="max-h-40 overflow-y-auto hotbar-scroll">
            {ui.tracks.map((x) => {
              const on = ui.subs.idx >= 0 && ui.sub?.name === x.label;
              return <button key={x.key} type="button" aria-pressed={on} onClick={() => playerCtl.pickTrack(x)} className="block w-full text-left px-2 py-1 rounded-sm mb-1 truncate" style={{ border: `1px solid ${on ? AMBER : '#2A2E2A'}`, color: on ? AMBER : '#eee' }}>{t(x.label)}</button>;
            })}
          </div>
        )}
        {!live && <button type="button" onClick={pickSubtitle} className="block w-full text-left px-2 py-1 rounded-sm" style={{ border: '1px dashed #555', color: '#ddd' }}>+ {t('Carregar .srt / .vtt / .ass')}</button>}
      </div>
      {!live && ui.videoId && <OnlineSubs key={ui.videoId} videoId={ui.videoId} current={ui.sub?.name} />}
    </div>
  );
}

// legendas em português da internet (OpenSubtitles, pelo servidor): procura ao abrir, PT-PT primeiro; um toque liga-a ao filme.
// O nome procurado pode ser corrigido; a legenda ligada pode ser acertada no tempo (±) e no ritmo (23,976 ↔ 25 fps).
const SYNC_MSG = {
  ok: 'Acertada com o som do vídeo.', swap: 'A outra não batia certo: troquei por uma que acerta com o som.',
  no: 'Nenhuma legenda bate certo com o som. Experimenta outra da lista.', nosound: 'Não consigo ler o som deste vídeo para acertar a legenda.',
};
function OnlineSubs({ videoId, current }) {
  const ui = useUi();
  const [q, setQ] = useState(() => { const g = guessFor(videoId); return { q: g.q, year: g.year || '', season: g.season, episode: g.episode }; });
  const [st, setSt] = useState(() => subsCache.get(videoId) || { loading: true, results: [], error: '' });
  const [busy, setBusy] = useState(null);
  const picked = subsPicked.get(videoId) || null; // o acerto pelo som pode trocá-la
  const run = useCallback((override) => {
    setSt({ loading: true, results: [], error: '' });
    return searchSubs(videoId, override).then((r) => { const v = { loading: false, results: r.results, error: '' }; subsCache.set(videoId, v); setSt(v); })
      .catch((e) => setSt({ loading: false, results: [], error: e.message }));
  }, [videoId]);
  useEffect(() => { if (!subsCache.has(videoId)) run(null); }, [videoId, run]);
  const again = () => run({ q: q.q.trim(), year: Number(q.year) || 0, season: q.season, episode: q.episode });
  const pick = async (it) => {
    setBusy(it.file_id);
    try {
      await applyOnlineSub(it);
      subsPicked.set(videoId, it.file_id);
      mediaToast(t('Legenda ligada.')); syncSub(videoId);
    } catch (e) { window.dispatchEvent(new CustomEvent('steeldeck:media-toast', { detail: e.message })); }
    setBusy(null);
  };
  const sub = ui.sub; const field = { background: '#000', border: '1px solid #2A2E2A', color: '#eee' };
  const rateLabel = !sub?.rate || Math.abs(sub.rate - 1) < 1e-6 ? t('normal') : sub.rate < 1 ? '25 → 23,976' : '23,976 → 25';
  return (
    <div className="col-span-2">
      <p className="mb-1.5 font-bold tracking-wider" style={{ color: AMBER }}>{t('LEGENDAS EM PORTUGUÊS (INTERNET)')}</p>
      {sub?.vtt && (
        <div className="mb-2 p-1.5 rounded-sm" style={{ border: '1px solid #2A2E2A' }}>
          <p className="mb-1 opacity-80">{t('Acertar legenda')}: <b style={{ color: AMBER }}>{sub.offset > 0 ? '+' : ''}{(sub.offset || 0).toFixed(1)} s</b> · {t('ritmo')} <b style={{ color: AMBER }}>{rateLabel}</b></p>
          <div className="flex flex-wrap gap-1">
            {[-2, -0.5, -0.1, 0.1, 0.5, 2].map((d) => (
              <button key={d} type="button" onClick={() => nudgeSub(d)} className="px-1.5 py-0.5 rounded-sm" style={field}>{d > 0 ? '+' : ''}{d}s</button>
            ))}
            <button type="button" onClick={cycleSubRate} className="px-1.5 py-0.5 rounded-sm" style={field}>{t('ritmo')} ⟳</button>
          </div>
          <button type="button" disabled={ui.sync === 'run'} onClick={() => syncSub(videoId, true)} className="mt-1.5 w-full py-1.5 rounded-sm font-bold flex items-center justify-center gap-1.5" style={{ background: AMBER, color: '#000' }}>
            {ui.sync === 'run' && <Loader2 size={12} className="animate-spin" />}{ui.sync === 'run' ? t('A comparar com o som…') : t('Acertar com o som')}
          </button>
          {SYNC_MSG[ui.sync] && <p role="status" className="mt-1" style={{ color: ui.sync === 'ok' || ui.sync === 'swap' ? GREEN : '#fbbf24' }}>{t(SYNC_MSG[ui.sync])}</p>}
          <p className="mt-1 text-[10px] opacity-60">{t('Legenda adiantada: carrega em +. Atrasada: em −. Se se vai desacertando ao longo do filme, muda o ritmo.')}</p>
        </div>
      )}
      <div className="flex gap-1 mb-1.5">
        <input value={q.q} onChange={(e) => setQ({ ...q, q: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && again()} aria-label={t('Nome do filme ou série')} placeholder={t('Nome do filme ou série')} className="flex-1 min-w-0 px-1.5 py-1 rounded-sm" style={field} />
        <input value={q.year} onChange={(e) => setQ({ ...q, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" aria-label={t('Ano')} placeholder={t('Ano')} className="w-14 px-1.5 py-1 rounded-sm" style={field} />
        <button type="button" onClick={again} className="px-2 py-1 rounded-sm font-bold" style={{ background: AMBER, color: '#000' }}>{t('Procurar')}</button>
      </div>
      {q.season > 0 && <p className="mb-1 opacity-70">{t('Episódio')} S{String(q.season).padStart(2, '0')}E{String(q.episode).padStart(2, '0')}</p>}
      {st.loading && <p className="opacity-70 flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" /> {t('A procurar legendas em português…')}</p>}
      {!st.loading && st.error && <p style={{ color: '#f87171' }}>{st.error}</p>}
      {!st.loading && !st.error && !st.results.length && <p className="opacity-70">{t('Não encontrei legendas PT. Corrige o nome acima ou carrega um ficheiro .srt.')}</p>}
      {!st.loading && st.results[0]?.unsure && <p className="mb-1" style={{ color: '#fbbf24' }}>{t('Não encontrei este título exato — confirma o nome do filme acima.')}</p>}
      <div className="max-h-48 overflow-y-auto">
        {st.results.map((it, k) => {
          // só a escolhida fica marcada (várias legendas podem ter o mesmo nome de versão)
          const on = !!current && (picked ? picked === it.file_id && current.includes(it.release || it.title) : false);
          return (
            <button key={it.file_id} type="button" disabled={!!busy} onClick={() => pick(it)} className="w-full text-left px-2 py-1 rounded-sm mb-1"
              style={{ border: `1px solid ${on ? AMBER : '#2A2E2A'}`, color: on ? AMBER : '#eee' }}>
              <span className="flex items-center gap-1.5">
                <span className="shrink-0 px-1 rounded-sm text-[10px] font-bold" style={{ background: it.lang === 'pt-PT' ? GREEN : '#3b82f6', color: '#000' }}>{it.lang === 'pt-PT' ? 'PT-PT' : 'PT-BR'}</span>
                <span className="truncate flex-1 font-bold">{it.parent ? `${it.parent} · ` : ''}{it.title}{it.year ? ` (${it.year})` : ''}</span>
                {busy === it.file_id && <Loader2 size={12} className="animate-spin shrink-0" />}
              </span>
              <span className="flex items-center gap-1.5 text-[10px] opacity-80">
                <span className="truncate flex-1">{it.release}</span>
                {it.match ? <span className="shrink-0" style={{ color: GREEN }}>✓ {t('feita para este ficheiro')}</span>
                  : k === 0 ? <span className="shrink-0" style={{ color: AMBER }}>{t('recomendada')}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
