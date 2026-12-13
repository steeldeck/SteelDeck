// IPTV por link M3U: endereço (Definições), descarga, parse, cache local (IndexedDB) e estado dos canais.
import { useSyncExternalStore } from 'react';
import { parseM3U, groupChannels, splitTitle } from './m3u';
import { kvGet, kvSet } from './mediaDb';
import { t } from '@/i18n';

export const IPTV_DEFAULT_URL = 'https://iptv-org.github.io/iptv/index.country.m3u';
const URL_KEY = 'iptv_m3u_url';
const LINKS_KEY = 'iptv_m3u_links';

let state = { url: readUrl(), links: readLinks(), channels: [], groups: [], status: 'idle', error: '', updatedAt: 0, failed: {} };
const subs = new Set();
const set = (p) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const getIptv = () => state;
export const useIptv = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getIptv);

function readUrl() { try { const v = localStorage.getItem(URL_KEY); return v == null ? IPTV_DEFAULT_URL : v; } catch { return IPTV_DEFAULT_URL; } }
function readLinks() { try { return JSON.parse(localStorage.getItem(LINKS_KEY) || '[]'); } catch { return []; } }

export function validateM3uUrl(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  let u; try { u = new URL(s); } catch { throw new Error(t('Link inválido. Usa um endereço http(s)://…')); }
  if (!/^https?:$/.test(u.protocol)) throw new Error(t('Link inválido. Usa um endereço http(s)://…'));
  return u.href;
}

// muda o link ativo (vazio = sem IPTV) e guarda-o na lista de links do utilizador
export async function setM3uUrl(v) {
  const url = validateM3uUrl(v);
  try { localStorage.setItem(URL_KEY, url); } catch { /* */ }
  const links = url && !state.links.includes(url) ? [url, ...state.links].slice(0, 12) : state.links;
  try { localStorage.setItem(LINKS_KEY, JSON.stringify(links)); } catch { /* */ }
  set({ url, links, channels: [], groups: [], error: '', updatedAt: 0, status: 'idle' });
  if (url) await loadIptv(true);
}
export function forgetLink(url) {
  const links = state.links.filter((x) => x !== url);
  try { localStorage.setItem(LINKS_KEY, JSON.stringify(links)); } catch { /* */ }
  set({ links });
}

const cacheKey = (url) => `m3u:${url}`;
// todos os canais ficam na lista; os que o browser não toca (http:// numa página segura) abrem no VLC — ver external.js
function apply(channels, extra) { set({ channels, groups: groupChannels(channels), ...extra }); }
let inflight = null;
// carrega da cache (instantâneo) e, se for preciso ou forçado, descarrega de novo
export async function loadIptv(force = false) {
  const url = state.url;
  if (!url) { set({ status: 'idle', channels: [], groups: [] }); return; }
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      if (!state.channels.length) {
        const c = await kvGet(cacheKey(url)).catch(() => null);
        if (c?.channels?.length) apply(c.channels, { updatedAt: c.at, status: 'ready', error: '' });
      }
      const stale = Date.now() - (state.updatedAt || 0) > 12 * 3600e3;
      if (!force && state.channels.length && !stale) return;
      set({ status: state.channels.length ? 'refreshing' : 'loading', error: '' });
      const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 45000);
      let text;
      try {
        const r = await fetch(url, { signal: ac.signal, cache: 'no-store' });
        if (!r.ok) throw new Error(t('O servidor respondeu {s}.', { s: r.status }));
        text = await r.text();
      } catch (e) {
        throw new Error(e?.name === 'AbortError' ? t('A lista demorou demasiado a responder.') : e?.message?.startsWith(t('O servidor')) ? e.message : t('Não foi possível descarregar a lista (sem rede ou o servidor bloqueia o acesso).'));
      } finally { clearTimeout(to); }
      const channels = parseM3U(text).map(({ key, ...c }, i) => ({ ...c, key: String(i) }));
      if (state.url !== url) return; // o link mudou entretanto
      const at = Date.now();
      apply(channels, { updatedAt: at, status: 'ready', error: '' });
      kvSet(cacheKey(url), { channels, at }).catch(() => {});
    } catch (e) {
      set({ status: state.channels.length ? 'ready' : 'error', error: t(e.message || 'Erro ao ler a lista.') });
    } finally { inflight = null; }
  })();
  return inflight;
}

export const groupByKey = (key, s = state) => s.groups.find((g) => g.key === key) || null;
export const channelByKey = (key, s = state) => s.channels.find((c) => c.key === key) || null;
export function markChannel(key, ok) { const failed = { ...state.failed }; if (ok) delete failed[key]; else failed[key] = true; set({ failed }); }

// países em destaque: lusófonos primeiro, depois os maiores
const FEATURED = ['PT', 'BR', 'AO', 'ES', 'MZ', 'CV'];
export function featuredGroups(s = state, n = 4) {
  const out = FEATURED.map((c) => s.groups.find((g) => g.code === c)).filter(Boolean);
  for (const g of [...s.groups].sort((a, b) => b.channels.length - a.channels.length)) if (!out.includes(g)) out.push(g);
  return out.slice(0, n);
}

// Fontes alternativas do mesmo canal (Player 1/2/3): entradas da lista com o mesmo tvg-id ou o mesmo nome.
// As que só abrem no VLC (http:// numa página segura) ficam de fora. Máximo 3.
const SECURE = typeof window !== 'undefined' && window.location.protocol === 'https:';
const sameName = (c) => splitTitle(c.title || c.name).clean.toLowerCase();
export function channelSources(ch, s = state, max = 3) {
  if (!ch) return [];
  const name = sameName(ch); const urls = [ch.url];
  for (const c of s.channels) {
    if (urls.length >= max) break;
    if (c === ch || urls.includes(c.url) || (SECURE && /^http:/i.test(c.url))) continue;
    if ((ch.id && c.id === ch.id) || sameName(c) === name) urls.push(c.url);
  }
  return urls;
}
