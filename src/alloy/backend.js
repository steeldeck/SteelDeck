// ALLOY-C — ligação ao servidor opcional (alloy-c-backend/: FastAPI + ffmpeg + Chromium).
// Usado só no modo CONVERSOR DE LINK. URL configurável no menu ≡ (guardado no aparelho).
//
// Servidor em casa (opcional): o PC corre alloy-c-backend/local/start_alloy.py, abre um túnel Cloudflare
// e publica o endereço num GitHub Gist (VITE_ALLOY_GIST_ID). Com o servidor por omissão escolhido,
// MP3/MP4 vão para o PC (IP de casa: o YouTube não bloqueia) e PDF continua no Render.
// Se o PC estiver desligado, tudo vai para o Render como antes.
import { useSyncExternalStore } from 'react';
import { progress } from './alloyStore';
import { startCooldown, cooldownLeft, fmtLeft, COOLDOWN_SEC } from './cooldown';
import { t } from '@/i18n';

export const ALLOY_BACKEND_URL = 'https://steeldeck.onrender.com'; // servidor por omissão (o utilizador pode trocar no menu ≡)
const GIST_ID = import.meta.env.VITE_ALLOY_GIST_ID || '';
const GIST_FILE = 'alloy-api.json';
const HOME_TTL = 2 * 60 * 1000;
const KEY = 'alloy_backend_url';
const HOME_KEY = 'alloy_home_url';
let state = { url: read(), status: 'unknown', home: '', homePdf: false }; // status: unknown | checking | online | offline · home: URL do PC (ou '') · homePdf: o PC faz PDF
let homeAt = 0;
let homeInflight = null;
const subs = new Set();
const set = (p) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useBackend = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
export const backendUrl = () => state.url;
export const homeServerEnabled = () => !!GIST_ID;
function read() { try { const v = localStorage.getItem(KEY); return (!v ? ALLOY_BACKEND_URL : v).replace(/\/+$/, ''); } catch { return ALLOY_BACKEND_URL; } }

export function setBackendUrl(u) {
  const v = String(u || '').trim().replace(/\/+$/, '');
  if (v && !/^https:\/\/[^\s/]+/.test(v)) throw new Error(t('O endereço do servidor tem de começar por https://'));
  try { localStorage.setItem(KEY, v); } catch { /* */ }
  set({ url: v, status: 'unknown' });
  if (v) checkBackend();
}

async function health(base, timeout) {
  try {
    const r = await fetch(`${base}/health`, { cache: 'no-store', signal: AbortSignal.timeout(timeout) });
    const j = r.ok ? await r.json() : null;
    return j && j.status === 'ok' ? j : null;
  } catch { return null; }
}
const ping = async (base, timeout) => !!(await health(base, timeout));
// /health — também "acorda" servidores gratuitos parados (pode demorar ~1 min)
export async function checkBackend(timeout = 8000) {
  if (!state.url) { set({ status: 'offline' }); return false; }
  set({ status: 'checking' });
  const ok = await ping(state.url, timeout);
  set({ status: ok ? 'online' : 'offline' }); return ok;
}

// Endereço do PC no Gist: '' = desligado, null = não se conseguiu ler. A API do GitHub só dá 60 pedidos/hora por IP
// (nos dados móveis o IP é partilhado): se falhar, lê-se o ficheiro direto, que não tem esse limite.
async function gistAddress() {
  for (const u of [`https://api.github.com/gists/${GIST_ID}`, `https://gist.githubusercontent.com/raw/${GIST_ID}/${GIST_FILE}`]) {
    try {
      const r = await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
      if (!r.ok) continue;
      let j = await r.json();
      if (j.files) j = JSON.parse(j.files[GIST_FILE].content);
      return j.online && /^https:\/\/[^\s/]+/.test(j.api || '') ? j.api.replace(/\/+$/, '') : '';
    } catch { /* sem rede, limite ou resposta estragada: tenta a seguinte */ }
  }
  return null;
}

/** Procura o servidor em casa no Gist (cache de 2 min). Devolve o URL ou ''. */
export function findHome(force = false) {
  if (!GIST_ID) return Promise.resolve('');
  if (!force && Date.now() - homeAt < HOME_TTL) return Promise.resolve(state.home);
  if (homeInflight) return homeInflight;
  homeInflight = (async () => {
    let url = await gistAddress();
    if (url === null) { try { url = localStorage.getItem(HOME_KEY) || ''; } catch { url = ''; } } // último endereço que funcionou
    const h = url ? (await health(url, 6000)) || (await health(url, 10000)) : null; // rede móvel fraca: segunda tentativa
    if (h) { try { localStorage.setItem(HOME_KEY, url); } catch { /* cheio */ } } else url = '';
    homeAt = Date.now();
    set({ home: url, homePdf: !!h?.pdf });
    return url;
  })().finally(() => { homeInflight = null; });
  return homeInflight;
}
const forgetHome = () => { homeAt = 0; set({ home: '', homePdf: false }); };

// Sites que o servidor em casa aceita (o resto, p.ex. ficheiros diretos, vai para o servidor por omissão).
const HOME_SITES = /^https?:\/\/([^/]+\.)?(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com|facebook\.com|fb\.watch|twitter\.com|x\.com|dailymotion\.com|twitch\.tv|soundcloud\.com)(\/|$|\?|:)/i;

/** Servidor a usar para este formato/link. Endereço personalizado no menu ≡ tem sempre prioridade.
 *  PDF vai para o PC quando ele tem o Chromium instalado (mais memória que o Render gratuito). */
export async function serverFor(format, url = 'https://www.youtube.com/') {
  if (!state.url) return '';
  if (state.url !== ALLOY_BACKEND_URL) return state.url;
  if (format === 'pdf') { const h = await findHome(); return h && state.homePdf ? h : state.url; }
  if (!HOME_SITES.test(String(url).trim())) return state.url;
  return (await findHome()) || state.url;
}

async function wake(base, signal) {
  for (let i = 0; i < 12; i++) { // até ~90 s
    if (signal.aborted) throw new DOMException('cancel', 'AbortError');
    progress(t('A acordar servidor…'), 0, i ? t('Servidores gratuitos demoram a arrancar ({s} s)', { s: i * 8 }) : '');
    if (await ping(base, 8000)) { if (base === state.url) set({ status: 'online' }); return; }
  }
  if (base === state.url) set({ status: 'offline' });
  const err = new Error(t('O servidor Alloy-C não responde. Confirma o endereço no menu ≡ ou tenta mais tarde.'));
  err.unreachable = true;
  throw err;
}
const errText = async (r) => { try { const j = await r.json(); return j.detail || j.error; } catch { return ''; } };
const sleep = (ms, signal) => new Promise((res, rej) => {
  const id = setTimeout(res, ms);
  signal.addEventListener('abort', () => { clearTimeout(id); rej(new DOMException('cancel', 'AbortError')); }, { once: true });
});

// Progresso por SSE — só para servidores antigos sem /status.
function waitSSE(base, jobId, signal) {
  return new Promise((res, rej) => {
    const es = new EventSource(`${base}/progress/${jobId}`);
    signal.addEventListener('abort', () => { es.close(); rej(new DOMException('cancel', 'AbortError')); }, { once: true });
    es.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.status === 'running') progress(m.phase || t('A converter…'), Math.min(97, m.pct || 0), m.detail || '');
      else { es.close(); if (m.status === 'done') res(m); else rej(new Error(m.error || t('Conversão cancelada.'))); }
    };
    es.onerror = () => { es.close(); rej(new Error(t('Ligação ao servidor perdida durante a conversão.'))); };
  });
}

// Progresso por consulta a cada segundo (/status) — funciona através do túnel Cloudflare, que não suporta SSE.
async function waitJob(base, jobId, signal) {
  let fails = 0; let first = true;
  for (;;) {
    let r;
    try { r = await fetch(`${base}/status/${jobId}`, { cache: 'no-store', signal }); } catch (e) {
      if (e?.name === 'AbortError') throw e;
      if (++fails > 8) throw new Error(t('Ligação ao servidor perdida durante a conversão.'));
      await sleep(1500, signal); continue;
    }
    if (r.status === 404) {
      const detail = await errText(r.clone());
      if (first && detail === 'Not Found') return waitSSE(base, jobId, signal); // servidor antigo sem /status
      // A tarefa desapareceu a meio: o servidor reiniciou (no plano gratuito, quase sempre falta de memória).
      throw new Error(t('O servidor reiniciou a meio da conversão (página demasiado pesada ou falta de memória). Tenta outra vez ou escolhe outra página.'));
    }
    first = false;
    if (!r.ok) throw new Error((await errText(r)) || t('Ligação ao servidor perdida durante a conversão.'));
    fails = 0;
    const m = await r.json();
    if (m.status === 'running') progress(m.phase || t('A converter…'), Math.min(97, m.pct || 0), m.detail || '');
    else if (m.status === 'done') return m;
    else throw new Error(m.error || t('Conversão cancelada.'));
    await sleep(1000, signal);
  }
}

async function convertOn(base, url, format, quality, signal) {
  await wake(base, signal);
  const jobId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const r = await fetch(`${base}/convert`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, format, quality, job_id: jobId }), signal });
  if (r.status === 429 && format !== 'pdf') startCooldown(format, Number(r.headers.get('Retry-After')) || 60);
  if (!r.ok) throw new Error((await errText(r)) || t('O servidor recusou o pedido (erro {s}).', { s: r.status }));
  const cancel = () => { fetch(`${base}/cancel/${jobId}`, { method: 'POST' }).catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  const fin = await waitJob(base, jobId, signal);
  progress(t('A transferir para o aparelho…'), 98, fin.name || '');
  const d = await fetch(`${base}/download/${jobId}`, { signal });
  if (!d.ok) throw new Error((await errText(d)) || t('Não foi possível receber o ficheiro do servidor.'));
  signal.removeEventListener('abort', cancel);
  if (format !== 'pdf') startCooldown(format, Number(d.headers.get('X-Cooldown')) || COOLDOWN_SEC[format]);
  return { blob: await d.blob(), name: fin.name || `alloy.${format}` };
}

/** Converte um link no servidor com progresso real. Devolve { blob, name }. */
export async function convertRemote(url, format, quality, signal) {
  if (cooldownLeft(format) > 0) {
    throw new Error(t('Aguarda {t} para converter outro {f} (PDF continua livre).', { t: fmtLeft(cooldownLeft(format)), f: format.toUpperCase() }));
  }
  const base = await serverFor(format, url);
  try {
    return await convertOn(base, url, format, quality, signal);
  } catch (e) {
    // O PC desligou-se a meio do arranque: tenta uma vez no servidor por omissão.
    const network = e instanceof TypeError || e?.unreachable;
    if (base !== state.url && network && !signal.aborted) { forgetHome(); return convertOn(state.url, url, format, quality, signal); }
    throw e;
  }
}
