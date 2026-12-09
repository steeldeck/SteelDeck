// Ferramentas rápidas da aba NOTÍCIAS (menu ≡): estado partilhado entre o menu (HotBar, config/tabs/noticias.config.js)
// e a página (src/tabs/NoticiasTab.jsx). Mesmo padrão das outras abas (economyTools, strikesTools): um store externo
// lido com useSyncExternalStore, ações puras exportadas e eventos de janela para pedir trabalho à página.
//
// Aqui vivem também as funções puras que a página usa: limpeza de texto (HTML cru dos RSS), categoria, "última hora",
// a filtragem combinada (filterNews) e os "Guardados" persistidos em localStorage (steeldeck_saved_news).
import { useSyncExternalStore } from 'react';

/** @typedef {import('@/api/noticias').NewsItem} NewsItem */

/**
 * Categorias da aba. `null` no filtro = TODAS.
 * @typedef {'portugal'|'mundo'|'tecnologia'|'economia'|'sociedade'|'desporto'} NewsCategoryId
 */

/**
 * Notícia já limpa e classificada, pronta para a página.
 * @typedef {NewsItem & { id: string, category: NewsCategoryId, breaking: boolean }} NewsArticle
 */

/**
 * Filtros combináveis aplicados por filterNews (todos em simultâneo, E lógico).
 * @typedef {Object} NewsFilters
 * @property {boolean} onlyBreakingNews        só "última hora / urgentes"
 * @property {NewsCategoryId|null} selectedCategory
 * @property {string|null} selectedSource      nome da fonte tal como aparece no cartão
 * @property {string} searchQuery              termo (título, resumo, fonte), sem distinguir acentos/maiúsculas
 * @property {boolean} showSavedOnly           mostrar a lista de guardados em vez do feed
 */

/**
 * Estado do store (lido pelo menu ≡ e pela página).
 * @typedef {NewsFilters & {
 *   searchOpen: boolean,
 *   sub: null|'category'|'source',
 *   savedNewsIds: string[],
 *   savedItems: NewsArticle[],
 *   sources: Array<[string, number]>,
 *   categories: Array<[NewsCategoryId, number]>,
 *   breakingCount: number,
 *   loading: boolean,
 *   lastSync: number|null,
 *   justSynced: boolean,
 * }} NewsToolsState
 */

// ───────────────────────────── texto: limpeza de HTML cru ─────────────────────────────
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', laquo: '«', raquo: '»',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', euro: '€', ordm: 'º', ordf: 'ª', deg: '°', middot: '·', bull: '•', copy: '©', reg: '®' };
// acentos do português (sensível a maiúsculas: &Aacute; ≠ &aacute;)
const PT_ENT = Object.fromEntries([['a', 'á', 'acute'], ['e', 'é', 'acute'], ['i', 'í', 'acute'], ['o', 'ó', 'acute'], ['u', 'ú', 'acute'], ['a', 'à', 'grave'],
  ['a', 'â', 'circ'], ['e', 'ê', 'circ'], ['o', 'ô', 'circ'], ['a', 'ã', 'tilde'], ['o', 'õ', 'tilde'], ['c', 'ç', 'cedil']]
  .flatMap(([l, ch, kind]) => [[`${l}${kind}`, ch], [`${l.toUpperCase()}${kind}`, ch.toUpperCase()]]));
const decodeEntities = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (m, e) => {
  if (e[0] === '#') {
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
  }
  if (e in PT_ENT) return PT_ENT[e];
  const k = e.toLowerCase();
  if (k in NAMED) return NAMED[k];
  // entidade desconhecida: o browser sabe decodificar (ex.: &atilde; &ccedil;) sem executar nada
  if (typeof document !== 'undefined') { const ta = document.createElement('textarea'); ta.innerHTML = m; return ta.value; }
  return m;
});

/**
 * Converte HTML/entidades vindos dos RSS em texto simples: tira tags (<p>, <br>, <a …>), decodifica entidades
 * (incluindo duplamente codificadas, ex.: &amp;quot;) e normaliza espaços. Nunca devolve HTML.
 * @param {unknown} raw
 * @returns {string}
 */
export function sanitizeNewsText(raw) {
  let s = String(raw ?? '');
  for (let i = 0; i < 2 && /&(#x?[0-9a-f]+|[a-z]+);/i.test(s); i++) s = decodeEntities(s); // &amp;lt;p&amp;gt; -> <p>
  return s
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
    .replace(/<\s*br\s*\/?>|<\/\s*(p|div|li)\s*>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ───────────────────────────── classificação ─────────────────────────────
export const normTxt = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** @type {Array<{ id: NewsCategoryId, label: string }>} ordem dos chips */
export const NEWS_CATEGORIES = [
  { id: 'portugal', label: 'Portugal' },
  { id: 'mundo', label: 'Mundo' },
  { id: 'tecnologia', label: 'Tecnologia' },
  { id: 'economia', label: 'Economia' },
  { id: 'sociedade', label: 'Sociedade' },
  { id: 'desporto', label: 'Desporto' },
];
export const categoryLabel = (id) => NEWS_CATEGORIES.find((c) => c.id === id)?.label || 'Todas';

// palavras (sem acentos) por categoria temática; a primeira que bater ganha (ordem = prioridade)
const THEMATIC = [
  ['desporto', /\b(futebol|benfica|sporting|fc porto|porto fc|sc braga|vitoria sc|liga (portugal|dos campeoes|europa)|champions|mundial de futebol|euro 20\d\d|selecao|treinador|golos?|jogadores?|taca|campeonato|atletismo|ciclismo|volta a|tenis|formula 1|f1|motogp|basquetebol|andebol|futsal|surf|olimpic\w*|ronaldo|mourinho)\b/],
  ['tecnologia', /\b(tecnologia|tecnologic\w+|inteligencia artificial|ia generativa|chatgpt|openai|google|apple|iphone|android|microsoft|samsung|software|app|aplicac\w+|internet|ciberseguranca|ciberataque|hackers?|dados pessoais|startups?|robots?|smartphones?|5g|chip|semicondutor\w*|espacial|nasa|satelites?|tesla)\b/],
  ['economia', /\b(economia|economic\w+|inflacao|bce|juros|euribor|bolsas?|psi|mercados?|orcamento|impostos?|irs|iva|salarios?|salario minimo|desemprego|empresas?|lucros?|banco de portugal|pib|exportac\w+|investimento|precos?|combustive\w+)\b/],
  ['sociedade', /\b(saude|sns|hospita\w+|medicos?|enfermeiros?|escolas?|professores?|alunos?|ensino|universidade|habitacao|rendas?|policia|psp|gnr|tribunal|crime|detido|acidente|incendio|bombeiros|greve|imigra\w+|pensoes|pensionistas|justica|violencia|transportes|comboios?|metro|carris|ambiente|clima|seca|chuva|tempestade|ipma|protecao civil)\b/],
];
const PT_MARK = /\b(portugal|portugues\w*|lisboa|porto|braga|coimbra|faro|aveiro|setubal|leiria|viseu|evora|madeira|acores|algarve|minho|alentejo|governo|parlamento|assembleia da republica|marcelo|montenegro|presidente da republica|autarqu\w+|camara municipal|municipio)\b/;

/**
 * Categoria de uma notícia: temática por palavras-chave; senão PORTUGAL/MUNDO conforme o texto e o nível do feed.
 * @param {Pick<NewsItem,'title'|'summary'>} a
 * @param {NewsCategoryId} fallback  'portugal' nos feeds nacional/regional de PT, 'mundo' nos restantes
 * @returns {NewsCategoryId}
 */
export function categoryOf(a, fallback = 'mundo') {
  const x = normTxt(`${a.title} ${a.summary || ''}`);
  for (const [id, re] of THEMATIC) if (re.test(x)) return /** @type {NewsCategoryId} */ (id);
  return PT_MARK.test(x) ? 'portugal' : fallback;
}

const BREAKING_RE = /\b(ultima hora|urgente|breaking|alerta|em direto|ao minuto|agora mesmo|de emergencia)\b/;
const BREAKING_WINDOW = 60 * 60000; // "última hora" = publicada na última hora
/**
 * Última hora / urgente: palavra de alerta no título/resumo, ou publicada há menos de uma hora.
 * @param {Pick<NewsItem,'title'|'summary'|'date'>} a
 * @param {number} [now]
 */
export const isBreakingNews = (a, now = Date.now()) => BREAKING_RE.test(normTxt(`${a.title} ${a.summary || ''}`)) || (a.date > 0 && now - a.date >= -5 * 60000 && now - a.date < BREAKING_WINDOW);

/** Identificador estável de uma notícia (URL; sem URL, fonte + título). */
export const newsId = (a) => (a.url ? a.url : `${normTxt(a.source)}|${normTxt(a.title)}`);

/**
 * Limpa e classifica as notícias recebidas. Devolve um array NOVO (não muta o original).
 * @param {NewsItem[]} items
 * @param {NewsCategoryId} fallbackCategory
 * @returns {NewsArticle[]}
 */
export function prepareNews(items, fallbackCategory) {
  const now = Date.now();
  return (items || []).map((it) => {
    const clean = { ...it, title: sanitizeNewsText(it.title), summary: sanitizeNewsText(it.summary), source: sanitizeNewsText(it.source) || '—' };
    return { ...clean, id: newsId(clean), category: categoryOf(clean, fallbackCategory), breaking: isBreakingNews(clean, now) };
  }).filter((a) => a.title);
}

/**
 * Aplica todos os filtros ativos (combináveis) sem mutar `base`.
 * @param {NewsArticle[]} base   feed atual ou guardados (conforme showSavedOnly)
 * @param {NewsFilters} f
 * @returns {NewsArticle[]}
 */
export function filterNews(base, f) {
  const q = normTxt(f.searchQuery.trim());
  return base.filter((a) => (!f.onlyBreakingNews || a.breaking)
    && (!f.selectedCategory || a.category === f.selectedCategory)
    && (!f.selectedSource || a.source === f.selectedSource)
    && (!q || normTxt(`${a.title} ${a.summary} ${a.source}`).includes(q)));
}

/**
 * Contagens por fonte e por categoria (para os submenus), mais as de última hora.
 * @param {NewsArticle[]} base
 */
export function newsFacets(base) {
  const src = new Map(); const cat = new Map(); let breaking = 0;
  for (const a of base) { src.set(a.source, (src.get(a.source) || 0) + 1); cat.set(a.category, (cat.get(a.category) || 0) + 1); if (a.breaking) breaking++; }
  return {
    sources: /** @type {Array<[string, number]>} */ ([...src].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))),
    categories: /** @type {Array<[NewsCategoryId, number]>} */ (NEWS_CATEGORIES.filter((c) => cat.has(c.id)).map((c) => [c.id, cat.get(c.id)])),
    breakingCount: breaking,
  };
}

// ───────────────────────────── guardados (localStorage) ─────────────────────────────
export const SAVED_KEY = 'steeldeck_saved_news';
const SAVED_MAX = 200;
/** @returns {NewsArticle[]} */
function readSaved() {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
    return Array.isArray(v) ? v.filter((a) => a && typeof a.id === 'string' && typeof a.title === 'string') : [];
  } catch { return []; }
}
function writeSaved(items) { try { localStorage.setItem(SAVED_KEY, JSON.stringify(items)); } catch { /* armazenamento cheio: fica só em memória */ } }

// ───────────────────────────── store ─────────────────────────────
const initialSaved = typeof localStorage !== 'undefined' ? readSaved() : [];
/** @type {NewsToolsState} */
let state = {
  onlyBreakingNews: false,
  selectedCategory: null,
  selectedSource: null,
  searchQuery: '',
  showSavedOnly: false,
  searchOpen: false,
  sub: null,
  savedItems: initialSaved,
  savedNewsIds: initialSaved.map((a) => a.id),
  sources: [],
  categories: [],
  breakingCount: 0,
  loading: false,
  lastSync: null,
  justSynced: false,
};
const listeners = new Set();
/** @param {Partial<NewsToolsState>} patch */
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
/** @returns {NewsToolsState} */
export const getNewsTools = () => state;
/** Hook do store (menu ≡ e página). @returns {NewsToolsState} */
export const useNewsTools = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getNewsTools);

/** A página informa o menu (fontes, categorias, contagens, estado de carregamento). Só notifica se algo mudar. */
export const reportNews = (/** @type {Partial<NewsToolsState>} */ patch) => {
  if (!Object.keys(patch).some((k) => !sameValue(state[k], patch[k]))) return;
  set(patch);
};
const sameValue = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && JSON.stringify(a) === JSON.stringify(b));

// "Atualizado" fica ~2,5 s no badge depois de cada sincronização
let syncTimer = 0;
/**
 * Chamado pela página no início/fim de cada carregamento.
 * @param {boolean} loading
 * @param {boolean} [ok]  false = terminou com erro (sem "atualizado" nem nova hora de sincronização)
 */
export function reportNewsLoading(loading, ok = true) {
  if (loading) { set({ loading: true, justSynced: false }); return; }
  if (!ok) { set({ loading: false }); return; }
  clearTimeout(syncTimer);
  set({ loading: false, lastSync: Date.now(), justSynced: true });
  syncTimer = setTimeout(() => set({ justSynced: false }), 2500);
}

// ── handlers do menu ≡ (nomes do contrato da aba) ──
/** 🚨 Alterna "só última hora / urgentes". */
export const onToggleBreakingNews = () => set({ onlyBreakingNews: !state.onlyBreakingNews });
/** 🏷️ Escolhe a categoria (null = TODAS). @param {NewsCategoryId|null} selectedCategory */
export const onSelectCategory = (selectedCategory) => set({ selectedCategory });
/** 📰 Escolhe a fonte (null = TODAS). @param {string|null} selectedSource */
export const onSelectSource = (selectedSource) => set({ selectedSource });
/** Texto da pesquisa (campo no topo da aba). @param {string} searchQuery */
export const setNewsSearchQuery = (searchQuery) => set({ searchQuery });
/** 🔍 Abre a barra de pesquisa no topo da aba e pede foco (a página foca o campo quando searchOpen passa a true). */
export const onFocusNewsSearch = () => { set({ searchOpen: true }); window.dispatchEvent(new Event(FOCUS_EVT)); };
/** Fecha a barra de pesquisa e limpa o termo (botão ✕). */
export const closeNewsSearch = () => set({ searchOpen: false, searchQuery: '' });
/** 🔖 Alterna entre o feed e os guardados. */
export const onToggleSavedNews = () => set({ showSavedOnly: !state.showSavedOnly });
/** Abre/fecha um submenu do ≡ (só um de cada vez). @param {'category'|'source'} sub */
export const toggleNewsSub = (sub) => set({ sub: state.sub === sub ? null : sub });
/** Há algum filtro a reduzir a lista? */
export const newsFiltered = (s = state) => s.onlyBreakingNews || !!s.selectedCategory || !!s.selectedSource || !!s.searchQuery.trim();
/** Repõe todos os filtros (mantém o modo guardados/feed). */
export const resetNewsFilters = () => set({ onlyBreakingNews: false, selectedCategory: null, selectedSource: null, searchQuery: '', sub: null });

/** Guarda/remove uma notícia dos "Ler depois" (persistido em localStorage). @param {NewsArticle} article */
export function toggleSavedArticle(article) {
  const has = state.savedNewsIds.includes(article.id);
  const savedItems = has ? state.savedItems.filter((a) => a.id !== article.id) : [{ ...article, savedAt: Date.now() }, ...state.savedItems].slice(0, SAVED_MAX);
  writeSaved(savedItems);
  set({ savedItems, savedNewsIds: savedItems.map((a) => a.id) });
}
// outro separador do browser alterou os guardados
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === SAVED_KEY) { const savedItems = readSaved(); set({ savedItems, savedNewsIds: savedItems.map((a) => a.id) }); } });
}

// ── eventos para a página ──
const REFRESH_EVT = 'steeldeck:news-refresh';
const FOCUS_EVT = 'steeldeck:news-focus-search';
/** ↻ Pede à página um novo carregamento de todas as fontes, sem cache. */
export const onRefreshNewsFeed = () => window.dispatchEvent(new Event(REFRESH_EVT));
/** @param {() => void} fn @returns {() => void} */
export const onNewsRefreshRequest = (fn) => { window.addEventListener(REFRESH_EVT, fn); return () => window.removeEventListener(REFRESH_EVT, fn); };
/** @param {() => void} fn @returns {() => void} */
export const onNewsSearchFocusRequest = (fn) => { window.addEventListener(FOCUS_EVT, fn); return () => window.removeEventListener(FOCUS_EVT, fn); };

export const NEWS_TOP_ID = 'noticias-topo';
/** ↑ Desliza suavemente até ao topo absoluto da aba (a página faz scroll na janela). */
export function onScrollNewsToTop() {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
}
