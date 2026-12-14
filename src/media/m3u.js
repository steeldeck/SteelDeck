// Parser M3U/M3U8 (#EXTINF) + agrupamento por país.
// Ordem do agrupamento: tvg-country -> group-title que seja um país -> group-title -> "Geral / Todos os Canais".
// Assim qualquer lista funciona, mesmo sem etiquetas de país.

const ATTR = /([\w-]+)="([^"]*)"/g;
export const GENERAL = 'Geral / Todos os Canais';

export function parseM3U(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/);
  if (!lines.some((l) => l.startsWith('#EXTINF'))) throw new Error('A lista não tem canais (#EXTINF).');
  const out = []; let cur = null; let grp = '';
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (l.startsWith('#EXTINF')) {
      const comma = findTitleComma(l);
      const head = l.slice(0, comma); const name = l.slice(comma + 1).trim();
      const a = {}; let m; ATTR.lastIndex = 0;
      while ((m = ATTR.exec(head))) a[m[1].toLowerCase()] = m[2].trim();
      cur = { name: a['tvg-name'] || name || 'Canal', title: name, id: a['tvg-id'] || '', logo: a['tvg-logo'] || '',
        country: a['tvg-country'] || '', language: a['tvg-language'] || '', group: a['group-title'] || grp || '' };
      continue;
    }
    if (l.startsWith('#EXTGRP:')) { grp = l.slice(8).trim(); if (cur && !cur.group) cur.group = grp; continue; }
    if (l.startsWith('#')) continue; // #EXTVLCOPT, #KODIPROP, …
    if (cur && /^(https?|rtmp|rtsp|udp|rtp):\/\//i.test(l)) {
      cur.url = l; cur.key = `${out.length}`;
      out.push(cur);
    }
    cur = null;
  }
  if (!out.length) throw new Error('A lista não tem canais válidos.');
  return out;
}

// a vírgula do título é a primeira fora de aspas
function findTitleComma(l) {
  let q = false;
  for (let i = 0; i < l.length; i++) { if (l[i] === '"') q = !q; else if (l[i] === ',' && !q) return i; }
  return l.length;
}

// ---------- países ----------
let maps = null;
function regionMaps() {
  if (maps) return maps;
  const byName = new Map(); const ptName = new Map();
  let en = null; let pt = null;
  try { en = new Intl.DisplayNames(['en'], { type: 'region' }); pt = new Intl.DisplayNames(['pt-PT'], { type: 'region' }); } catch { /* browser antigo */ }
  const A = 65;
  for (let i = 0; i < 26; i++) for (let j = 0; j < 26; j++) {
    const code = String.fromCharCode(A + i, A + j);
    const n = en?.of(code); if (!n || n === code) continue;
    byName.set(norm(n), code);
    const p = pt?.of(code); if (p && p !== code) { ptName.set(code, p); byName.set(norm(p), code); }
  }
  [['usa', 'US'], ['uk', 'GB'], ['united kingdom', 'GB'], ['south korea', 'KR'], ['north korea', 'KP'], ['russia', 'RU'], ['czech republic', 'CZ'], ['ivory coast', 'CI'], ['cape verde', 'CV'], ['vietnam', 'VN'], ['turkey', 'TR'], ['macau', 'MO'], ['kosovo', 'XK'], ['east timor', 'TL'], ['bosnia', 'BA']]
    .forEach(([k, v]) => byName.set(k, v));
  ptName.set('XK', 'Kosovo');
  maps = { byName, ptName };
  return maps;
}
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

export const flagOf = (code) => (/^[A-Z]{2}$/.test(code || '') && code !== 'XK' ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '📺');

function countryOf(ch) {
  const { byName } = regionMaps();
  const tc = (ch.country || '').split(/[;,]/)[0].trim();
  if (/^[a-z]{2}$/i.test(tc)) return tc.toUpperCase() === 'UK' ? 'GB' : tc.toUpperCase();
  if (tc && byName.has(norm(tc))) return byName.get(norm(tc));
  const g = (ch.group || '').split(';')[0].trim();
  if (g && byName.has(norm(g))) return byName.get(norm(g));
  // tvg-id do iptv-org: "RTP1.pt@SD" -> PT (listas por categoria em vez de país)
  const m = /\.([a-z]{2})(?:@|$)/i.exec(ch.id || '');
  if (m) { const c = m[1].toUpperCase() === 'UK' ? 'GB' : m[1].toUpperCase(); if (regionMaps().ptName.has(c)) return c; }
  return null;
}

// Agrupa: [{ key, name, code, flag, channels }] — ordenado por nome
export function groupChannels(list) {
  const { ptName } = regionMaps();
  const groups = new Map();
  for (const ch of list) {
    const code = countryOf(ch);
    const gname = code ? ptName.get(code) || code : (ch.group || '').split(';')[0].trim() || GENERAL;
    const key = code || `g:${gname}`;
    if (!groups.has(key)) groups.set(key, { key, name: gname, code, flag: flagOf(code), channels: [] });
    groups.get(key).channels.push(ch);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
}

// idioma curto para o cartão (POR, ENG…): tvg-language, senão nada
export function langTag(ch) {
  const l = (ch.language || '').split(/[;,]/)[0].trim();
  if (!l) return '';
  return l.slice(0, 3).toUpperCase();
}

// "RTP 1 (720p) [Not 24/7]" -> { clean: "RTP 1", quality: "720p", note: "Not 24/7" }
export function splitTitle(t) {
  const q = /\((\d{3,4}p)\)/.exec(t || '')?.[1] || '';
  const note = /\[([^\]]+)\]/.exec(t || '')?.[1] || '';
  const clean = String(t || '').replace(/\(\d{3,4}p\)/, '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
  return { clean, quality: q, note };
}
