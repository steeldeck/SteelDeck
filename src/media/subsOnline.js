// Legendas PT automáticas (SteelCine+): o servidor do Alloy-C procura no OpenSubtitles (a chave fica só no servidor).
// Procura pelo "hash" do ficheiro (acerta na versão exata do filme) e pelo nome (título, ano, SxxEyy); PT-PT primeiro.
import { backendUrl } from '@/alloy/backend';
import { getLib } from './library';
import { dbGet } from './mediaDb';
import { setSubText } from './mediaUi';
import { t } from '@/i18n';

const JUNK = /\b(1080p|720p|480p|2160p|4k|uhd|hdr|x26[45]|h\.?26[45]|hevc|web-?dl|web-?rip|webrip|bluray|blu-ray|brrip|bdrip|dvdrip|hdtv|hdrip|aac\d?(\.\d)?|ac3|dts|ddp?5\.?1|5\.1|10bit|yify|yts|rarbg|proper|repack|extended|dublado|legendado|dual|audio|multi|pt-?br|pt-?pt|eng?)\b.*$/i;

/** Nome do ficheiro -> { q, year, season, episode } (ex.: "The.Office.S02E03.720p" -> The Office, 2, 3). */
export function parseName(name) {
  let s = String(name || '').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  // número de ordem de uma coleção ("1.Harry Potter…", "01 - Título", "2) Título"); "28.Days.Later" fica como está
  s = s.replace(/^\d{1,2}\s*(?:\.(?=[^.]*$)|\s-\s|\))\s*(?=[A-Za-z])/, '');
  s = s.replace(/[._]+/g, ' ');
  let season = 0; let episode = 0; let year = 0;
  const se = s.match(/\bS(\d{1,2})\s?E(\d{1,3})\b/i) || s.match(/\b(\d{1,2})x(\d{2,3})\b/i);
  if (se) { season = +se[1]; episode = +se[2]; s = s.slice(0, se.index); }
  const y = s.match(/[([ ]((?:19|20)\d\d)[)\] ]?/);
  if (y) { year = +y[1]; s = s.slice(0, y.index); }
  s = s.replace(JUNK, '').replace(/[[\](){}-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return { q: s, year, season, episode };
}

// hash do OpenSubtitles: tamanho + soma (64 bits) dos primeiros e últimos 64 KB do ficheiro
export async function osHash(file) {
  const CH = 65536; if (!file || file.size < CH * 2) return '';
  const sum = async (blob) => { const dv = new DataView(await blob.arrayBuffer()); let h = 0n; for (let i = 0; i + 8 <= dv.byteLength; i += 8) h = (h + dv.getBigUint64(i, true)) & 0xffffffffffffffffn; return h; };
  let h = BigInt(file.size);
  h = (h + await sum(file.slice(0, CH)) + await sum(file.slice(file.size - CH))) & 0xffffffffffffffffn;
  return h.toString(16).padStart(16, '0');
}

// vídeos que não estão na biblioteca (servidor em casa): { id, name, hash }
const extra = new Map();
export const registerVideo = (v) => extra.set(v.id, { ...extra.get(v.id), ...v });
const findVideo = (id) => extra.get(id) || getLib().videos.find((x) => x.id === id);

async function videoFile(v) {
  try {
    if (v.src === 'blob') return (await dbGet('blobs', v.id))?.blob || null;
    return await v.handle?.getFile();
  } catch { return null; }
}

async function api(path) {
  const base = backendUrl();
  let r;
  try { r = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(60000) }); } catch { throw new Error(t('Servidor indisponível. Tenta daqui a pouco (pode estar a acordar).')); }
  if (!r.ok) { let m = ''; try { m = (await r.json()).detail; } catch { /* */ } throw new Error(m || `${t('Erro')} ${r.status}`); }
  return r;
}

const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const toks = (x) => new Set(norm(x).split(' ').filter((w) => w.length > 1));

/** O que a app vai procurar para este vídeo (o utilizador pode corrigir no painel). */
export function guessFor(videoId) {
  const v = findVideo(videoId);
  return v ? parseName(v.name || v.title) : { q: '', year: 0, season: 0, episode: 0 };
}

/**
 * Procura legendas PT. Só ficam as do filme/episódio certo (título, ano, temporada/episódio) e, entre essas,
 * primeiro as feitas para este ficheiro (hash), depois PT-PT, depois as da mesma versão (BluRay/WEB, 1080p, grupo).
 */
export async function searchSubs(videoId, override = null) {
  const v = findVideo(videoId); if (!v) throw new Error(t('Vídeo não encontrado.'));
  const n = override || parseName(v.name || v.title);
  const file = v.hash ? null : await videoFile(v); const hash = override ? '' : v.hash || (file ? await osHash(file).catch(() => '') : '');
  const qs = new URLSearchParams({ q: n.q || v.title || '' });
  if (n.year) qs.set('year', n.year); if (n.season) qs.set('season', n.season); if (n.episode) qs.set('episode', n.episode); if (hash) qs.set('hash', hash);
  const j = await (await api(`/subs/search?${qs}`)).json();
  const all = j.results || [];
  const q = norm(n.q).replace(/^\d{1,2} (?=[a-z])/, '');
  const fileToks = toks(v.name || v.title);
  const right = (r) => {
    if (r.match) return true;
    const names = [r.title, r.parent].map(norm).filter(Boolean);
    // o título no OpenSubtitles pode ser o de outro país (Philosopher's/Sorcerer's Stone): o nome da versão também conta
    const rel = norm(r.release);
    const nameOk = !q || names.some((x) => x === q || x.includes(q) || (q.includes(x) && x.length > 3)) || (q.length > 3 && rel.includes(q));
    const yearOk = !n.year || !r.year || Math.abs(r.year - n.year) <= 1 || n.season;
    const epOk = !n.season || ((!r.season || r.season === n.season) && (!r.episode || r.episode === n.episode));
    return nameOk && yearOk && epOk;
  };
  const sure = all.filter(right);
  const list = (sure.length ? sure : all).map((r) => {
    const rt = toks(r.release); let same = 0; rt.forEach((w) => { if (fileToks.has(w)) same++; });
    return { ...r, same, unsure: !sure.length };
  });
  list.sort((a, b) => (b.match - a.match) || ((a.lang !== 'pt-PT') - (b.lang !== 'pt-PT')) || (b.same - a.same) || (b.downloads - a.downloads));
  return { query: n, results: list.slice(0, 12) };
}

/** Descarrega a legenda escolhida e liga-a ao vídeo. */
export async function applyOnlineSub(item, still = () => true) {
  const vtt = await (await api(`/subs/file/${item.file_id}`)).text();
  const name = `${item.lang === 'pt-PT' ? 'PT-PT' : 'PT-BR'} · ${item.release || item.title}`.slice(0, 80);
  if (still()) setSubText(vtt, name);
}

// partilhado com o painel de legendas do leitor: resultados já procurados e legenda escolhida de cada vídeo
export const subsCache = new Map();
export const subsPicked = new Map(); // vídeo -> file_id

/** Procura e liga sozinha a melhor legenda PT. Só liga se o título (e o episódio) baterem certo; still() confirma que ainda é preciso. */
export async function autoOnlineSub(videoId, still) {
  if (!subsCache.has(videoId)) subsCache.set(videoId, { loading: false, results: (await searchSubs(videoId)).results, error: '' });
  const { results } = subsCache.get(videoId);
  const it = results.find((r) => r.file_id === subsPicked.get(videoId)) || results[0];
  if (!it || it.unsure || !still()) return false;
  await applyOnlineSub(it, still);
  subsPicked.set(videoId, it.file_id);
  return still();
}
