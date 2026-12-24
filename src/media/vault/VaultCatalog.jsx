// VaultCine — ecrã do catálogo: cabeçalho, filtros, pesquisa e cartões. Um título com vários vídeos abre a sua lista.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bookmark, Clapperboard, KeyRound, Loader2, LogOut, MapPin, Play, RefreshCw, Search, X } from 'lucide-react';
import { cleanTitle, fmtSize, fmtTime } from '../library';
import { setUi } from '../mediaUi';
import { FILTERS, norm, readFavs, toggleFav } from './catalog';
import VaultCard from './VaultCard';
import { t } from '@/i18n';
import './vault.css';

function VideoRow({ v, at, onPlay }) {
  return (
    <li><button type="button" onClick={onPlay} className="vc-box vc-row"><Play size={16} className="shrink-0" />
      <span className="min-w-0"><b>{cleanTitle(v.name)}</b><small>{fmtSize(v.size)}{v.subs.length ? ` · ${t('Legendas')}` : ''}{at ? ` · ${fmtTime(at[0])} / ${fmtTime(at[1])}` : ''}</small></span>
    </button></li>
  );
}

/**
 * @param {{ items: import('./catalog').VaultItem[], ready: boolean, busy: boolean, missing: string[], pos: Record<string, number[]>, open: string|null, demo: boolean, msg: string,
 *  setOpen: (id: string|null) => void, onPlay: (v: import('./catalog').PcVideo) => void, onRefresh: () => void, onAccess: () => void, onLogout: () => void, onClose: () => void }} props
 */
export default function VaultCatalog({ items, ready, busy, missing, pos, open, demo, msg, setOpen, onPlay, onRefresh, onAccess, onLogout, onClose, view, setView }) {
  const { filter, q } = view; const patch = (p) => setView((s) => ({ ...s, ...p }));
  const [text, setText] = useState(q); const [favs, setFavs] = useState(readFavs);
  const [info, setInfo] = useState(false); const [onlyFavs, setOnlyFavs] = useState(false); const field = useRef(null);
  useEffect(() => { setUi({ vault: true }); return () => setUi({ vault: false }); }, []);
  useEffect(() => { if (text === q) return undefined; const id = setTimeout(() => patch({ q: text }), 250); return () => clearTimeout(id); }, [text, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const clear = () => { setText(''); patch({ q: '' }); field.current?.focus(); };

  const words = norm(q).split(/\s+/).filter(Boolean);
  const inType = useMemo(() => items.filter((i) => (filter === 'all' || i.type === filter) && (!onlyFavs || favs.has(i.id))), [items, filter, onlyFavs, favs]);
  const has = (s) => words.every((w) => s.includes(w));
  const shown = words.length ? inType.filter((i) => has(i.text)) : inType;
  // vídeos com esse nome dentro de séries e coleções (ex.: um filme da coleção)
  const inside = words.length ? inType.filter((i) => i.videos.length > 1 && !shown.includes(i)).flatMap((i) => i.videos.filter((v) => has(norm(cleanTitle(v.name))))).slice(0, 60) : [];
  const cur = items.find((i) => i.id === open);
  // Assistir: continua o que ficou a meio; senão começa no primeiro
  const start = (i) => onPlay(i.videos.find((v) => pos[v.id]) || i.videos[0]);
  const keys = (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
    e.preventDefault(); const n = (FILTERS.findIndex((f) => f.id === filter) + d + FILTERS.length) % FILTERS.length;
    patch({ filter: FILTERS[n].id }); e.currentTarget.querySelectorAll('button')[n].focus();
  };

  return (
    <div className="vc-body">
      <header className="vc-head">
        {cur ? <button type="button" className="vc-ico" onClick={() => setOpen(null)} aria-label={t('Voltar')}><ArrowLeft size={20} /></button> : <Clapperboard size={22} className="shrink-0 mr-1.5" aria-hidden="true" />}
        <h2 className={cur ? 'truncate' : ''}>{cur ? cur.title : 'VaultCine'}</h2>
        <button type="button" className="vc-ico" onClick={onRefresh} disabled={busy} aria-label={t('Atualizar')} aria-busy={busy}><RefreshCw size={18} className={busy ? 'animate-spin' : ''} /></button>
        <button type="button" className="vc-ico" onClick={onClose} aria-label={t('Fechar')}><X size={20} /></button>
      </header>
      {demo && <p className="vc-note">{t('TESTE: simulação sem ligação ao PC. Ao recarregar a página, volta ao acesso inicial.')}</p>}
      {msg && <p role="alert" className="vc-note">⚠ {msg}</p>}
      {!!missing.length && <p className="vc-note">⚠ {t('Pasta não encontrada no PC: {p}', { p: missing.join(', ') })}</p>}

      {cur ? (
        <ul className="vc-list" style={{ gap: 8 }}>{cur.videos.map((v) => <VideoRow key={v.id} v={v} at={pos[v.id]} onPlay={() => onPlay(v)} />)}</ul>
      ) : <>
        <div className="vc-box vc-filters">
          <i aria-hidden="true">|</i>
          <div role="radiogroup" aria-label={t('Filtrar')} onKeyDown={keys}>
            {FILTERS.map((f, n) => <React.Fragment key={f.id}>{n > 0 && <i aria-hidden="true">&gt;</i>}
              <button type="button" role="radio" className="vc-f" aria-checked={filter === f.id} tabIndex={filter === f.id ? 0 : -1} onClick={() => patch({ filter: f.id })}><span>{t(f.label)}</span></button></React.Fragment>)}
            <i aria-hidden="true">|</i>
          </div>
          <button type="button" className="vc-ico" onClick={() => setInfo(!info)} aria-expanded={info} aria-label={t('Origem e acesso')}><MapPin size={18} fill={onlyFavs ? 'currentColor' : 'none'} /></button>
        </div>
        {info && (
          <div className="vc-box vc-panel">
            <p>{t('No PC de casa: {a} títulos, {b} vídeos.', { a: items.length, b: items.reduce((n, i) => n + i.videos.length, 0) })}</p>
            <button type="button" className="vc-btn" aria-pressed={onlyFavs} onClick={() => setOnlyFavs(!onlyFavs)}><Bookmark size={15} /> {t('Só os marcados')} ({items.filter((i) => favs.has(i.id)).length})</button>
            <button type="button" className="vc-btn" onClick={onAccess}><KeyRound size={15} /> {t('Mudar nome ou senha')}</button>
            <button type="button" className="vc-btn" onClick={onLogout}><LogOut size={15} /> {t('Terminar sessão')}</button>
          </div>
        )}
        <label className="vc-box vc-search"><Search size={18} className="shrink-0" aria-hidden="true" />
          <input ref={field} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && text) { e.stopPropagation(); clear(); } }}
            inputMode="search" enterKeyHint="search" autoComplete="off" placeholder={t('Procurar filme ou série...')} aria-label={t('Procurar filme ou série...')} />
          {text && <button type="button" className="vc-ico" onClick={clear} aria-label={t('Limpar pesquisa')}><X size={16} /></button>}
        </label>
        {busy && !ready && <p className="vc-note flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> {t('A ligar ao PC…')}</p>}
        <ul className="vc-list">
          {shown.map((i) => <VaultCard key={i.id} item={i} fav={favs.has(i.id)} onFav={() => setFavs(toggleFav(favs, i.id))} onPlay={() => start(i)} onOpen={() => (i.videos.length > 1 ? setOpen(i.id) : start(i))} />)}
        </ul>
        {!!inside.length && <><h3 className="vc-sub">{t('Dentro de séries e coleções')}</h3>
          <ul className="vc-list" style={{ gap: 8 }}>{inside.map((v) => <VideoRow key={v.id} v={v} at={pos[v.id]} onPlay={() => onPlay(v)} />)}</ul></>}
        {ready && !shown.length && !inside.length && <p className="vc-note" role="status">{!items.length ? t('Não há vídeos na pasta escolhida no PC.') : onlyFavs && !words.length ? t('Ainda não marcaste nada. Toca no marcador de um cartão.') : t('Nada encontrado.')}</p>}
      </>}
    </div>
  );
}
