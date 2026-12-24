// Biblioteca MP4: pastas (com capa), vídeos (duração, miniatura, progresso) e acesso aos ficheiros.
// Duas formas de guardar, escolhidas pelo browser:
//  - File System Access (PC Chrome/Edge): guarda o "handle" da pasta; os vídeos ficam no sítio (pede autorização ao reabrir);
//  - restantes (telemóvel): copia os vídeos para o armazenamento da app (IndexedDB), confirmando o espaço livre antes.
import { useSyncExternalStore } from 'react';
import { dbAll, dbGet, dbPut, dbDel } from './mediaDb';
import { t } from '@/i18n';

export const VIDEO_RE = /\.(mp4|m4v|webm|mkv|mov|ogv|avi|ts|3gp)$/i;
const IMAGE_RE = /\.(jpe?g|png|webp|avif)$/i;
const COVER_RE = /^(capa|cover|poster|folder)\./i; // tem prioridade sobre outras imagens da pasta
const SORT_KEY = 'media_sort';

let state = { folders: [], videos: [], loaded: false, busy: null, sort: readSort(), toast: null };
const subs = new Set();
const set = (p) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const getLib = () => state;
export const useLib = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getLib);
function readSort() { try { return localStorage.getItem(SORT_KEY) || 'recent'; } catch { return 'recent'; } }

let toastTimer = 0;
export function mediaToast(text, err = false) { clearTimeout(toastTimer); set({ toast: { text, err } }); toastTimer = setTimeout(() => set({ toast: null }), 5000); }

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const collator = new Intl.Collator('pt', { numeric: true, sensitivity: 'base' });
export const cleanTitle = (name) => String(name).replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();

export async function loadLibrary() {
  try {
    const [folders, videos] = await Promise.all([dbAll('folders'), dbAll('videos')]);
    set({ folders, videos, loaded: true });
  } catch { set({ loaded: true }); }
}

export const sortedFolders = (s = state) => {
  const f = [...s.folders];
  const count = (id) => s.videos.filter((v) => v.folderId === id).length;
  if (s.sort === 'name') f.sort((a, b) => collator.compare(a.name, b.name));
  else if (s.sort === 'count') f.sort((a, b) => count(b.id) - count(a.id));
  else f.sort((a, b) => (b.lastAt || b.createdAt) - (a.lastAt || a.createdAt));
  return f;
};
export function setSort(sort) { try { localStorage.setItem(SORT_KEY, sort); } catch { /* */ } set({ sort }); }
export const folderVideos = (folderId, s = state) => s.videos.filter((v) => v.folderId === folderId).sort((a, b) => collator.compare(a.name, b.name));

// ---------- adicionar ----------
// Pasta ligada só no PC. No telemóvel (Android) o seletor de pastas não abre pastas da nuvem (Google Drive, etc.)
// e os ficheiros podem nem estar no aparelho; lá usa-se o seletor de ficheiros, que copia os vídeos (inclui o Drive).
const MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
export const canPickDir = () => typeof window !== 'undefined' && !MOBILE && 'showDirectoryPicker' in window && window.self === window.top;

// Pasta inteira (PC): fica ligada à pasta original
let picking = false; // o seletor de pastas já está aberto (dois toques seguidos no botão)
export async function addFolderFromDirectory() {
  if (picking) return null;
  picking = true;
  let dir;
  try { dir = await window.showDirectoryPicker({ id: 'steeldeck-mp4', mode: 'read' }); } catch (e) {
    if (e?.name === 'AbortError' || /already active/i.test(e?.message || '')) return null; // cancelado ou já aberto: não é erro
    throw new Error(t('Não foi possível abrir a pasta.'));
  } finally { picking = false; }
  const entries = []; const images = [];
  await walk(dir, '', entries, 0, images);
  if (!entries.length) throw new Error(t('A pasta não tem vídeos.'));
  const folder = { id: uid(), name: dir.name, cover: null, createdAt: Date.now(), lastAt: 0, lastVideoId: null, kind: 'handle', dir };
  await dbPut('folders', folder);
  const vids = entries.map(({ handle, path }) => ({ id: uid(), folderId: folder.id, name: path, title: cleanTitle(handle.name), src: 'handle', handle, size: 0, duration: 0, thumb: null, pos: 0 }));
  for (const v of vids) await dbPut('videos', v);
  // capa automática: imagem dentro da pasta (se estiver estragada, fica sem capa como dantes)
  const cover = images.find((h) => COVER_RE.test(h.name)) || images.sort((a, b) => collator.compare(a.name, b.name))[0];
  if (cover) { try { await setCover(folder.id, await cover.getFile()); } catch { /* sem capa */ } }
  await loadLibrary();
  processMeta(vids.map((v) => v.id));
  return folder;
}
async function walk(dir, prefix, out, depth, images) {
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'file' && VIDEO_RE.test(name)) out.push({ handle: h, path: prefix + name });
    else if (h.kind === 'file' && !depth && IMAGE_RE.test(name) && !name.startsWith('.')) images.push(h);
    else if (h.kind === 'directory' && depth < 2) await walk(h, `${prefix}${name}/`, out, depth + 1, images);
  }
}

// Ficheiros escolhidos (telemóvel e todos os browsers): copiados para a app
export async function addFiles(files, folderId = null, name = null) {
  const list = [...files].filter((f) => VIDEO_RE.test(f.name) || f.type.startsWith('video/'));
  if (!list.length) throw new Error(t('Nenhum vídeo nos ficheiros escolhidos.'));
  const total = list.reduce((s, f) => s + f.size, 0);
  const est = await navigator.storage?.estimate?.().catch(() => null);
  if (est?.quota && est.quota - est.usage < total * 1.05) throw new Error(t('Sem espaço: precisas de {n} livres.', { n: fmtSize(total) }));
  try { await navigator.storage?.persist?.(); } catch { /* opcional */ }
  let folder = folderId ? state.folders.find((f) => f.id === folderId) : null;
  if (!folder) {
    const guess = name || commonName(list) || `${t('Pasta')} ${state.folders.length + 1}`;
    folder = { id: uid(), name: guess, cover: null, createdAt: Date.now(), lastAt: 0, lastVideoId: null, kind: 'copy' };
    await dbPut('folders', folder);
  }
  const ids = [];
  set({ busy: { text: t('A copiar vídeos…'), pct: 0 } });
  try {
    let done = 0;
    for (const f of list) {
      const id = uid();
      try { await dbPut('blobs', { id, blob: f }); } catch (e) { throw new Error(e?.name === 'QuotaExceededError' ? t('Sem espaço suficiente no dispositivo.') : t('Não foi possível guardar {f}.', { f: f.name })); }
      await dbPut('videos', { id, folderId: folder.id, name: f.name, title: cleanTitle(f.name), src: 'blob', size: f.size, type: f.type, duration: 0, thumb: null, pos: 0 });
      ids.push(id); done += f.size;
      set({ busy: { text: t('A copiar vídeos…'), pct: Math.round((done / total) * 100) } });
    }
  } finally { set({ busy: null }); await loadLibrary(); }
  processMeta(ids);
  return folder;
}
function commonName(list) {
  if (list.length < 2) return cleanTitle(list[0]?.name || '').replace(/\s*[-–]?\s*(s\d+\s*)?e\d+.*$/i, '').trim() || '';
  const names = list.map((f) => cleanTitle(f.name));
  let p = names[0];
  for (const n of names) while (p && !n.startsWith(p)) p = p.slice(0, -1);
  return p.replace(/[\s\-–:(\[]*(s\d*|e\d*|ep\d*|\d+)?$/i, '').trim();
}

// cria uma pasta vazia (organizar à mão)
export async function createFolder(name) {
  const folder = { id: uid(), name: name.trim() || t('Nova pasta'), cover: null, createdAt: Date.now(), lastAt: 0, lastVideoId: null, kind: 'copy' };
  await dbPut('folders', folder); await loadLibrary(); return folder;
}
export async function renameFolder(id, name) { const f = await dbGet('folders', id); if (!f || !name.trim()) return; await dbPut('folders', { ...f, name: name.trim() }); await loadLibrary(); }
export async function setCategory(id, category) { const f = await dbGet('folders', id); if (!f) return; await dbPut('folders', { ...f, category: category || null }); await loadLibrary(); }
export async function removeFolder(id) {
  for (const v of state.videos.filter((x) => x.folderId === id)) { if (v.src === 'blob') await dbDel('blobs', v.id); await dbDel('videos', v.id); }
  await dbDel('folders', id); await loadLibrary();
}
export async function removeVideo(id) { const v = state.videos.find((x) => x.id === id); if (!v) return; if (v.src === 'blob') await dbDel('blobs', id); await dbDel('videos', id); await loadLibrary(); }

// capa: imagem da galeria reduzida a 400x600 (2:3) e guardada como JPEG
export async function setCover(id, file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(t('Imagem inválida.'))); i.src = url; });
    const W = 400; const H = 600; const c = document.createElement('canvas'); c.width = W; c.height = H;
    const s = Math.max(W / img.width, H / img.height); const w = img.width * s; const h = img.height * s;
    c.getContext('2d').drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    const f = await dbGet('folders', id); if (!f) return;
    await dbPut('folders', { ...f, cover: c.toDataURL('image/jpeg', 0.8) }); await loadLibrary();
  } finally { URL.revokeObjectURL(url); }
}
export async function clearCover(id) { const f = await dbGet('folders', id); if (f) { await dbPut('folders', { ...f, cover: null }); await loadLibrary(); } }

// ---------- ficheiros ----------
// devolve um URL reproduzível; com handle pede autorização (precisa do gesto do utilizador na 1.ª vez)
export async function videoUrl(v) {
  if (v.src === 'blob') {
    const r = await dbGet('blobs', v.id);
    if (!r?.blob) throw new Error(t('Ficheiro não encontrado.'));
    return URL.createObjectURL(r.blob);
  }
  const h = v.handle;
  if (h.queryPermission && (await h.queryPermission({ mode: 'read' })) !== 'granted') {
    const folder = state.folders.find((f) => f.id === v.folderId);
    const target = folder?.dir || h;
    if ((await target.requestPermission({ mode: 'read' })) !== 'granted') throw new Error(t('Sem autorização para ler a pasta.'));
  }
  try { return URL.createObjectURL(await h.getFile()); } catch { throw new Error(t('O ficheiro foi movido ou apagado.')); }
}

// ---------- duração e miniatura (em segundo plano, um de cada vez) ----------
const queue = []; let working = false;
export function processMeta(ids) { queue.push(...ids); if (!working) pump(); }
async function pump() {
  working = true;
  while (queue.length) {
    const id = queue.shift();
    const v = await dbGet('videos', id);
    if (!v || v.thumb) continue;
    let url = null;
    try {
      if (v.src === 'handle' && (await v.handle.queryPermission?.({ mode: 'read' })) !== 'granted') continue;
      url = await videoUrl(v);
      const meta = await grabFrame(url);
      await dbPut('videos', { ...v, ...meta, size: v.size || meta.size || 0 });
      const i = state.videos.findIndex((x) => x.id === id);
      if (i >= 0) { const videos = [...state.videos]; videos[i] = { ...videos[i], ...meta }; set({ videos }); }
    } catch { /* formato não suportado pelo browser: fica sem miniatura */ } finally { if (url) URL.revokeObjectURL(url); }
  }
  working = false;
}
function grabFrame(url) {
  return new Promise((res, rej) => {
    const vid = document.createElement('video');
    vid.muted = true; vid.preload = 'metadata'; vid.playsInline = true; vid.src = url;
    const to = setTimeout(() => { cleanup(); rej(new Error('timeout')); }, 15000);
    const cleanup = () => { clearTimeout(to); vid.removeAttribute('src'); vid.load(); };
    vid.onerror = () => { cleanup(); rej(new Error('media')); };
    vid.onloadedmetadata = () => { vid.currentTime = Math.min(Math.max(1, vid.duration * 0.1), 90); };
    vid.onseeked = () => {
      try {
        const W = 320; const H = 180; const c = document.createElement('canvas'); c.width = W; c.height = H;
        const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
        const s = Math.min(W / vid.videoWidth, H / vid.videoHeight); const w = vid.videoWidth * s; const h = vid.videoHeight * s;
        g.drawImage(vid, (W - w) / 2, (H - h) / 2, w, h);
        const out = { duration: vid.duration || 0, thumb: c.toDataURL('image/jpeg', 0.6), width: vid.videoWidth, height: vid.videoHeight };
        cleanup(); res(out);
      } catch (e) { cleanup(); rej(e); }
    };
  });
}

// ---------- progresso ----------
let lastSave = 0;
export async function saveProgress(id, pos, duration, force = false) {
  const now = Date.now();
  if (!force && now - lastSave < 4000) return;
  lastSave = now;
  const v = await dbGet('videos', id); if (!v) return;
  const nv = { ...v, pos, duration: duration || v.duration, watchedAt: now };
  await dbPut('videos', nv);
  const f = await dbGet('folders', v.folderId);
  if (f) await dbPut('folders', { ...f, lastVideoId: id, lastAt: now });
  set({ videos: state.videos.map((x) => (x.id === id ? { ...x, pos, duration: nv.duration, watchedAt: now } : x)), folders: state.folders.map((x) => (x.id === v.folderId ? { ...x, lastVideoId: id, lastAt: now } : x)) });
}

export const fmtTime = (s) => {
  if (!Number.isFinite(s) || s < 0) return '--:--';
  s = Math.floor(s); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
};
export const fmtSize = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(0.1, b / 1e6).toFixed(1)} MB`);
export const durMin = (s) => (s ? `${Math.max(1, Math.round(s / 60))} min` : '');
