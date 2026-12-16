// Legendas PT automáticas (SteelCine+): o servidor do Alloy-C procura no OpenSubtitles (a chave fica só no servidor).
// Procura pelo "hash" do ficheiro (acerta na versão exata do filme) e pelo nome (título, ano, SxxEyy); PT-PT primeiro.
import { backendUrl } from '@/alloy/backend';
import { getLib } from './library';
import { dbGet } from './mediaDb';
import { setUi, getUi } from './mediaUi';
import { t } from '@/i18n';

const JUNK = /\b(1080p|720p|480p|2160p|4k|uhd|hdr|x26[45]|h\.?26[45]|hevc|web-?dl|web-?rip|webrip|bluray|blu-ray|brrip|bdrip|dvdrip|hdtv|hdrip|aac\d?(\.\d)?|ac3|dts|ddp?5\.?1|5\.1|10bit|yify|yts|rarbg|proper|repack|extended|dublado|legendado|dual|audio|multi|pt-?br|pt-?pt|eng?)\b.*$/i;

/** Nome do ficheiro -> { q, year, season, episode } (ex.: "The.Office.S02E03.720p" -> The Office, 2, 3). */
export function parseName(name) {
  let s = String(name || '').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ');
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

/** Procura legendas PT para o vídeo que está a dar. */
export async function searchSubs(videoId) {
  const v = getLib().videos.find((x) => x.id === videoId); if (!v) throw new Error(t('Vídeo não encontrado.'));
  const n = parseName(v.name || v.title);
  const file = await videoFile(v); const hash = file ? await osHash(file).catch(() => '') : '';
  const qs = new URLSearchParams({ q: n.q || v.title || '' });
  if (n.year) qs.set('year', n.year); if (n.season) qs.set('season', n.season); if (n.episode) qs.set('episode', n.episode); if (hash) qs.set('hash', hash);
  const j = await (await api(`/subs/search?${qs}`)).json();
  return { query: n, results: j.results || [] };
}

/** Descarrega a legenda escolhida e liga-a ao vídeo. */
export async function applyOnlineSub(item) {
  const vtt = await (await api(`/subs/file/${item.file_id}`)).text();
  const url = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
  const old = getUi().sub; if (old?.url) URL.revokeObjectURL(old.url);
  setUi({ sub: { url, name: `${item.lang === 'pt-PT' ? 'Português (PT)' : 'Português (BR)'} · ${item.release || item.title}`.slice(0, 80) } });
}
