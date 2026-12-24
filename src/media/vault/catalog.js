// VaultCine — transforma a lista de vídeos do PC num catálogo: tipo, título, sinopse, metadados e marcadores.
import { groupNames, parseName, sameKey } from '../titles';
import { t } from '@/i18n';

/**
 * @typedef {{ id: string, name: string, folder: string, size: number, subs: string[], cover?: string, own?: boolean }} PcVideo
 * @typedef {'film'|'series'|'collection'} VaultType
 * @typedef {{ id: string, type: VaultType, title: string, over: string, synopsis: string, under: string, cover: string, videos: PcVideo[], text: string }} VaultItem
 */

/** @type {{ id: 'all'|VaultType, label: string }[]} */
export const FILTERS = [{ id: 'all', label: 'Todos' }, { id: 'film', label: 'Filmes' }, { id: 'series', label: 'Séries' }, { id: 'collection', label: 'Coleções' }];

// Títulos com ficha escrita à mão; os outros usam só o que o nome dos ficheiros diz.
// key = título sem espaços nem acentos + número da temporada
const KNOWN = {
  disneycollection19372008: { title: 'Disney Classic Collection (1937–2008)', over: ['Disney', 'Coleção'], synopsis: 'A coleção definitiva de clássicos de animação da Disney, da Branca de Neve ao século XXI.' },
  fivenightsatfreddys: { over: ['Terror', 'Cinema', '1h 49m'], year: '2023', age: '14+', synopsis: 'Um guarda-noturno começa a trabalhar na pizzaria Freddy Fazbear’s e descobre segredos terríveis.' },
  fivenightsatfreddys2: { over: ['Terror', 'Cinema', 'Sequência'], year: '2025', synopsis: 'O pesadelo continua com novos animatrónicos e mistérios na pizzaria.' },
  fallout1: { over: ['Amazon', 'Série'], year: '2024', age: '18+', synopsis: 'Lucy deixa a segurança do Refúgio 33 para explorar o perigoso deserto pós-apocalíptico.' },
  fallout2: { over: ['Amazon', 'Série'], year: '2025', age: '18+', synopsis: 'A viagem continua no deserto pós-nuclear, com novas ameaças e descobertas.' },
  thelastofus1: { over: ['HBO', 'Série'], year: '2023', age: '16+', synopsis: 'Joel e Ellie atravessam os EUA devastados por uma infeção fúngica mortal.' },
  thelastofus2: { over: ['HBO', 'Série'], year: '2025', age: '16+', synopsis: 'Anos depois, Ellie e Joel enfrentam as consequências brutais do seu passado.' },
  harrypotterallmoviescollection20012011: { title: 'Harry Potter All Movies Collection (2001–2011)', over: ['Warner Bros', 'Coleção completa'], synopsis: 'A saga completa dos 8 filmes do jovem feiticeiro em Hogwarts.' },
};
const TYPE_LABEL = { film: 'Cinema', series: 'Série', collection: 'Coleção' };
const PART_RE = /^(extras?|b[oó]nus|featurettes?|trailers?|samples?|(cd|dis[ck]o?|dvd)[ ._-]*\d+)$/i;
const collator = new Intl.Collator('pt', { numeric: true, sensitivity: 'base' });
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const count = (type, n) => (type === 'series' ? (n === 1 ? t('1 Episódio') : t('{n} Episódios', { n })) : n === 1 ? t('1 Filme') : t('{n} Filmes', { n }));

// "Naruto / Temporada 1" -> "Naruto Temporada 1"; "Filme / Extras" -> "Filme"
function folderName(path) {
  const p = path.split(' / '); while (p.length > 1 && PART_RE.test(p.at(-1))) p.pop();
  const last = p.at(-1);
  return p.length > 1 && !parseName(last).title ? `${p.at(-2)} ${last}` : last;
}

/** @param {PcVideo[]} videos @returns {VaultItem[]} por ordem alfabética */
export function buildCatalog(videos) {
  const folders = new Map();
  for (const v of videos) { const k = folderName(v.folder); if (!folders.has(k)) folders.set(k, []); folders.get(k).push(v); }
  const items = new Map();
  for (const [folder, list] of folders) {
    list.sort((a, b) => collator.compare(a.name, b.name));
    const groups = groupNames(folder, list.map((v) => v.name));
    for (const g of groups) {
      const vs = g.idx.map((i) => list[i]);
      const known = sameKey(g.title) + (g.season ?? '');
      const key = `${g.type}|${known}`;
      // capa da pasta: só se a pasta for deste título (dois filmes na mesma pasta não partilham o cartaz)
      const mine = vs.find((v) => v.own)?.cover || (groups.length === 1 || sameKey(parseName(folder).title) === sameKey(g.title) ? vs.find((v) => v.cover)?.cover : '') || '';
      const old = items.get(key);
      if (!old) { items.set(key, { ...g, key, known, vs, cover: mine }); continue; }
      const have = new Set(old.vs.map((v) => `${v.name}|${v.size}`)); // a mesma série em duas pastas do PC
      old.vs.push(...vs.filter((v) => !have.has(`${v.name}|${v.size}`))); old.cover ||= mine;
    }
  }
  return [...items.values()].map((g) => {
    const k = KNOWN[g.known] || {}; const n = g.vs.length;
    const base = k.title || g.title || t('Sem título');
    const title = g.type === 'series' && g.season !== null ? `${base} - ${t('Temporada {n}', { n: g.season })}` : base;
    const over = (k.over || [TYPE_LABEL[g.type]]).map((x) => t(x));
    if (g.type === 'series' && g.season !== null) over.push(t('Temporada {n}', { n: g.season }));
    const synopsis = k.synopsis ? t(k.synopsis) : '';
    const under = [k.year || g.year, k.age, g.type !== 'film' || n > 1 ? count(g.type, n) : ''].filter(Boolean).join(' | ');
    return { id: hash(g.key), type: g.type, title, over: over.join(' · '), synopsis, under, cover: g.cover, videos: g.vs,
      text: norm([title, over.join(' '), synopsis].join(' ')) };
  }).sort((a, b) => collator.compare(a.title, b.title));
}
export const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ---------- marcadores (só no aparelho; guardam um número, não o nome do filme) ----------
const FAV_KEY = 'vc_fav';
export const readFavs = () => { try { return new Set(JSON.parse(localStorage.getItem(FAV_KEY)) || []); } catch { return new Set(); } };
export function toggleFav(favs, id) {
  const next = new Set(favs); if (!next.delete(id)) next.add(id);
  try { localStorage.setItem(FAV_KEY, JSON.stringify([...next])); } catch { /* cheio */ }
  return next;
}
