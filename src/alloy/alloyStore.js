// ALLOY-C — estado global do conversor (aba Alloy-C, barra do Painel, mini-barra flutuante e menu ≡).
// Uma conversão de cada vez (evita tarefas duplicadas). Histórico guardado neste dispositivo (IndexedDB 'alloy_c').
import { useSyncExternalStore } from 'react';
import { t } from '@/i18n';

// job: null | { id, label, phase, pct, detail, key, error?, done? }
let state = { job: null, files: [], loaded: false, monitor: readMonitor(), toast: null };
const subs = new Set();
const set = (p) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const getAlloy = () => state;
export const useAlloy = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getAlloy);

function readMonitor() { try { return localStorage.getItem('alloy_monitor') === '1'; } catch { return false; } }

// ---------- IndexedDB ----------
let dbp = null;
const db = () => dbp || (dbp = new Promise((res, rej) => {
  const r = indexedDB.open('alloy_c', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
}));
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const x = d.transaction('files', mode); const r = fn(x.objectStore('files')); x.oncomplete = () => res(r?.result); x.onerror = () => rej(x.error); x.onabort = () => rej(x.error); }); };

export async function loadFiles() {
  try {
    const all = await tx('readonly', (s) => s.getAll());
    set({ files: (all || []).map(({ blob, ...m }) => ({ ...m, size: blob?.size ?? m.size })).sort((a, b) => b.date - a.date), loaded: true });
  } catch { set({ loaded: true }); }
}
export const getBlob = async (id) => (await tx('readonly', (s) => s.get(id)))?.blob;
export async function saveFile({ name, kind, blob, meta, origin = '', count = 0 }) {
  const est = await navigator.storage?.estimate?.().catch(() => null);
  if (est && est.quota && est.quota - est.usage < blob.size * 1.2) throw new Error(t('Sem espaço suficiente no dispositivo.'));
  const rec = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, kind, blob, size: blob.size, date: Date.now(), meta: meta || '', origin, count };
  try { await tx('readwrite', (s) => s.put(rec)); } catch (e) { throw new Error(e?.name === 'QuotaExceededError' ? t('Sem espaço suficiente no dispositivo.') : t('Não foi possível guardar o ficheiro.')); }
  await loadFiles();
  return rec;
}
export async function deleteFile(id) { await tx('readwrite', (s) => s.delete(id)); await loadFiles(); }
export async function clearHistory() {
  const freed = state.files.reduce((s, f) => s + (f.size || 0), 0);
  await tx('readwrite', (s) => s.clear());
  await loadFiles();
  return freed;
}

// ---------- tarefa em curso ----------
let ctrl = null; // { abort(), signal, aborted }
export const isBusy = () => !!state.job && !state.job.done && !state.job.error;
export function startJob(label, key) {
  if (isBusy()) throw new Error(t('Já há uma conversão em curso. Espera ou cancela.'));
  const ac = new AbortController();
  ctrl = ac;
  set({ job: { id: Date.now(), label, key, phase: t('A preparar…'), pct: 0, detail: '' } });
  return ac.signal;
}
export function progress(phase, pct, detail = '') {
  if (!state.job || state.job.done || state.job.error) return;
  set({ job: { ...state.job, phase, pct: Math.max(0, Math.min(100, pct)), detail } });
}
export function finishJob(fileName) {
  set({ job: { ...state.job, phase: t('Concluído'), pct: 100, detail: fileName, done: true } });
  if (state.monitor) notify(t('Alloy-C: {f} concluído', { f: fileName }));
  const id = state.job.id;
  setTimeout(() => { if (state.job?.id === id) set({ job: null }); }, 2000);
}
export function failJob(msg) {
  ctrl = null;
  set({ job: state.job ? { ...state.job, error: msg, pct: 0 } : { id: Date.now(), error: msg, pct: 0, phase: '' } });
}
export function cancelJob() { ctrl?.abort(); ctrl = null; set({ job: null }); }
export const resetJob = () => set({ job: null });

// ---------- monitor em segundo plano + notificações ----------
export async function setMonitor(on) {
  if (on && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* */ } }
  try { localStorage.setItem('alloy_monitor', on ? '1' : '0'); } catch { /* */ }
  set({ monitor: !!on });
}
async function notify(body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) await reg.showNotification('Alloy-C', { body, tag: 'alloy-c' }); else new Notification('Alloy-C', { body });
  } catch { /* sem notificações */ }
}

// mensagem curta (menu ≡: limpeza, estúdio PDF)
let toastTimer = null;
export function toast(text, err = false) { clearTimeout(toastTimer); set({ toast: { text, err } }); toastTimer = setTimeout(() => set({ toast: null }), 6000); }

// pedidos do menu ≡ à aba (abrir seletores que precisam de estar na página)
const reqSubs = new Set();
export const onAlloyRequest = (f) => { reqSubs.add(f); return () => reqSubs.delete(f); };
export const requestAlloy = (what) => reqSubs.forEach((f) => f(what));

export const fmtMB = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((b || 0) / 1024))} KB`);
