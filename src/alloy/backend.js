// ALLOY-C — ligação ao servidor opcional (alloy-c-backend/: FastAPI + ffmpeg + Chromium).
// Usado só no modo CONVERSOR DE LINK. URL configurável no menu ≡ (guardado no aparelho).
import { useSyncExternalStore } from 'react';
import { progress } from './alloyStore';
import { t } from '@/i18n';

export const ALLOY_BACKEND_URL = 'https://steeldeck.onrender.com'; // servidor por omissão (o utilizador pode trocar no menu ≡)
const KEY = 'alloy_backend_url';
let state = { url: read(), status: 'unknown' }; // status: unknown | checking | online | offline
const subs = new Set();
const set = (p) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useBackend = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
export const backendUrl = () => state.url;
function read() { try { const v = localStorage.getItem(KEY); return (v === null ? ALLOY_BACKEND_URL : v).replace(/\/+$/, ''); } catch { return ALLOY_BACKEND_URL; } }

export function setBackendUrl(u) {
  const v = String(u || '').trim().replace(/\/+$/, '');
  if (v && !/^https:\/\/[^\s/]+/.test(v)) throw new Error(t('O endereço do servidor tem de começar por https://'));
  try { localStorage.setItem(KEY, v); } catch { /* */ }
  set({ url: v, status: 'unknown' });
  if (v) checkBackend();
}
// /health — também "acorda" servidores gratuitos parados (pode demorar ~1 min)
export async function checkBackend(timeout = 8000) {
  if (!state.url) { set({ status: 'offline' }); return false; }
  set({ status: 'checking' });
  try {
    const r = await fetch(`${state.url}/health`, { signal: AbortSignal.timeout(timeout) });
    const ok = r.ok && (await r.json()).status === 'ok';
    set({ status: ok ? 'online' : 'offline' }); return ok;
  } catch { set({ status: 'offline' }); return false; }
}
async function wake(signal) {
  for (let i = 0; i < 12; i++) { // até ~90 s
    if (signal.aborted) throw new DOMException('cancel', 'AbortError');
    progress(t('A acordar servidor…'), 0, i ? t('Servidores gratuitos demoram a arrancar ({s} s)', { s: i * 8 }) : '');
    if (await checkBackend(8000)) return;
  }
  throw new Error(t('O servidor Alloy-C não responde. Confirma o endereço no menu ≡ ou tenta mais tarde.'));
}
const errText = async (r) => { try { const j = await r.json(); return j.detail || j.error; } catch { return ''; } };

/** Converte um link no servidor com progresso real (SSE). Devolve { blob, name }. */
export async function convertRemote(url, format, quality, signal) {
  await wake(signal);
  const base = state.url;
  const jobId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const r = await fetch(`${base}/convert`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, format, quality, job_id: jobId }), signal });
  if (!r.ok) throw new Error((await errText(r)) || t('O servidor recusou o pedido (erro {s}).', { s: r.status }));
  const cancel = () => { fetch(`${base}/cancel/${jobId}`, { method: 'POST' }).catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  // progresso em tempo real
  const fin = await new Promise((res, rej) => {
    const es = new EventSource(`${base}/progress/${jobId}`);
    signal.addEventListener('abort', () => { es.close(); rej(new DOMException('cancel', 'AbortError')); }, { once: true });
    es.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.status === 'running') progress(m.phase || t('A converter…'), Math.min(97, m.pct || 0), m.detail || '');
      else { es.close(); if (m.status === 'done') res(m); else rej(new Error(m.error || t('Conversão cancelada.'))); }
    };
    es.onerror = () => { es.close(); rej(new Error(t('Ligação ao servidor perdida durante a conversão.'))); };
  });
  progress(t('A transferir para o aparelho…'), 98, fin.name || '');
  const d = await fetch(`${base}/download/${jobId}`, { signal });
  if (!d.ok) throw new Error((await errText(d)) || t('Não foi possível receber o ficheiro do servidor.'));
  signal.removeEventListener('abort', cancel);
  return { blob: await d.blob(), name: fin.name || `alloy.${format}` };
}
