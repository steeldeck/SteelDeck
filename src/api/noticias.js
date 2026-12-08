// NOTÍCIAS — dados da aba (src/tabs/NoticiasTab.jsx)
// - Global, Portugal (nacional e distritos), Reino Unido e EUA: data/noticias.json, recolhido de hora a hora
//   pelo GitHub Actions (scripts/fetch-noticias.mjs) a partir de RSS dos jornais e do Google News.
// - Outros países e cidades: GDELT em direto (o único agregador que o browser pode ler). Uma pesquisa de cada vez
//   (o GDELT só aceita 1 pedido a cada 5 s) e guardada 15 min no aparelho.
import { getSettings, setSettings, useSettings } from '@/theme';

/** @typedef {{ source: string, title: string, summary: string, url: string, date: number, image: string }} NewsItem */
export const DISTRICTS = { AVR: 'Aveiro', BJA: 'Beja', BRG: 'Braga', BGC: 'Bragança', CBO: 'Castelo Branco', CBR: 'Coimbra', EVR: 'Évora', FAR: 'Faro',
  GDA: 'Guarda', LRA: 'Leiria', LSB: 'Lisboa', PTG: 'Portalegre', PTO: 'Porto', STM: 'Santarém', STB: 'Setúbal', VCT: 'Viana do Castelo',
  VRL: 'Vila Real', VIS: 'Viseu', ACORES: 'Açores', MADEIRA: 'Madeira' };
// área IPMA (src/location.js) -> distrito/região
export const areaToDistrict = (a) => (!a ? null : /^A[OC]/.test(a) ? 'ACORES' : /^M[CP]/.test(a) ? 'MADEIRA' : DISTRICTS[a] ? a : null);

let file = null;
export async function fetchNoticiasFile(fresh = false) {
  if (!fresh && file && Date.now() - file.at < 5 * 60000) return file.data;
  const r = await fetch(`./data/noticias.json?t=${fresh ? Date.now() : Math.floor(Date.now() / 300000)}`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  file = { at: Date.now(), data: await r.json() };
  return file.data;
}

// ---------- GDELT (direto) ----------
const GKEY = 'noticias_gdelt_v1';
const readCache = () => { try { return JSON.parse(localStorage.getItem(GKEY) || '{}'); } catch { return {}; } };
let queue = Promise.resolve(); let lastAt = 0;
const parseG = (s) => { const m = String(s || '').match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : Date.now(); };
const hostName = (d) => String(d || '').replace(/^www\./, '').split('.')[0];
export function gdelt(query, fresh = false) {
  const c = readCache(); const hit = c[query];
  if (!fresh && hit && Date.now() - hit.at < 15 * 60000) return Promise.resolve(hit.items);
  const run = async () => {
    const wait = 5200 - (Date.now() - lastAt); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastAt = Date.now();
    const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query)}&mode=artlist&format=json&sort=datedesc&maxrecords=40&timespan=3d`;
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    const txt = await r.text();
    let j; try { j = JSON.parse(txt); } catch { throw new Error(txt.slice(0, 120) || `HTTP ${r.status}`); }
    const seen = new Set();
    const items = (j.articles || []).map((a) => ({ source: hostName(a.domain), title: a.title, summary: '', url: a.url, date: parseG(a.seendate), image: /^https:/.test(a.socialimage) ? a.socialimage : '' }))
      .filter((a) => a.title && !seen.has(a.title) && seen.add(a.title));
    const all = readCache(); all[query] = { at: Date.now(), items };
    for (const k of Object.keys(all)) if (Date.now() - all[k].at > 6 * 3600000) delete all[k];
    try { localStorage.setItem(GKEY, JSON.stringify(all)); } catch { /* cheio */ }
    return items;
  };
  const p = queue.then(run, run); queue = p.catch(() => {}); return p.catch((e) => { if (hit) return hit.items; throw e; });
}
// nome do país em inglês para o operador sourcecountry do GDELT
const enName = (cc) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc).replace(/[^A-Za-z]/g, '').toLowerCase(); } catch { return cc; } };

/**
 * Notícias de um nível.
 * @param {'global'|'country'|'region'} level
 * @param {{ country: string|null, district: string|null, city: string }} place
 * @returns {Promise<NewsItem[]>}
 */
export async function noticiasFor(level, place, fresh = false) {
  const data = await fetchNoticiasFile(fresh).catch(() => null);
  const cc = place.country;
  if (level === 'global') { if (data?.global?.length) return data.global; return gdelt('sourcelang:portuguese (world OR mundo)', fresh); }
  if (level === 'country') {
    const nat = data?.countries?.[cc]?.national;
    if (nat?.length) return nat;
    return gdelt(`sourcecountry:${enName(cc)}`, fresh);
  }
  if (cc === 'PT' && place.district && data?.countries?.PT?.regions?.[place.district]?.length) {
    const reg = data.countries.PT.regions[place.district];
    return reg;
  }
  if (!place.city) return [];
  return gdelt(`"${place.city}"${cc ? ` sourcecountry:${enName(cc)}` : ''}`, fresh);
}

// ---------- escolha do local (GPS ou manual) e do nível ----------
// settings.noticias = { mode: 'auto'|'manual', country, city, district, level }
const DEF = { mode: 'auto', level: 'region' };
export const getNoticiasPrefs = () => getSettings().noticias || DEF;
export function setNoticiasPrefs(p) { setSettings({ noticias: { ...getNoticiasPrefs(), ...p } }); }
export const useNoticiasPrefs = () => useSettings().noticias || DEF;

/** Local escolhido: GPS/automático (src/location.js) ou manual. */
export function resolvePlace(prefs, loc) {
  if (prefs.mode === 'manual' && prefs.country) return { country: prefs.country, district: prefs.country === 'PT' ? prefs.district || null : null, city: prefs.city || '' };
  return { country: loc?.country || null, district: loc?.country === 'PT' ? areaToDistrict(loc.area) : null, city: loc?.name || '' };
}
// para o resumo diário: notícias do nível mais local que há no ficheiro (sem pedidos ao GDELT)
export async function summaryNoticias(loc) {
  const d = await fetchNoticiasFile().catch(() => null); if (!d) return [];
  const p = resolvePlace(getNoticiasPrefs(), loc);
  return (p.country === 'PT' && p.district && d.countries?.PT?.regions?.[p.district]) || d.countries?.[p.country]?.national || d.global || [];
}
