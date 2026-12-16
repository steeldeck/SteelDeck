// NOTÍCIAS — feed por nível (GLOBAL > PAÍS > REGIÃO), local do GPS ou escolhido à mão, cartas no estilo da biblioteca.
// Dados: src/api/noticias.js · Filtros e guardados (partilhados com o menu ≡): src/news/newsTools.js
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Newspaper, MapPin, RefreshCw, Loader2, Crosshair, X, Search, Bookmark, BookmarkCheck } from 'lucide-react';
import { useLoc, detectLocation } from '@/location';
import { countryName } from '@/geo/country';
import { noticiasFor, resolvePlace, useNoticiasPrefs, setNoticiasPrefs, DISTRICTS } from '@/api/noticias';
import { t, locale } from '@/i18n';
import {
  useNewsTools, reportNews, reportNewsLoading, prepareNews, filterNews, newsFacets, newsFiltered, resetNewsFilters,
  setNewsSearchQuery, closeNewsSearch, toggleSavedArticle, onToggleSavedNews, onNewsRefreshRequest, onNewsSearchFocusRequest, onScrollNewsToTop,
  categoryLabel, NEWS_TOP_ID,
} from '@/news/newsTools';

/** @typedef {import('@/news/newsTools').NewsArticle} NewsArticle */
const RED = '#ef4444';

const COUNTRIES = ['PT', 'ES', 'FR', 'DE', 'IT', 'GB', 'IE', 'NL', 'BE', 'LU', 'CH', 'AT', 'PL', 'CZ', 'SE', 'NO', 'DK', 'FI', 'GR', 'RO', 'HU', 'UA',
  'RU', 'TR', 'US', 'CA', 'MX', 'BR', 'AR', 'CL', 'CO', 'PE', 'VE', 'AO', 'MZ', 'CV', 'GW', 'ST', 'TL', 'MO', 'ZA', 'MA', 'EG', 'NG', 'IL', 'SA', 'AE',
  'IN', 'CN', 'JP', 'KR', 'AU', 'NZ'];
// sugestões de regiões (o campo aceita qualquer região ou cidade)
const REGION_HINTS = {
  BR: ['Acre', 'Alagoas', 'Amapá', 'Amazonas', 'Bahia', 'Ceará', 'Distrito Federal', 'Espírito Santo', 'Goiás', 'Maranhão', 'Mato Grosso', 'Mato Grosso do Sul',
    'Minas Gerais', 'Pará', 'Paraíba', 'Paraná', 'Pernambuco', 'Piauí', 'Rio de Janeiro', 'Rio Grande do Norte', 'Rio Grande do Sul', 'Rondônia', 'Roraima',
    'Santa Catarina', 'São Paulo', 'Sergipe', 'Tocantins'],
  ES: ['Andalucía', 'Aragón', 'Asturias', 'Baleares', 'Canarias', 'Cantabria', 'Castilla-La Mancha', 'Castilla y León', 'Cataluña', 'Extremadura', 'Galicia',
    'La Rioja', 'Madrid', 'Murcia', 'Navarra', 'País Vasco', 'Valencia', 'Ceuta', 'Melilla'],
  AO: ['Luanda', 'Benguela', 'Huambo', 'Huíla', 'Cabinda', 'Malanje', 'Namibe', 'Uíge', 'Zaire', 'Bié', 'Moxico', 'Cunene', 'Cuando Cubango', 'Lunda Norte', 'Lunda Sul', 'Bengo', 'Cuanza Norte', 'Cuanza Sul'],
  MZ: ['Maputo', 'Gaza', 'Inhambane', 'Sofala', 'Manica', 'Tete', 'Zambézia', 'Nampula', 'Cabo Delgado', 'Niassa'],
};
const box = { background: 'linear-gradient(180deg, rgb(var(--cd) / 0.55), rgb(var(--cb) / 0.85))', border: '1px solid rgb(var(--c) / 0.3)', boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.4)' };
const clamp = (n) => ({ display: '-webkit-box', WebkitLineClamp: n, WebkitBoxOrient: 'vertical', overflow: 'hidden' });

function Thumb({ item }) {
  const [bad, setBad] = useState(false);
  return (
    <div className="shrink-0 rounded-sm overflow-hidden relative" style={{ width: 84, height: 96, border: '1px solid rgb(var(--c) / 0.35)', boxShadow: '0 4px 12px rgb(0 0 0 / 0.5)' }}>
      {item.image && !bad ? <img src={item.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className="w-full h-full" style={{ objectFit: 'cover' }} /> : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-1.5 text-center" style={{ background: 'linear-gradient(160deg, rgb(var(--c) / 0.28), rgb(var(--cd)) 70%)' }}>
          <Newspaper size={22} style={{ color: 'rgb(var(--c))' }} />
          <span className="text-[8px] leading-tight font-bold uppercase" style={{ color: 'rgb(var(--c) / 0.9)', overflowWrap: 'anywhere' }}>{item.source.slice(0, 24)}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Cartão de uma notícia (texto já limpo por prepareNews: nunca há HTML cru) com marcador "ler depois".
 * @param {{ item: NewsArticle, saved: boolean }} props
 */
function Card({ item, saved }) {
  const when = new Date(item.date).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return (
    <li className="flex gap-3 p-2.5 rounded-md rd-card" style={box}>
      <Thumb item={item} />
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] uppercase tracking-wider truncate flex-1" style={{ color: 'rgb(var(--c) / 0.75)' }}>{item.source} · {t(categoryLabel(item.category))}</span>
          <button type="button" onClick={() => toggleSavedArticle(item)} aria-pressed={saved} aria-label={saved ? t('Remover dos guardados') : t('Guardar para ler depois')}
            title={saved ? t('Remover dos guardados') : t('Guardar para ler depois')} className="shrink-0 p-0.5 -m-0.5 rounded-sm" style={{ color: saved ? 'rgb(var(--c))' : 'rgb(var(--c) / 0.45)', filter: saved ? 'drop-shadow(0 0 4px rgb(var(--c) / 0.7))' : undefined }}>
            {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
          </button>
        </div>
        <span className="ttl text-sm font-bold leading-snug" style={{ color: 'rgb(var(--c))', ...clamp(2) }}>{item.title}</span>
        {item.summary && <span className="text-[11px] mt-1 leading-snug" style={{ color: 'rgb(var(--c) / 0.75)', ...clamp(3) }}>{item.summary}</span>}
        <div className="mt-auto pt-2 flex items-end justify-between gap-2 text-[10px]">
          <span style={{ color: 'rgb(var(--c) / 0.55)' }}>{when}</span>
          {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer" className="underline shrink-0" style={{ color: 'rgb(var(--c))' }}>{t('Ler notícia ↗')}</a>}
        </div>
      </div>
    </li>
  );
}

// junta várias listas de notícias (distritos/países): sem repetidas, das mais recentes para as mais antigas
async function mergeNews(jobs) {
  const res = await Promise.allSettled(jobs);
  const seen = new Set(); const out = [];
  for (const r of res) if (r.status === 'fulfilled') for (const it of r.value || []) { const k = it.url || it.title; if (k && !seen.has(k)) { seen.add(k); out.push(it); } }
  if (!out.length && res.length && res.every((r) => r.status === 'rejected')) throw res[0].reason;
  const ts = (it) => { const v = new Date(it.date).getTime(); return Number.isFinite(v) ? v : 0; };
  return out.sort((a, b) => ts(b) - ts(a));
}
// região/cidade de outro país (pesquisa no GDELT, com capa); se falhar ou vier vazia, ficam as notícias nacionais desse país
const regionOr = (c, city, fresh) => noticiasFor('region', { country: c, district: null, city }, fresh).catch(() => [])
  .then((l) => (l.length ? l : noticiasFor('country', { country: c, district: null, city: '' }, fresh)));
// nível + distritos de Portugal + outros países (nacionais de cada um; no nível Região, a região/cidade escolhida desse país)
function noticiasMulti(level, place, districts, extras, fresh, cities = {}) {
  const main = level === 'region' && districts
    ? districts.map((d) => noticiasFor('region', { ...place, district: d, city: DISTRICTS[d] }, fresh))
    : [noticiasFor(level, place, fresh)];
  return mergeNews([...main, ...extras.map((c) => (level === 'region' && cities[c] ? regionOr(c, cities[c], fresh) : noticiasFor('country', { country: c, district: null, city: '' }, fresh))
    .then((l) => (l || []).map((it) => ({ ...it, foreign: true }))))]);
}

function Picker({ prefs, place, onClose }) {
  const [cc, setCc] = useState(place.country || 'PT');
  // vários distritos de uma vez (sugestão de utilizador): chips que se ligam/desligam, pelo menos um
  const [sel, setSel] = useState(() => (prefs.mode === 'manual' && prefs.districts?.length ? prefs.districts : [place.district || 'BRG']));
  const toggle = (k) => setSel((v) => (v.includes(k) ? (v.length > 1 ? v.filter((x) => x !== k) : v) : [...v, k]));
  const [city, setCity] = useState(prefs.mode === 'manual' ? prefs.city || '' : place.city || '');
  // outros países (ex.: Portugal + Espanha + Brasil): as notícias nacionais de cada um juntam-se às do local principal
  const [extra, setExtra] = useState(() => (prefs.mode === 'manual' && prefs.extraCountries) || []);
  const [xcity, setXcity] = useState(() => (prefs.mode === 'manual' && prefs.extraCities) || {});
  const addable = [...new Set(COUNTRIES)].filter((c) => c !== cc && !extra.includes(c)).map((c) => ({ c, n: countryName(c) })).sort((a, b) => a.n.localeCompare(b.n));
  const field = { background: 'rgb(var(--cb))', border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))' };
  const save = () => { setNoticiasPrefs({ mode: 'manual', country: cc, district: cc === 'PT' ? sel[0] : null, districts: cc === 'PT' ? sel : null, extraCountries: extra.filter((c) => c !== cc), extraCities: Object.fromEntries(extra.filter((c) => c !== cc && (xcity[c] || '').trim()).map((c) => [c, xcity[c].trim()])), city: cc === 'PT' ? DISTRICTS[sel[0]] : city.trim() }); onClose(); };
  return (
    <div className="p-3 mb-3 rounded-md text-[11px] flex flex-col gap-2" style={box}>
      <div className="flex items-center justify-between">
        <span className="uppercase tracking-widest text-[10px]" style={{ color: 'rgb(var(--c) / 0.7)' }}>{t('Escolher local')}</span>
        <button type="button" onClick={onClose} aria-label={t('Fechar')}><X size={14} /></button>
      </div>
      <button type="button" onClick={() => { setNoticiasPrefs({ mode: 'auto' }); detectLocation().catch(() => {}); onClose(); }}
        className="flex items-center gap-2 px-2 py-1.5 rounded-sm uppercase tracking-wider font-bold" style={{ ...field, background: 'rgb(var(--c) / 0.15)' }}>
        <Crosshair size={13} /> {t('Usar localização atual (GPS)')}
      </button>
      <label className="flex flex-col gap-1">{t('País')}
        <select value={cc} onChange={(e) => setCc(e.target.value)} className="px-2 py-1.5 rounded-sm" style={field}>
          {[...new Set([cc, ...COUNTRIES])].map((c) => ({ c, n: countryName(c) })).sort((a, b) => a.n.localeCompare(b.n)).map(({ c, n }) => <option key={c} value={c}>{n}</option>)}
        </select>
      </label>
      <div className="flex flex-col gap-1">
        <span>{t('Outros países')} <span style={{ color: 'rgb(var(--c) / 0.55)' }}>· {t('com região opcional')}</span></span>
        {extra.map((c) => (
          <div key={c} className="flex items-center gap-1.5">
            <button type="button" onClick={() => setExtra((v) => v.filter((x) => x !== c))} aria-label={`${t('Remover')} ${countryName(c)}`}
              className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-sm font-bold" style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))', border: '1px solid rgb(var(--c))' }}>
              {countryName(c)} <X size={12} />
            </button>
            {/* região/cidade desse país (opcional): no nível Região as notícias vêm dela; vazio = notícias nacionais */}
            <input value={xcity[c] || ''} onChange={(e) => setXcity((m) => ({ ...m, [c]: e.target.value }))} list={REGION_HINTS[c] ? `rg-${c}` : undefined}
              placeholder={t('Região / cidade (opcional)')} aria-label={`${t('Região / cidade (opcional)')} · ${countryName(c)}`}
              className="flex-1 min-w-0 px-2 py-1 rounded-sm" style={field} enterKeyHint="done" autoComplete="off" />
            {REGION_HINTS[c] && <datalist id={`rg-${c}`}>{REGION_HINTS[c].map((r) => <option key={r} value={r} />)}</datalist>}
          </div>
        ))}
        <select value="" onChange={(e) => { const c = e.target.value; if (c) setExtra((v) => (v.includes(c) ? v : [...v, c])); }} className="px-2 py-1.5 rounded-sm" style={field} aria-label={t('Adicionar país')}>
          <option value="">{t('+ Adicionar país')}</option>
          {addable.map(({ c, n }) => <option key={c} value={c}>{n}</option>)}
        </select>
      </div>
      {cc === 'PT' ? (
        <div className="flex flex-col gap-1">
          <span>{t('Distritos / regiões')} <span style={{ color: 'rgb(var(--c) / 0.55)' }}>· {t('toca para escolher vários')} ({sel.length})</span></span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Distritos / regiões')}>
            {Object.entries(DISTRICTS).map(([k, v]) => {
              const on = sel.includes(k);
              return (
                <button key={k} type="button" aria-pressed={on} onClick={() => toggle(k)} className="px-2 py-1 rounded-sm"
                  style={on ? { background: 'rgb(var(--c))', color: 'rgb(var(--cb))', border: '1px solid rgb(var(--c))', fontWeight: 700 } : field}>
                  {on ? '✓ ' : ''}{v}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <label className="flex flex-col gap-1">{t('Cidade')}
          <input value={city} onChange={(e) => setCity(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} className="px-2 py-1.5 rounded-sm" style={field} />
        </label>
      )}
      <button type="button" onClick={save} className="px-2 py-1.5 rounded-sm uppercase tracking-wider font-bold" style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))' }}>{t('Aplicar')}</button>
    </div>
  );
}

export default function NoticiasTab() {
  const loc = useLoc();
  const prefs = useNoticiasPrefs();
  const tools = useNewsTools();
  const place = useMemo(() => resolvePlace(prefs, loc), [prefs, loc]);
  const level = prefs.level || 'region';
  const [state, setState] = useState({ loading: true, items: [], error: null });
  const [picking, setPicking] = useState(false);
  const [tick, setTick] = useState(0);
  const searchRef = useRef(null);
  const cName = place.country ? countryName(place.country) : '';
  const districts = place.country === 'PT' && prefs.mode === 'manual' && prefs.districts?.length > 1 ? prefs.districts : null;
  const extras = prefs.mode === 'manual' ? (prefs.extraCountries || []).filter((c) => c !== place.country) : [];
  const regionName = districts ? `${DISTRICTS[districts[0]]} +${districts.length - 1}`
    : place.country === 'PT' && place.district ? DISTRICTS[place.district] : (place.city && place.city !== cName && place.city !== place.country ? place.city : '');
  const xcities = prefs.mode === 'manual' ? prefs.extraCities || {} : {};
  const multiKey = `${districts ? districts.join(',') : ''}|${extras.map((c) => `${c}:${xcities[c] || ''}`).join(',')}`;

  useEffect(() => {
    if (!loc.ready && prefs.mode !== 'manual') return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    reportNewsLoading(true);
    ((districts && level === 'region') || extras.length > 0 ? noticiasMulti(level, { ...place, city: regionName }, districts, extras, tick > 0, xcities) : noticiasFor(level, { ...place, city: regionName }, tick > 0))
      .then((items) => { if (!alive) return; setState({ loading: false, items, error: null }); reportNewsLoading(false); })
      .catch((e) => { if (!alive) return; setState({ loading: false, items: [], error: e.message }); reportNewsLoading(false, false); });
    return () => { alive = false; };
  }, [level, place.country, place.district, place.city, multiKey, tick, loc.ready, prefs.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // menu ≡: ↻ ATUALIZAR FEED (sem cache) e 🔍 PESQUISAR (sobe ao topo e foca o campo depois de o menu sair)
  useEffect(() => onNewsRefreshRequest(() => setTick((n) => n + 1)), []);
  useEffect(() => onNewsSearchFocusRequest(() => { onScrollNewsToTop(); setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 220); }), []);
  useEffect(() => () => reportNews({ loading: false }), []); // ao sair da aba nenhum carregamento fica "pendurado" no menu

  // feed limpo (sem HTML) e classificado; nunca muta state.items
  const fallbackCategory = level !== 'global' && place.country === 'PT' ? 'portugal' : 'mundo';
  const feed = useMemo(() => prepareNews(state.items, fallbackCategory), [state.items, fallbackCategory]);
  // base = feed ou guardados
  const base = useMemo(() => (tools.showSavedOnly ? tools.savedItems : feed), [tools.showSavedOnly, tools.savedItems, feed]);
  const shown = useMemo(() => filterNews(base, tools), [base, tools.selectedCategory, tools.selectedSource, tools.searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps
  const savedSet = useMemo(() => new Set(tools.savedNewsIds), [tools.savedNewsIds]);
  // fontes/categorias/contagens reais para os submenus do ≡
  useEffect(() => { reportNews(newsFacets(base)); }, [base]);

  const filtered = newsFiltered(tools);
  const crumb = (id, label) => (
    <button type="button" onClick={() => setNoticiasPrefs({ level: id })} className={`uppercase tracking-wider font-bold truncate px-1 rounded-sm ${id === 'global' ? 'shrink-0' : 'min-w-0'}`}
      style={level === id ? { background: 'rgb(var(--c))', color: 'rgb(var(--cb))' } : { color: 'rgb(var(--c) / 0.7)' }}>{label}</button>
  );
  const chip = { border: '1px solid rgb(var(--c) / 0.35)', color: 'rgb(var(--c) / 0.85)' };

  return (
    <div id={NEWS_TOP_ID} className="p-3 scroll-mt-20">
      <div className="flex items-center gap-2 mb-3">
        <Newspaper size={18} style={{ color: 'rgb(var(--c))' }} />
        <h2 className="text-sm font-bold uppercase tracking-widest flex-1" style={{ color: 'rgb(var(--c))' }}>{t('Notícias')}</h2>
        <button type="button" onClick={() => setTick((n) => n + 1)} aria-label={t('Atualizar agora')} className="p-1" disabled={state.loading}>
          {state.loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
        </button>
      </div>
      {(tools.searchOpen || tools.searchQuery) && (
        <label className="flex items-center gap-2 px-2 py-1.5 mb-3 rounded-md" style={{ background: 'rgb(var(--cb) / 0.85)', border: '1px solid rgb(var(--c) / 0.55)', boxShadow: '0 0 10px rgb(var(--c) / 0.18)' }}>
          <Search size={13} style={{ color: 'rgb(var(--c) / 0.7)' }} aria-hidden="true" />
          <input ref={searchRef} type="text" inputMode="search" enterKeyHint="search" value={tools.searchQuery} onChange={(e) => setNewsSearchQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeNewsSearch(); } }}
            placeholder={t('Pesquisar títulos, resumos e fontes…')} aria-label={t('Pesquisar notícias')}
            className="flex-1 min-w-0 bg-transparent outline-none text-xs uppercase tracking-wider" style={{ color: 'rgb(var(--c))' }} />
          <button type="button" onClick={closeNewsSearch} aria-label={t('Limpar pesquisa')} className="p-0.5"><X size={14} style={{ color: 'rgb(var(--c) / 0.75)' }} /></button>
        </label>
      )}
      <div className="flex items-center gap-1 mb-3 px-2 py-1.5 rounded-md text-[11px] min-w-0" style={box}>
        <span style={{ color: 'rgb(var(--c) / 0.5)' }}>|</span>
        {crumb('global', extras.length ? `${t('Global')} +${extras.length}` : t('Global'))}
        <span style={{ color: 'rgb(var(--c) / 0.5)' }}>&gt;</span>
        {crumb('country', cName ? (extras.length ? `${cName} +${extras.length}` : cName) : t('País'))}
        <span style={{ color: 'rgb(var(--c) / 0.5)' }}>&gt;</span>
        {crumb('region', (() => { const n = extras.filter((c) => xcities[c]).length; const b = regionName || t('Região'); return n ? `${b} +${n}` : b; })())}
        <span style={{ color: 'rgb(var(--c) / 0.5)' }}>|</span>
        <button type="button" onClick={() => setPicking((v) => !v)} className="ml-auto shrink-0 p-0.5" aria-label={t('Escolher local')} title={prefs.mode === 'manual' ? t('Local escolhido à mão') : t('Localização atual')}>
          <MapPin size={14} style={{ color: prefs.mode === 'manual' ? 'rgb(var(--c))' : 'rgb(var(--c) / 0.6)' }} />
        </button>
      </div>
      {picking && <Picker prefs={prefs} place={place} onClose={() => setPicking(false)} />}

      <div id="noticias-lista" className="scroll-mt-20 rounded-sm">
        {(tools.showSavedOnly || filtered) && (
          <p className="text-[10px] uppercase tracking-wider mb-2 flex flex-wrap gap-1.5 items-center" style={{ color: 'rgb(var(--c) / 0.7)' }} role="status">
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#ff0000', boxShadow: '0 0 6px #ff0000' }} aria-hidden="true" />
            {tools.showSavedOnly && <span className="px-1.5 rounded-sm" style={chip}>🔖 {t('Guardados')} ({tools.savedNewsIds.length})</span>}
            {tools.selectedCategory && <span className="px-1.5 rounded-sm" style={chip}>🏷️ {t(categoryLabel(tools.selectedCategory))}</span>}
            {tools.selectedSource && <span className="px-1.5 rounded-sm" style={chip}>📰 {tools.selectedSource}</span>}
            {tools.searchQuery.trim() && <span className="px-1.5 rounded-sm" style={chip}>«{tools.searchQuery.trim()}»</span>}
            <span style={{ color: 'rgb(var(--c) / 0.5)' }}>{shown.length}/{base.length}</span>
            <span className="ml-auto flex gap-1.5">
              {filtered && <button type="button" onClick={resetNewsFilters} className="px-2 py-0.5 rounded-sm" style={{ border: `1px solid ${RED}88`, color: RED }}>{t('Limpar filtros')}</button>}
              {tools.showSavedOnly && <button type="button" onClick={onToggleSavedNews} className="px-2 py-0.5 rounded-sm" style={chip}>{t('Ver feed')}</button>}
            </span>
          </p>
        )}
        {!tools.showSavedOnly && state.error && !state.items.length && <p className="p-3 rounded-sm text-[11px]" style={{ ...box, color: 'rgb(var(--c) / 0.7)' }}>{t('Não foi possível obter notícias agora.')} ({state.error})</p>}
        {!tools.showSavedOnly && !state.loading && !state.error && !state.items.length && <p className="p-3 rounded-sm text-[11px]" style={{ ...box, color: 'rgb(var(--c) / 0.7)' }}>{t('Sem notícias para este local.')}</p>}
        {tools.showSavedOnly && !base.length && (
          <div className="p-3 rounded-sm text-[11px] flex flex-col gap-2 items-start" style={{ ...box, color: 'rgb(var(--c) / 0.7)' }}>
            <span>{t('Ainda não guardaste notícias. Toca no marcador de um cartão para a ler depois.')}</span>
            <button type="button" onClick={onToggleSavedNews} className="px-2 py-1 rounded-sm uppercase tracking-wider font-bold" style={chip}>{t('Ver feed')}</button>
          </div>
        )}
        {base.length > 0 && shown.length === 0 && (
          <div className="p-3 rounded-sm text-[11px] flex flex-col gap-2 items-start" style={{ ...box, color: 'rgb(var(--c) / 0.75)' }} role="status">
            <span>{t('Nenhuma notícia corresponde aos filtros selecionados.')}</span>
            <button type="button" onClick={resetNewsFilters} className="px-2 py-1 rounded-sm uppercase tracking-wider font-bold" style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))' }}>{t('Repor filtros')}</button>
          </div>
        )}
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {shown.map((it) => <Card key={it.id + it.title} item={it} saved={savedSet.has(it.id)} />)}
        </ul>
      </div>
    </div>
  );
}
