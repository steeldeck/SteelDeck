// Biblioteca MP4: pastas (com capa), vídeos (duração, miniatura, progresso) e acesso aos ficheiros.
// Duas formas de guardar, escolhidas pelo browser:
//  - File System Access (PC Chrome/Edge): guarda o "handle" da pasta; os vídeos ficam no sítio (pede autorização ao reabrir);
//  - restantes (telemóvel): copia os vídeos para o armazenamento da app (IndexedDB), confirmando o espaço livre antes.
import { useSyncExternalStore } from 'react';
import { dbAll, dbGet, dbPut, dbDel } from './mediaDb';
import { groupNames, parseName, sameKey } from './titles';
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
// Pasta ligada (não copia nada) onde o browser deixa: PC e Android recentes. Pastas da nuvem (Google Drive, etc.) não abrem
// assim no telemóvel; para essas, e nos outros browsers, há o seletor de ficheiros, que copia os vídeos para a app.
export const MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
export const canPickDir = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window && window.self === window.top;

// Pasta inteira: fica ligada à pasta original. Dá um cartão por filme, série ou coleção (ver titles.js);
// as que já existem não se repetem, só recebem os vídeos novos. Devolve { added: pastas, videos: n.º de vídeos novos nas que já existiam }
let picking = false; // o seletor de pastas já está aberto (dois toques seguidos no botão)
export async function addFolderFromDirectory() {
  if (picking) return null;
  picking = true;
  let root;
  try { root = await window.showDirectoryPicker({ id: 'steeldeck-mp4', mode: 'read' }); } catch (e) {
    if (e?.name === 'AbortError' || /already active/i.test(e?.message || '')) return null; // cancelado ou já aberto: não é erro
    throw new Error(t('Não foi possível abrir a pasta.'));
  } finally { picking = false; }
  const busy = (pct) => set({ busy: { text: t('A organizar as pastas…'), pct } });
  const added = []; const ids = []; let videos = 0;
  busy(0);
  try {
    const groups = (await split(root, root.name, 0)).sort((a, b) => collator.compare(a.name, b.name));
    if (!groups.length) throw new Error(t('A pasta não tem vídeos.'));
    const now = Date.now();
    for (const [i, g] of groups.entries()) {
      const cards = await sameFolder(g.dir); // cartões já feitos desta pasta (vários, se tem vários filmes)
      const has = new Set(cards.flatMap((f) => folderVideos(f.id).map((v) => v.name)));
      const fresh = g.videos.filter((v) => !has.has(v.path));
      const old = cards.find((f) => (f.part || '') === g.part) || (fresh.length < g.videos.length ? cards[0] : null);
      if (old && !fresh.length && (old.cover || (old.part || '') !== g.part)) continue;
      const folder = old ? { ...old } : { id: uid(), name: g.name, cover: null, createdAt: now - i, lastAt: 0, lastVideoId: null, kind: 'handle', dir: g.dir, root, part: g.part };
      if (!folder.cover) folder.cover = await firstCover(g.images);
      if (!old || folder.cover !== old.cover) await dbPut('folders', folder);
      for (const { handle, path } of fresh) {
        const id = uid(); ids.push(id);
        await dbPut('videos', { id, folderId: folder.id, name: path, title: cleanTitle(handle.name), src: 'handle', handle, size: 0, duration: 0, thumb: null, pos: 0 });
      }
      if (old) videos += fresh.length; else added.push(folder);
      busy(Math.round(((i + 1) / groups.length) * 100));
    }
  } finally { set({ busy: null }); await loadLibrary(); }
  processMeta(ids);
  return { added, videos };
}
async function sameFolder(dir) {
  const out = [];
  for (const f of state.folders) { try { if (f.dir && await f.dir.isSameEntry(dir)) out.push(f); } catch { /* ligação antiga estragada */ } }
  return out;
}
const PART_RE = /^(extras?|b[oó]nus|featurettes?|behind the scenes|trailers?|samples?|subs?|legendas|(cd|dis[ck]o?|dvd)[ ._-]*\d+)$/i; // fazem parte do filme onde estão
const SEASON_RE = /^(temporada|season|s)[ ._-]*\d+$/i; // "Temporada 1" sozinho não diz a série: junta-se o nome da pasta de cima
async function split(dir, name, depth) {
  const own = { dir, name, videos: [], images: [] }; const groups = []; const extras = [];
  for await (const [n, h] of dir.entries()) {
    if (/^[.$]/.test(n)) continue;
    if (h.kind === 'file') { if (VIDEO_RE.test(n)) own.videos.push({ handle: h, path: n }); else if (IMAGE_RE.test(n)) own.images.push(h); }
    else if (PART_RE.test(n)) await walk(h, `${n}/`, extras, 1);
    else if (depth < 3) groups.push(...await split(h, SEASON_RE.test(n) ? `${name} - ${n}` : n, depth + 1));
  }
  if (own.videos.length || (extras.length && !groups.length)) {
    const parts = separate(own); parts[0].videos.push(...extras);
    return [...parts, ...groups];
  }
  const shared = own.images.filter((h) => COVER_RE.test(h.name)); // capa da série serve às temporadas sem capa
  return groups.map((g) => (g.images.length ? g : { ...g, images: shared }));
}
// vídeos soltos na mesma pasta: um cartão por filme ou série. part distingue os cartões da mesma pasta ('' = pasta inteira)
function separate({ name, videos, images, ...g }) {
  const parts = groupNames(name, videos.map((v) => v.path || v.name));
  if (parts.length < 2) return [{ ...g, name, videos, images, part: '' }];
  return parts.map((p) => {
    const title = cardName(p) || name; const vs = p.idx.map((i) => videos[i]);
    return { ...g, name: title, videos: vs, images: coversOf(images, p.title, vs, sameKey(parseName(name).title) === sameKey(p.title)), part: `${p.type}:${sameKey(title)}` };
  });
}
const cardName = (p) => (p.season === null ? p.title : `${p.title} - ${t('Temporada {n}', { n: p.season })}`);
// imagem com o nome do filme ou de um dos vídeos; a capa geral (capa.jpg…) só serve ao título que dá nome à pasta
function coversOf(images, title, videos, general) {
  const stems = new Set([sameKey(title), ...videos.map((v) => sameKey((v.path || v.name).replace(/\.[^.]+$/, '')))]);
  const own = images.filter((h) => stems.has(sameKey(h.name.replace(/\.[^.]+$/, ''))) || stems.has(sameKey(parseName(h.name).title)));
  return own.length ? own : general ? images.filter((h) => COVER_RE.test(h.name)) : [];
}
async function walk(dir, prefix, out, depth) {
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'file' && VIDEO_RE.test(name)) out.push({ handle: h, path: prefix + name });
    else if (h.kind === 'directory' && depth < 2) await walk(h, `${prefix}${name}/`, out, depth + 1);
  }
}
// capa automática: imagem dentro da pasta (se estiver estragada, fica sem capa)
async function firstCover(images) {
  const h = images.find((x) => COVER_RE.test(x.name)) || [...images].sort((a, b) => collator.compare(a.name, b.name))[0];
  try { return h ? await coverData(h.getFile ? await h.getFile() : h) : null; } catch { return null; }
}

// Ficheiros escolhidos (todos os browsers): copiados para a app. Sem pasta indicada, separa-os em cartões como nas pastas;
// as imagens escolhidas ao mesmo tempo servem de capa. Devolve { added: pastas novas, videos: n.º juntos às que já existiam }
export async function addFiles(files, folderId = null) {
  const all = [...files]; const isImage = (f) => IMAGE_RE.test(f.name) || f.type.startsWith('image/');
  const list = all.filter((f) => !isImage(f) && (VIDEO_RE.test(f.name) || f.type.startsWith('video/')));
  if (!list.length) throw new Error(t('Nenhum vídeo nos ficheiros escolhidos.'));
  const target = folderId ? state.folders.find((f) => f.id === folderId) : null;
  const images = all.filter(isImage);
  const parts = target ? [{ videos: list, images, folder: target }] : groupNames('', list.map((f) => f.name)).map((p, _, ps) => {
    const videos = p.idx.map((i) => list[i]);
    const name = cardName(p) || commonName(videos) || `${t('Pasta')} ${state.folders.length + 1}`;
    // o mesmo filme ou série escolhido outra vez: junta-se ao cartão que já existe
    return { name, videos, images: ps.length > 1 ? coversOf(images, p.title, videos, false) : images, folder: state.folders.find((f) => f.kind === 'copy' && sameKey(f.name) === sameKey(name) && sameKey(name)) };
  });
  for (const p of parts) if (p.folder && !target) { const has = new Set(folderVideos(p.folder.id).map((v) => `${v.name}|${v.size}`)); p.videos = p.videos.filter((f) => !has.has(`${f.name}|${f.size}`)); }
  const total = parts.reduce((s, p) => s + p.videos.reduce((n, f) => n + f.size, 0), 0);
  const est = await navigator.storage?.estimate?.().catch(() => null);
  if (est?.quota && est.quota - est.usage < total * 1.05) throw new Error(t('Sem espaço: precisas de {n} livres.', { n: fmtSize(total) }));
  try { await navigator.storage?.persist?.(); } catch { /* opcional */ }
  const ids = []; const added = []; let videos = 0; let done = 0; const now = Date.now();
  set({ busy: { text: t('A copiar vídeos…'), pct: 0 } });
  try {
    for (const [i, p] of parts.entries()) {
      const folder = p.folder ? { ...p.folder } : { id: uid(), name: p.name, cover: null, createdAt: now - i, lastAt: 0, lastVideoId: null, kind: 'copy' };
      if (!folder.cover) folder.cover = await firstCover(p.images);
      if (!p.folder || folder.cover !== p.folder.cover) await dbPut('folders', folder);
      if (p.folder) videos += p.videos.length; else added.push(folder);
      for (const f of p.videos) {
        const id = uid();
        try { await dbPut('blobs', { id, blob: f }); } catch (e) { throw new Error(e?.name === 'QuotaExceededError' ? t('Sem espaço suficiente no dispositivo.') : t('Não foi possível guardar {f}.', { f: f.name })); }
        await dbPut('videos', { id, folderId: folder.id, name: f.name, title: cleanTitle(f.name), src: 'blob', size: f.size, type: f.type, duration: 0, thumb: null, pos: 0 });
        ids.push(id); done += f.size;
        set({ busy: { text: t('A copiar vídeos…'), pct: total ? Math.round((done / total) * 100) : 100 } });
      }
    }
  } finally { set({ busy: null }); await loadLibrary(); }
  processMeta(ids);
  return { added, videos };
}
function commonName(list) {
  const names = list.map((f) => cleanTitle(f.name));
  let p = names[0] || '';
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

// capa: imagem reduzida a 400x600 (2:3) e guardada como JPEG
async function coverData(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(t('Imagem inválida.'))); i.src = url; });
    const W = 400; const H = 600; const c = document.createElement('canvas'); c.width = W; c.height = H;
    const s = Math.max(W / img.width, H / img.height); const w = img.width * s; const h = img.height * s;
    c.getContext('2d').drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    return c.toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(url); }
}
export async function setCover(id, file) {
  const cover = await coverData(file);
  const f = await dbGet('folders', id); if (!f) return;
  await dbPut('folders', { ...f, cover }); await loadLibrary();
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
    // pede pela pasta escolhida: uma autorização serve a todos os cartões que vieram dela
    const target = folder?.root || folder?.dir || h;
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
