// VaultCine — vídeos guardados no PC de casa (alloy-c-backend/local). A sessão fica só em memória: ao fechar a app sai.
// Nome e senha são confirmados no PC; aqui não se guarda nenhum dos dois.
import { findHome } from '@/alloy/backend';
import { IS_ARTIFACT } from '@/api/base44Client';
import { t } from '@/i18n';

export const DEMO = IS_ARTIFACT; // no claude.ai não há ligação ao PC: simula o acesso só para testar o ecrã
let token = ''; let base = '';
export const hasSession = () => !!token;
const err = (msg, status) => Object.assign(new Error(msg), { status });

async function call(path, body, raw = false, timeout = 20000) {
  if (DEMO) return demo(path, body);
  // em desenvolvimento, VITE_CINE_HOME aponta para um servidor local
  if (!base) base = import.meta.env.VITE_CINE_HOME || await findHome(true);
  if (!base) throw err(t('O PC não está ligado ou não tem internet.'), 0);
  let r;
  try {
    r = await fetch(base + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(timeout),
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { base = ''; throw err(t('O PC não respondeu. Tenta outra vez.'), 0); }
  if (r.ok) return raw ? r.text() : r.json();
  const d = await r.json().catch(() => ({}));
  if (r.status === 404 && d.detail === 'Not Found') throw err(t('O PC ainda não tem a pasta de vídeos configurada (corre o INSTALAR.bat outra vez).'), 404);
  if (r.status === 401 && token && path !== '/cine/login') token = '';
  throw err(t(typeof d.detail === 'string' ? d.detail : 'O PC recusou o pedido.'), r.status);
}

export async function login(name, password) {
  token = '';
  const r = await call('/cine/login', { name, password });
  token = r.token; return r;
}
export async function setAccess(name, password, current = '') { const r = await call('/cine/access', { name, password, current }); token = r.token; return r; }
export async function logout() { const had = token; if (had) await call('/cine/logout', {}).catch(() => {}); token = ''; }
export const listVideos = (refresh = false) => call(`/cine/list${refresh ? '?refresh=true' : ''}`);
/** Endereço da capa de um vídeo (já vem assinado na lista); '' sem capa. */
export const coverUrl = (path) => (path && base ? base + path : '');
export async function streamUrl(id) { if (DEMO) return './demo/steelcine.webm'; const r = await call(`/cine/link/${id}`); return base + r.path; }

/** Legendas de um vídeo: ficheiros ao lado dele e as que vêm dentro do próprio vídeo (português primeiro). */
export async function videoTracks(v) {
  const files = v.subs.map((name, n) => ({ key: `f${n}`, label: name.replace(/\.[^.]+$/, ''), path: `/cine/sub/${v.id}/${n}`, file: name, auto: n === 0 }));
  // servidor antigo ou sem ffmpeg: ficam só os ficheiros
  const r = await call(`/cine/tracks/${v.id}`).catch(() => ({ hash: '', tracks: [] }));
  const inside = r.tracks.map((x) => ({ key: `t${x.index}`, label: x.label, path: `/cine/track/${v.id}/${x.index}`, auto: /^pt/.test(x.lang) && !x.forced }));
  return { hash: r.hash, tracks: [...files, ...inside] };
}
export const trackText = (x) => call(x.path, null, true, 95000);
/** Volume da fala ao longo do vídeo (10 valores por segundo), medido no PC. null: servidor antigo ou sem ffmpeg. */
export async function pcSound(id) {
  for (let i = 0; i < 6; i++) {
    const x = await call(`/cine/som/${id}`, null, true, 60000).catch(() => '');
    if (!x) return null;
    if (x !== '...') return Float32Array.from(x, (c) => 3 + (c.charCodeAt(0) - 35) / 10);
  }
  return null;
}

// onde ficou cada vídeo: { id: [posição, duração] } (os ids não revelam nomes)
const KEY = 'sc_pos';
export const readPos = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export function savePos(id, pos, dur) {
  const all = readPos(); delete all[id];
  if (pos > 5 && pos < dur * 0.95) all[id] = [Math.round(pos), Math.round(dur)];
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-300)))); } catch { /* cheio */ }
}

// ---------- simulação (só no claude.ai; esquece tudo ao recarregar) ----------
let acc = null;
const demoVideos = () => {
  const many = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));
  const F = {
    'Disney Collection 1937-2008': many(126, (i) => `Clássico ${i}.mp4`),
    'Five Nights at Freddy\'s': ['Five Nights at Freddy\'s (2023).mp4', 'Five Nights at Freddy\'s 2 (2025).mp4'],
    'Fallout.2024.S01': many(8, (i) => `Fallout.2024.S01E0${i}.mkv`), 'Fallout.S02': many(8, (i) => `Fallout - S02E0${i}.mp4`),
    'Harry Potter All Movies Collection (2001-2011)': many(8, (i) => `${i}. Harry Potter.mkv`),
    'The Last of Us - Temporada 1': many(10, (i) => `The Last of Us - S01E${String(i - 1).padStart(2, '0')}.mp4`), 'The Last of Us - Temporada 2': many(7, (i) => `The Last of Us - S02E0${i}.mp4`),
  };
  return Object.entries(F).flatMap(([folder, names], a) => names.map((name, b) => ({ id: `demo${a}-${b}`, name, folder, size: 1.4e9, subs: [] })));
};
async function demo(path, b) {
  await new Promise((r) => setTimeout(r, 250));
  const same = (x, y) => x.trim().toLowerCase() === y.trim().toLowerCase();
  if (path === '/cine/login') {
    const ok = acc ? same(b.name, acc.name) && b.password === acc.password : same(b.name, 'Mr.Steel') && b.password === 'admin';
    if (!ok) throw err(t('Nome ou senha errados.'), 401);
    return { setup: !acc, token: 'demo', name: acc?.name };
  }
  if (path === '/cine/access') {
    if (acc && b.current !== acc.password) throw err(t('A senha atual está errada.'), 403);
    if (b.password.length < 8) throw err(t('A senha tem de ter pelo menos 8 caracteres.'), 400);
    if (/admin/i.test(b.password) || same(b.password, b.name)) throw err(t('Escolhe outra senha: não pode ter «admin» nem ser igual ao nome.'), 400);
    acc = { name: b.name, password: b.password }; return { token: 'demo', name: b.name };
  }
  if (path.startsWith('/cine/list')) return { name: acc?.name, missing: [], videos: demoVideos() };
  if (path.startsWith('/cine/tracks')) return { hash: '', tracks: [{ index: 1, lang: 'pt-PT', label: 'Português (Portugal)' }, { index: 2, lang: 'pt-BR', label: 'Português (Brasil)' }, { index: 3, lang: 'en', label: 'Inglês' }] };
  if (path.startsWith('/cine/track/')) return `WEBVTT\n\n00:00.500 --> 00:30.000\n${['Legenda de teste em português de Portugal', 'Legenda de teste em português do Brasil', 'Test subtitles in English'][path.slice(-1) - 1]}\n`;
  if (path === '/cine/logout') return {};
  throw err(t('Teste no artefacto: aqui não há ligação ao PC, por isso o vídeo não abre.'), 0);
}
