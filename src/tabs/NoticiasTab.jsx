// NOTÍCIAS — feed por nível (GLOBAL > PAÍS > REGIÃO), local do GPS ou escolhido à mão, cartas no estilo da biblioteca.
// Dados: src/api/noticias.js
import React, { useEffect, useMemo, useState } from 'react';
import { Newspaper, MapPin, RefreshCw, Loader2, Crosshair, X } from 'lucide-react';
import { useLoc, detectLocation } from '@/location';
import { countryName } from '@/geo/country';
import { noticiasFor, resolvePlace, useNoticiasPrefs, setNoticiasPrefs, DISTRICTS } from '@/api/noticias';
import { t, locale } from '@/i18n';

const COUNTRIES = ['PT', 'ES', 'FR', 'DE', 'IT', 'GB', 'IE', 'NL', 'BE', 'LU', 'CH', 'AT', 'PL', 'CZ', 'SE', 'NO', 'DK', 'FI', 'GR', 'RO', 'HU', 'UA',
  'RU', 'TR', 'US', 'CA', 'MX', 'BR', 'AR', 'CL', 'CO', 'PE', 'VE', 'AO', 'MZ', 'CV', 'GW', 'ST', 'TL', 'MO', 'ZA', 'MA', 'EG', 'NG', 'IL', 'SA', 'AE',
  'IN', 'CN', 'JP', 'KR', 'AU', 'NZ'];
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

function Card({ item }) {
  const when = new Date(item.date).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return (
    <li className="flex gap-3 p-2.5 rounded-md rd-card" style={box}>
      <Thumb item={item} />
      <div className="flex-1 min-w-0 flex flex-col">
        <span className="text-[10px] uppercase tracking-wider truncate" style={{ color: 'rgb(var(--c) / 0.75)' }}>{item.source}</span>
        <span className="text-sm font-bold leading-snug" style={{ color: 'rgb(var(--c))', ...clamp(2) }}>{item.title}</span>
        {item.summary && <span className="text-[11px] mt-1 leading-snug" style={{ color: 'rgb(var(--c) / 0.75)', ...clamp(3) }}>{item.summary}</span>}
        <div className="mt-auto pt-2 flex items-end justify-between gap-2 text-[10px]">
          <span style={{ color: 'rgb(var(--c) / 0.55)' }}>{when}</span>
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="underline shrink-0" style={{ color: 'rgb(var(--c))' }}>{t('Ler notícia ↗')}</a>
        </div>
      </div>
    </li>
  );
}

function Picker({ prefs, place, onClose }) {
  const [cc, setCc] = useState(place.country || 'PT');
  const [district, setDistrict] = useState(place.district || 'BRG');
  const [city, setCity] = useState(prefs.mode === 'manual' ? prefs.city || '' : place.city || '');
  const field = { background: 'rgb(var(--cb))', border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))' };
  const save = () => { setNoticiasPrefs({ mode: 'manual', country: cc, district: cc === 'PT' ? district : null, city: cc === 'PT' ? DISTRICTS[district] : city.trim() }); onClose(); };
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
      {cc === 'PT' ? (
        <label className="flex flex-col gap-1">{t('Distrito / região')}
          <select value={district} onChange={(e) => setDistrict(e.target.value)} className="px-2 py-1.5 rounded-sm" style={field}>
            {Object.entries(DISTRICTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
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
  const place = useMemo(() => resolvePlace(prefs, loc), [prefs, loc]);
  const level = prefs.level || 'region';
  const [state, setState] = useState({ loading: true, items: [], error: null });
  const [picking, setPicking] = useState(false);
  const [tick, setTick] = useState(0);
  const cName = place.country ? countryName(place.country) : '';
  const regionName = place.country === 'PT' && place.district ? DISTRICTS[place.district] : (place.city && place.city !== cName && place.city !== place.country ? place.city : '');

  useEffect(() => {
    if (!loc.ready && prefs.mode !== 'manual') return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    noticiasFor(level, { ...place, city: regionName }, tick > 0)
      .then((items) => alive && setState({ loading: false, items, error: null }))
      .catch((e) => alive && setState({ loading: false, items: [], error: e.message }));
    return () => { alive = false; };
  }, [level, place.country, place.district, place.city, tick, loc.ready, prefs.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const crumb = (id, label) => (
    <button type="button" onClick={() => setNoticiasPrefs({ level: id })} className={`uppercase tracking-wider font-bold truncate px-1 rounded-sm ${id === 'global' ? 'shrink-0' : 'min-w-0'}`}
      style={level === id ? { background: 'rgb(var(--c))', color: 'rgb(var(--cb))' } : { color: 'rgb(var(--c) / 0.7)' }}>{label}</button>
  );

  return (
    <div className="p-3">
      <div className="flex items-center gap-2 mb-3">
        <Newspaper size={18} style={{ color: 'rgb(var(--c))' }} />
        <h2 className="text-sm font-bold uppercase tracking-widest flex-1" style={{ color: 'rgb(var(--c))' }}>{t('Notícias')}</h2>
        <button type="button" onClick={() => setTick((n) => n + 1)} aria-label={t('Atualizar agora')} className="p-1">
          {state.loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
        </button>
      </div>
      <div className="flex items-center gap-1 mb-3 px-2 py-1.5 rounded-md text-[11px] min-w-0" style={box}>
        <span style={{ color: 'rgb(var(--c) / 0.5)' }}>|</span>
        {crumb('global', t('Global'))}
        <span style={{ color: 'rgb(var(--c) / 0.5)' }}>&gt;</span>
        {crumb('country', cName || t('País'))}
        <span style={{ color: 'rgb(var(--c) / 0.5)' }}>&gt;</span>
        {crumb('region', regionName || t('Região'))}
        <span style={{ color: 'rgb(var(--c) / 0.5)' }}>|</span>
        <button type="button" onClick={() => setPicking((v) => !v)} className="ml-auto shrink-0 p-0.5" aria-label={t('Escolher local')} title={prefs.mode === 'manual' ? t('Local escolhido à mão') : t('Localização atual')}>
          <MapPin size={14} style={{ color: prefs.mode === 'manual' ? 'rgb(var(--c))' : 'rgb(var(--c) / 0.6)' }} />
        </button>
      </div>
      {picking && <Picker prefs={prefs} place={place} onClose={() => setPicking(false)} />}
      {state.error && !state.items.length && <p className="p-3 rounded-sm text-[11px]" style={{ ...box, color: 'rgb(var(--c) / 0.7)' }}>{t('Não foi possível obter notícias agora.')} ({state.error})</p>}
      {!state.loading && !state.error && !state.items.length && <p className="p-3 rounded-sm text-[11px]" style={{ ...box, color: 'rgb(var(--c) / 0.7)' }}>{t('Sem notícias para este local.')}</p>}
      <ul className="grid gap-2.5 sm:grid-cols-2">
        {state.items.map((it) => <Card key={it.url + it.title} item={it} />)}
      </ul>
    </div>
  );
}
