// Nomes de ficheiros e pastas -> filmes, séries e coleções. Usado na biblioteca SteelCine+ e no VaultCine.
const EXT_RE = /\.(mp4|m4v|webm|mkv|mov|ogv|avi|ts|3gp|jpe?g|png|webp|avif)$/i;
const RELEASE_RE = /\b(2160p|1080p|720p|480p|4k|uhd|x ?26[45]|h ?26[45]|hevc|blu-?ray|b[rd]rip|web-?(rip|dl)|hdtv|dvdrip|dual audio|complete|amzn|dsnp|hmax|remux)\b/i;
const EP_RE = /\bS(\d{1,2}) ?E(\d{1,3})\b|\b(\d{1,2})x(\d{2,3})\b|\b(?:E|Ep|Epis[oó]dio|Episode)[ .-]?(\d{1,4})\b/i;
const SEASON_RE = /\b(?:temporada|season) ?(\d{1,2})\b|\bS(\d{1,2})\b/i;
const COLLECTION_RE = /cole[cç][aã]o|colec[cç][aã]o|collection|trilog|\bsaga\b|antolog|filmografia/i;
const tidy = (s) => s.replace(/\s+/g, ' ').replace(/^[\s\-–:,(]+|[\s\-–:,([]+$/g, '').trim();

/** @returns {{ title: string, season: number|null, ep: number|null, year: string, release: boolean }} */
export function parseName(raw) {
  let s = String(raw).replace(EXT_RE, '').replace(/\[[^\]]*\]/g, ' ').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  const rel = s.match(RELEASE_RE); if (rel?.index) s = s.slice(0, rel.index);
  const e = s.match(EP_RE); const sea = s.match(SEASON_RE);
  const season = e?.[1] ?? e?.[3] ?? sea?.[1] ?? sea?.[2] ?? null;
  const cut = Math.min(e ? e.index : Infinity, sea ? sea.index : Infinity);
  if (cut !== Infinity) s = s.slice(0, cut);
  // ano: "Filme (2023)", "Filme 2023" ou "1941 - Dumbo"; intervalos (2001-2011) ficam no título
  const y = /\b(19|20)\d{2} ?[-–] ?(19|20)\d{2}\b/.test(s) ? null : s.match(/^((?:19|20)\d{2}) ?[-–] ?(?=\S)/) || s.match(/\(((?:19|20)\d{2})\)/) || s.match(/(?!^)\b((?:19|20)\d{2})\b(?!.*\b(?:19|20)\d{2}\b)/);
  if (y) s = y.index ? s.slice(0, y.index) : s.slice(y[0].length);
  return { title: tidy(s), season: season === null ? null : Number(season), ep: e ? Number(e[2] ?? e[4] ?? e[5]) : null, year: y ? y[1] : '', release: !!rel };
}
export const sameKey = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * Separa os vídeos de uma pasta: filmes diferentes ficam sozinhos; episódios da mesma série e coleções ficam juntos.
 * @param {string} folder nome da pasta ('' = ficheiros soltos)
 * @param {string[]} names
 * @returns {{ type: 'film'|'series'|'collection', title: string, season: number|null, year: string, idx: number[] }[]}
 */
export function groupNames(folder, names) {
  const f = parseName(folder); const all = names.map((_, i) => i);
  if (COLLECTION_RE.test(folder)) return [{ type: 'collection', title: f.title, season: null, year: f.year, idx: all }];
  if (f.season !== null) return [{ type: 'series', title: f.title, season: f.season, year: f.year, idx: all }];
  const ps = names.map(parseName); const out = new Map();
  const put = (type, title, season, year, i) => {
    const k = `${type}|${sameKey(title)}|${type === 'film' ? year : season}`;
    if (!out.has(k)) out.set(k, { type, title, season, year, idx: [] });
    out.get(k).idx.push(i);
  };
  const rest = [];
  ps.forEach((p, i) => { if (p.ep !== null) put('series', p.title || f.title, p.season, p.year, i); else rest.push(i); });
  const n = rest.length;
  const tagged = rest.filter((i) => ps[i].year || ps[i].release).length;
  const nums = new Set(rest.map((i) => ps[i].title.match(/(?:^|\D)(\d{1,3})(?!\d)/)?.[1]).filter(Boolean));
  if (n >= 3 && tagged < n / 2 && nums.size >= n * 0.8) out.set('seq', { type: 'series', title: f.title, season: null, year: '', idx: rest }); // 01, 02, 03…
  else if (n > 6 && tagged < n / 2) out.set('mix', { type: 'collection', title: f.title, season: null, year: '', idx: rest }); // muitos vídeos sem ar de filmes
  else for (const i of rest) put('film', ps[i].title.replace(/ ?\b(cd|dis[ck]o?|dvd) ?\d$/i, '') || f.title, null, ps[i].year, i);
  return [...out.values()];
}
