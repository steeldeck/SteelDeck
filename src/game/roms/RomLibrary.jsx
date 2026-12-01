// Biblioteca de ROMs: ESTANTE (cartões para jogar, como a estante do Manual) e FICHEIROS (lista para gerir, como a Base
// de Conhecimento). Importa ficheiros, pastas e packs .zip (lidos por partes), filtra por sistema e guarda BIOS por sistema.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Upload, FolderOpen, Search, Play, Trash2, Cpu, AlertTriangle, HardDrive, FileArchive, LayoutGrid, List, ArrowDownUp, Check, X, Bookmark, ImagePlus, ImageUp, SearchCheck } from 'lucide-react';
import { SYSTEMS, SYSTEM } from './systems';
import { listRoms, importFiles, removeRom, onLibraryChange, setBios, biosStatus, getRomShot, listCoverIds, getRomCover, setRomCover } from './library';
import { prepareCover, usableShot } from './images';
import { t } from '@/i18n';
import { useGameRemote } from '../useGameRemote';
import { ROM_SORTS, setRomSort, closeRomSort, setFavOnly, openGamePanel } from '../gameRemote';
import { getFavorites, subscribeFavorites, toggleFavorite } from './favorites';
import RomPreview from './RomPreview';
import ZipReport from './ZipReport';
import { analyzeZips } from './zipReport';
import { SYS_HUE, SHORT } from './romArt';
import './roms.css';

const btn = { background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.3)', color: 'rgb(var(--c))' };
const card = { background: 'linear-gradient(180deg, rgb(var(--cd) / 0.55), rgb(var(--cb) / 0.85))', border: '1px solid rgb(var(--c) / 0.3)', boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.4)' };
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const PAGE = 150;

// pedido de importação vindo do menu ≡ (abre logo o seletor de ficheiros)
export const IMPORT_EVT = 'steeldeck:rom-import';
// menu ≡ › Reiniciar/Jogar na Biblioteca ROM: abre a ROM escolhida
export const ROM_PLAY_EVT = 'steeldeck:rom-play-selected';
// ROM escolhida (fica ao sair e voltar de um jogo, enquanto a app estiver aberta)
let lastSelected = null;
// contentor com scroll mais próximo (a app pode rolar dentro de um painel e não na janela)
const scrollParent = (el) => { for (let p = el?.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p; } return document.scrollingElement || document.documentElement; };

// capa de cada ROM, por ordem: capa personalizada (galeria) > imagem real do ecrã > capa gerada (cor do sistema e inicial)
function useCoverImage(rom, hasCover, coverRev) {
  const [img, setImg] = useState(null); // { url, custom }
  useEffect(() => {
    let tmp = null; let dead = false;
    (async () => {
      const cover = hasCover ? await getRomCover(rom.id) : null; if (dead) return;
      let shot = !cover && rom.hasShot ? await getRomShot(rom.id) : null;
      if (shot && !(await usableShot(shot))) shot = null; // captura antiga preta/de uma cor: fica a capa gerada
      const b = cover || shot; if (dead) return;
      if (b instanceof Blob) { tmp = URL.createObjectURL(b); setImg({ url: tmp, custom: !!cover }); } else setImg(null);
    })();
    return () => { dead = true; if (tmp) URL.revokeObjectURL(tmp); };
  }, [rom.id, rom.hasShot, hasCover, coverRev]);
  return img;
}
function RomCover({ rom, hasCover, coverRev }) {
  const h = SYS_HUE[rom.system] ?? 40; const img = useCoverImage(rom, hasCover, coverRev); const shot = img?.url;
  return (
    <div className="shrink-0 rounded-sm overflow-hidden relative flex flex-col items-center justify-between py-2" style={{ width: 84, height: 116, border: '1px solid rgb(var(--c) / 0.35)', boxShadow: '0 4px 12px rgb(0 0 0 / 0.5)',
      background: `linear-gradient(160deg, hsl(${h} 45% 22%), hsl(${h} 50% 8%))` }}>
      {shot && <img src={shot} alt="" className="absolute inset-0 w-full h-full object-cover" style={{ imageRendering: img.custom ? 'auto' : 'pixelated' }} />}
      {shot && <span className="absolute inset-x-0 bottom-0 h-8" style={{ background: 'linear-gradient(180deg, transparent, rgb(0 0 0 / 0.85))' }} />}
      <span className="h-6" aria-hidden="true" />
      <span className="text-3xl font-black" style={{ color: `hsl(${h} 90% 80%)`, textShadow: `0 0 12px hsl(${h} 90% 50%)`, visibility: shot ? 'hidden' : 'visible' }}>{(rom.name.match(/[a-z0-9]/i)?.[0] || '?').toUpperCase()}</span>
      <span className="relative text-[8px] font-bold tracking-widest px-1 text-center leading-tight" style={{ color: `hsl(${h} 80% 75%)` }}>{SHORT[rom.system] || rom.system}</span>
      <div className="absolute inset-0 pointer-events-none" style={{ background: 'repeating-linear-gradient(0deg, rgb(0 0 0 / 0.1) 0 1px, transparent 1px 3px)' }} />
    </div>
  );
}
// botão da capa (canto superior esquerdo da capa, longe do marcador): escolhe/substitui a capa a partir da galeria.
// Pára o clique para não escolher nem abrir o jogo.
function CoverButton({ has, onPick }) {
  const label = t(has ? 'Substituir capa' : 'Escolher capa da galeria');
  return (
    <button type="button" onClick={onPick} onPointerDown={(e) => e.stopPropagation()} aria-label={label} title={label} className={`rom-fav rom-cover-btn ${has ? 'is-on' : ''}`}>
      {has ? <ImageUp size={14} strokeWidth={2.2} /> : <ImagePlus size={14} strokeWidth={2.2} />}
    </button>
  );
}
// botão de favorito (marcador): contorno = não favorito, preenchido na cor de destaque = favorito.
// Pára o clique para não abrir o jogo (o cartão por baixo também é clicável).
function FavButton({ on, pop, onToggle, overlay }) {
  return (
    <button type="button" onClick={onToggle} onPointerDown={(e) => e.stopPropagation()} aria-pressed={on}
      aria-label={t(on ? 'Remover dos favoritos' : 'Adicionar aos favoritos')} title={t(on ? 'Remover dos favoritos' : 'Adicionar aos favoritos')}
      className={`rom-fav ${overlay ? 'rom-fav-overlay' : 'rom-fav-inline'} ${on ? 'is-on' : ''}`}>
      <span key={pop || 0} className={pop ? 'rom-fav-pop' : undefined}><Bookmark size={overlay ? 15 : 14} strokeWidth={2.2} fill={on ? 'currentColor' : 'none'} /></span>
    </button>
  );
}
const SYS_ORDER = Object.fromEntries([...SYSTEMS].sort((a, b) => a.label.localeCompare(b.label, 'pt')).map((x, i) => [x.id, i]));
const byName = (a, b) => a.name.localeCompare(b.name, 'pt', { numeric: true, sensitivity: 'base' });
const chip = (on) => ({ background: on ? 'rgb(var(--c) / 0.16)' : 'rgb(var(--cb) / 0.6)', border: `1px solid ${on ? 'rgb(var(--c))' : 'rgb(var(--c) / 0.25)'}`, color: on ? 'rgb(var(--c))' : 'rgb(var(--c) / 0.8)', boxShadow: on ? '0 0 8px rgb(var(--c) / 0.35)' : 'none' });
// painel ORDENAR (aberto pelo menu ≡), igual ao da aba Ficheiros IA
function SortPanel({ sort, favOnly, favCount }) {
  return (
    <section id="rom-sort-panel" className="p-3 rounded-md mb-3 scroll-mt-16" style={{ background: 'rgb(var(--cd) / 0.55)', border: '1px solid rgb(var(--c) / 0.35)', boxShadow: '0 0 14px rgb(var(--c) / 0.12)' }} aria-label={t('Ordenar')}>
      <div className="flex items-center gap-2 mb-3">
        <ArrowDownUp size={14} />
        <h3 className="flex-1 text-xs uppercase tracking-wider font-bold">{t('Ordenar')}</h3>
        <button type="button" onClick={closeRomSort} aria-label={t('Fechar')} className="p-1 rounded-sm" style={chip(false)}><X size={13} /></button>
      </div>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {ROM_SORTS.map((x) => (
          <button key={x.id} type="button" onClick={() => setRomSort(x.id)} aria-pressed={sort === x.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-sm text-[11px] text-left" style={chip(sort === x.id)}>
            <span className="w-3 shrink-0">{sort === x.id && <Check size={11} />}</span>{t(x.label)}
          </button>
        ))}
      </div>
      <p className="text-[10px] uppercase tracking-wider mt-3 mb-1.5" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('Filtro')}</p>
      <button type="button" onClick={() => setFavOnly(!favOnly)} aria-pressed={favOnly} className="w-full sm:w-1/2 flex items-center gap-2 px-2.5 py-1.5 rounded-sm text-[11px] text-left" style={chip(favOnly)}>
        <span className="w-3 shrink-0">{favOnly && <Check size={11} />}</span><Bookmark size={12} fill={favOnly ? 'currentColor' : 'none'} /> {t('Só favoritos')} ({favCount})
      </button>
    </section>
  );
}
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleDateString('pt-PT') : '');

export default function RomLibrary({ onPlay }) {
  const [roms, setRoms] = useState([]);
  const [bios, setBiosSet] = useState(new Set());
  const [sys, setSys] = useState(null);
  const [q, setQ] = useState('');
  const [mode, setMode] = useState(() => { try { return localStorage.getItem('pb_rom_view') || 'shelf'; } catch { return 'shelf'; } });
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState('');
  const [ask, setAsk] = useState(null);
  const [shown, setShown] = useState(PAGE);
  const [drag, setDrag] = useState(false);
  const { romSort: sort, sortPanel, favOnly } = useGameRemote();
  const favs = useSyncExternalStore(subscribeFavorites, getFavorites); // IDs favoritos, sincronizados em toda a aba
  const [pop, setPop] = useState({ id: null, n: 0 }); // animação do marcador que acabou de mudar
  const [favToast, setFavToast] = useState(null); // aviso discreto: { icon: 'fav' | 'cover' | 'err', on, text }
  const toastT = useRef(0);
  const toggleFav = (e, r) => {
    e.stopPropagation(); e.preventDefault(); // não abre o jogo
    const on = toggleFavorite(r.id);
    setPop((p) => ({ id: r.id, n: p.n + 1 }));
    showToast({ icon: 'fav', on, text: t(on ? 'Adicionado aos favoritos' : 'Removido dos favoritos') });
  };
  const showToast = (x, ms = 1800) => { setFavToast(x); clearTimeout(toastT.current); toastT.current = setTimeout(() => setFavToast(null), ms); };
  // ---- capas personalizadas (galeria do aparelho), guardadas por id do jogo ----
  const [coverIds, setCoverIds] = useState(() => new Set());
  const [coverRev, setCoverRev] = useState({}); // id -> n.º da substituição (atualiza as imagens já mostradas)
  const coverRef = useRef(null); const coverFor = useRef(null);
  const pickCover = (e, r) => { e?.stopPropagation(); e?.preventDefault(); coverFor.current = r.id; coverRef.current?.click(); };
  const onCoverFile = async (ev) => {
    const input = ev.target; const file = input.files && input.files[0]; const id = coverFor.current;
    input.value = ''; // permite voltar a escolher a mesma imagem
    if (!file || !id) return; // cancelado: nada muda
    try {
      const blob = await prepareCover(file);
      const had = coverIds.has(id);
      await setRomCover(id, blob);
      setCoverIds((s0) => new Set(s0).add(id)); setCoverRev((m) => ({ ...m, [id]: (m[id] || 0) + 1 }));
      showToast({ icon: 'cover', on: true, text: t(had ? 'Capa substituída' : 'Capa guardada') });
    } catch (err) {
      showToast({ icon: 'err', on: false, text: `${t('Capa não alterada')}: ${t(err?.message || 'erro ao ler a imagem')}` }, 3500); // a capa anterior fica
    }
  };
  useEffect(() => () => clearTimeout(toastT.current), []);
  const showAll = () => { setFavOnly(false); setSys(null); setQ(''); };
  // ---- escolha + pré-visualização (como nos Jogos da casa) ----
  const [selId, setSelId] = useState(() => lastSelected);
  const anchor = useRef(null); // posição do cartão tocado, para não "saltar" quando o painel muda de sítio
  const select = (r, el) => { anchor.current = el ? { id: r.id, top: el.getBoundingClientRect().top } : null; lastSelected = r.id; setSelId(r.id); };
  const clearSel = () => { lastSelected = null; setSelId(null); };
  const tapRom = (r, e) => (selId === r.id ? onPlay(r) : select(r, e.currentTarget)); // 1.º toque escolhe, 2.º abre
  const [cols, setCols] = useState(() => (typeof window !== 'undefined' && window.matchMedia?.('(min-width: 640px)').matches ? 2 : 1));
  useEffect(() => {
    const mq = window.matchMedia?.('(min-width: 640px)'); if (!mq) return undefined;
    const on = () => setCols(mq.matches ? 2 : 1); mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  const fileRef = useRef(null); const dirRef = useRef(null); const biosRef = useRef(null); const biosFor = useRef(null);
  // analisar uma pasta de .zip sem importar nada (relatório)
  const anaRef = useRef(null); const [report, setReport] = useState(null);
  const analyze = async (files) => {
    if (!files?.length) return;
    setMsg(''); setBusy({ done: 0, total: files.length, name: '' });
    try {
      const rows = await analyzeZips(files, { biosNeogeo: bios.has('neogeo'), onProgress: (i, n, name) => setBusy({ done: i, total: Math.max(1, n), name: `${t('A analisar')} ${name}` }) });
      if (!rows.length) setMsg(t('Não há ficheiros .zip nessa pasta.')); else setReport(rows);
    } catch (e) { setMsg(`${t('Erro')}: ${e.message || e}`); }
    setBusy(null);
  };

  const reload = () => { listRoms().then(setRoms).catch(() => setMsg(t('Não foi possível abrir a biblioteca neste browser.'))); biosStatus().then(setBiosSet).catch(() => {}); listCoverIds().then(setCoverIds); };
  useEffect(() => { reload(); return onLibraryChange(reload); }, []);
  useEffect(() => {
    const open = () => fileRef.current?.click();
    window.addEventListener(IMPORT_EVT, open);
    return () => window.removeEventListener(IMPORT_EVT, open);
  }, []);
  useEffect(() => setShown(PAGE), [sys, q, mode, sort, favOnly]);
  const pickMode = (m) => { setMode(m); try { localStorage.setItem('pb_rom_view', m); } catch { /* sem armazenamento */ } };

  const counts = useMemo(() => { const c = {}; roms.forEach((r) => { c[r.system] = (c[r.system] || 0) + 1; }); return c; }, [roms]);
  const needle = q.trim().toLowerCase();
  const favCount = useMemo(() => roms.reduce((n, r) => n + (favs.has(r.id) ? 1 : 0), 0), [roms, favs]);
  const recent = (a, b) => (mode === 'files' ? (b.added || 0) - (a.added || 0) : (b.last || 0) - (a.last || 0)) || byName(a, b);
  const list = useMemo(() => roms.filter((r) => (!sys || r.system === sys) && (!favOnly || favs.has(r.id)) && (!needle || r.name.toLowerCase().includes(needle) || r.file.toLowerCase().includes(needle)))
    .sort(sort === 'az' ? byName : sort === 'za' ? (a, b) => byName(b, a)
      : sort === 'system' ? (a, b) => ((SYS_ORDER[a.system] ?? 99) - (SYS_ORDER[b.system] ?? 99)) || byName(a, b)
        : sort === 'fav' ? (a, b) => (favs.has(b.id) - favs.has(a.id)) || recent(a, b)
          : recent), [roms, sys, needle, mode, sort, favOnly, favs]);
  const listCounts = useMemo(() => { const c = {}; list.forEach((r) => { c[r.system] = (c[r.system] || 0) + 1; }); return c; }, [list]);
  // ordem por consola: um título antes do primeiro jogo de cada sistema
  const groupHead = (r, i, arr) => (sort === 'system' && !sys && (i === 0 || arr[i - 1].system !== r.system) ? (
    <li key={`h-${r.system}`} className="col-span-full flex items-center gap-2 pt-2 text-[10px] font-bold uppercase tracking-widest" style={{ color: 'rgb(var(--c) / 0.85)' }}>
      <Cpu size={12} /> {t(SYSTEM[r.system]?.label || r.system)} <span style={{ color: 'rgb(var(--c) / 0.5)' }}>({listCounts[r.system] || 0})</span>
      <span className="flex-1 h-px" style={{ background: 'rgb(var(--c) / 0.25)' }} />
    </li>) : null);
  const usedSystems = SYSTEMS.filter((x) => counts[x.id]).length;
  const vis = list.slice(0, shown);
  const selIdx = selId ? vis.findIndex((r) => r.id === selId) : -1;
  const selRom = selIdx >= 0 ? vis[selIdx] : null;
  // o painel abre logo a seguir à fila do cartão escolhido (na estante, 1 ou 2 colunas; os títulos por consola começam fila nova)
  const panelAfter = useMemo(() => {
    if (selIdx < 0) return -1;
    const c = mode === 'shelf' ? cols : 1; const colOf = []; let col = 0;
    vis.forEach((r, i) => { if (sort === 'system' && !sys && (i === 0 || vis[i - 1].system !== r.system)) col = 0; colOf[i] = col; col = (col + 1) % c; });
    let end = selIdx; while (end + 1 < vis.length && colOf[end + 1] !== 0) end++;
    return end;
  }, [selIdx, vis, mode, cols, sort, sys]);
  // a ROM escolhida foi apagada: esquece a escolha
  useEffect(() => { if (selId && roms.length && !roms.some((r) => r.id === selId)) clearSel(); }, [roms, selId]);
  // mantém o cartão tocado no mesmo sítio do ecrã e mostra o painel inteiro (sem saltos ao trocar de ROM)
  useLayoutEffect(() => {
    const a = anchor.current; anchor.current = null; if (!a) return;
    const el = document.querySelector(`[data-rom-id="${CSS.escape(a.id)}"]`);
    if (el) { const d = el.getBoundingClientRect().top - a.top; if (Math.abs(d) > 1) scrollParent(el).scrollTop += d; }
    requestAnimationFrame(() => document.getElementById('rom-preview')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  }, [selId]);
  // menu ≡ › Jogar: abre a ROM escolhida
  const selRef = useRef(null); selRef.current = selRom;
  useEffect(() => { const go = () => { if (selRef.current) onPlay(selRef.current); }; window.addEventListener(ROM_PLAY_EVT, go); return () => window.removeEventListener(ROM_PLAY_EVT, go); }, [onPlay]);
  const preview = selRom ? (
    <li key="rom-preview" className="col-span-full">
      <RomPreview key={selRom.id} rom={selRom} onPlay={onPlay} onControls={(sys) => openGamePanel('controlsPc', sys)} hasCover={coverIds.has(selRom.id)} coverRev={coverRev[selRom.id] || 0} onPickCover={() => pickCover(null, selRom)} onClose={clearSel} fav={favs.has(selRom.id)} onToggleFav={(e) => toggleFav(e, selRom)} bios={bios}
        onBios={(id) => { biosFor.current = id; biosRef.current?.click(); }} />
    </li>) : null;

  async function doImport(files, forceSystem) {
    if (!files?.length) return;
    setMsg(''); setBusy({ done: 0, total: files.length, name: '' });
    try {
      const r = await importFiles(files, {
        forceSystem,
        onProgress: (p) => setBusy(p),
        chooseSystem: (file, cands) => new Promise((resolve) => setAsk({ file, cands, resolve })),
      });
      const parts = [r.packs && t('{n} pack(s) aberto(s)', { n: r.packs }), r.added && t('{n} jogo(s) importado(s)', { n: r.added }), r.dup && t('{n} já existia(m)', { n: r.dup }), r.bios && t('{n} BIOS guardada(s)', { n: r.bios }),
        r.archives && t('{n} ficheiro(s) .7z/.rar dentro do pack não abertos (só .zip)', { n: r.archives }),
        r.corrupt?.length && `${t('{n} corrompido(s), não importado(s)', { n: r.corrupt.length })}: ${r.corrupt.slice(0, 5).join(', ')}${r.corrupt.length > 5 ? '…' : ''}`,
        r.skipped.length && `${t('{n} ignorado(s)', { n: r.skipped.length })}: ${r.skipped.slice(0, 3).join(', ')}${r.skipped.length > 3 ? '…' : ''}`,
        r.full && t('Armazenamento do aparelho cheio: parei a importação.')].filter(Boolean);
      setMsg(parts.join(' · ') || t('Nada para importar.'));
    } catch (e) { setMsg(`${t('Erro ao importar')}: ${e.message || e}`); }
    setBusy(null);
  }
  const answer = (system, all) => { ask?.resolve(system ? { system, all } : null); setAsk(null); };
  const onDrop = (e) => { e.preventDefault(); setDrag(false); doImport(e.dataTransfer.files, sys || undefined); };
  const S = sys ? SYSTEM[sys] : null;
  const del = (r) => { if (confirm(t('Apagar {n} da biblioteca?', { n: r.name }))) removeRom(r.id); };

  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
      style={drag ? { outline: '1px dashed rgb(var(--c))', outlineOffset: 4 } : undefined}>
      <input ref={fileRef} type="file" multiple className="sr-only" onChange={(e) => { doImport(e.target.files, sys || undefined); e.target.value = ''; }} />
      <input ref={dirRef} type="file" multiple webkitdirectory="" directory="" className="sr-only" onChange={(e) => { doImport(e.target.files, sys || undefined); e.target.value = ''; }} />
      {/* galeria do aparelho: no telemóvel abre o seletor de fotos; só imagens */}
      <input ref={coverRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onCoverFile} />
      <input ref={anaRef} type="file" multiple webkitdirectory="" directory="" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; analyze(f); }} />
      <input ref={biosRef} type="file" className="sr-only" onChange={async (e) => { const f = e.target.files[0]; if (f && biosFor.current) { await setBios(biosFor.current, f); setMsg(t('BIOS de {s} guardada.', { s: SYSTEM[biosFor.current].label })); } e.target.value = ''; }} />

      {/* cabeçalho como a Base de Conhecimento */}
      <h3 className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold"><Cpu size={14} />{' '}{t('Biblioteca de jogos')}</h3>
      <p className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('{n} jogos · {s} sistemas', { n: roms.length, s: usedSystems })}</p>
      <p className="text-[10px] mb-3" style={{ color: 'rgb(var(--c) / 0.55)' }}>
        {t('ROMs, packs .zip (com dezenas ou milhares de jogos) e jogos .html teus. Os packs são abertos e cada jogo fica em separado, com o sistema detetado pela extensão e pelas pastas. Tudo fica neste aparelho; o motor de emulação descarrega-se na primeira vez de cada sistema.')}
      </p>
      <div className="grid grid-cols-2 gap-2 mb-3">
        <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center justify-center gap-2 py-2.5 rounded-sm text-[11px] uppercase tracking-wider font-bold rd-card" style={btn}><Upload size={14} /> {t('Ficheiros')}</button>
        <button type="button" onClick={() => dirRef.current?.click()} className="flex items-center justify-center gap-2 py-2.5 rounded-sm text-[11px] uppercase tracking-wider font-bold rd-card" style={btn}><FolderOpen size={14} /> {t('Pasta')}</button>
      </div>
      <button type="button" onClick={() => anaRef.current?.click()} className="w-full flex items-center justify-center gap-2 py-2 mb-3 rounded-sm text-[10px] uppercase tracking-wider rd-card" style={btn}
        title={t('Lê cada .zip da pasta, confere se está íntegro e mostra um relatório. Não importa nem altera nada.')}>
        <SearchCheck size={13} /> {t('Analisar pasta de .zip (sem importar)')}
      </button>
      {busy && (
        <div className="mb-3">
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgb(var(--c) / 0.15)' }}><div className="h-full" style={{ width: `${(busy.done / Math.max(1, busy.total)) * 100}%`, background: 'rgb(var(--c))' }} /></div>
          <p className="text-[10px] mt-1 truncate" style={{ color: 'rgb(var(--c) / 0.7)' }}>{t('A importar {a} de {b}', { a: busy.done, b: busy.total })} · {busy.name}</p>
        </div>
      )}
      {msg && <p className="text-[11px] mb-3" style={{ color: '#ffaa00' }}>{msg}</p>}

      {sortPanel && <SortPanel sort={sort} favOnly={favOnly} favCount={favCount} />}
      <div className="flex items-center gap-2 mb-3">
        <div className="flex-1 flex items-center gap-2 px-2 py-2 rounded-sm" style={btn}>
          <Search size={13} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Procurar jogo…')} className="flex-1 bg-transparent outline-none text-xs" style={{ color: 'rgb(var(--c))' }} />
        </div>
        {[['shelf', LayoutGrid, t('Estante')], ['files', List, t('Ficheiros')]].map(([m, Icon, l]) => (
          <button key={m} type="button" onClick={() => pickMode(m)} aria-pressed={mode === m} title={l} className="flex items-center gap-1 px-2 py-2 rounded-sm text-[10px] uppercase tracking-wider"
            style={{ ...btn, background: mode === m ? 'rgb(var(--c))' : btn.background, color: mode === m ? 'rgb(var(--cb))' : btn.color }}><Icon size={13} /><span className="hidden sm:inline">{l}</span></button>
        ))}
      </div>

      {/* filtro por sistema */}
      <div className="flex gap-1.5 overflow-x-auto pb-2 mb-2" style={{ scrollbarWidth: 'thin' }}>
        <button type="button" onClick={() => { setSys(null); setFavOnly(false); }} className="shrink-0 px-2 py-1 rounded-sm text-[10px] uppercase tracking-wider" style={{ ...btn, background: !sys && !favOnly ? 'rgb(var(--c))' : btn.background, color: !sys && !favOnly ? 'rgb(var(--cb))' : btn.color }}>{t('Todos')} ({roms.length})</button>
        <button type="button" onClick={() => setFavOnly(!favOnly)} aria-pressed={favOnly} className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-sm text-[10px] uppercase tracking-wider"
          style={{ ...btn, background: favOnly ? 'rgb(var(--c))' : btn.background, color: favOnly ? 'rgb(var(--cb))' : btn.color }}><Bookmark size={11} fill={favOnly ? 'currentColor' : 'none'} /> {t('Favoritos')} ({favCount})</button>
        {SYSTEMS.map((x) => (
          <button key={x.id} type="button" onClick={() => setSys(sys === x.id ? null : x.id)} className="shrink-0 px-2 py-1 rounded-sm text-[10px] uppercase tracking-wider"
            style={{ ...btn, opacity: counts[x.id] || sys === x.id ? 1 : 0.55, background: sys === x.id ? 'rgb(var(--c))' : btn.background, color: sys === x.id ? 'rgb(var(--cb))' : btn.color }}>{t(x.label)} ({counts[x.id] || 0})</button>
        ))}
      </div>
      {S && (S.note || S.bios) && (
        <div className="p-3 rounded-sm mb-3 text-[10px] uppercase tracking-wider" style={{ background: '#ffaa0011', border: '1px solid #ffaa0033', color: '#ffaa00bb' }}>
          <p className="flex gap-2"><AlertTriangle size={13} className="shrink-0" /> {[S.note && t(S.note), S.bios && t(S.bios.note)].filter(Boolean).join(' ')}</p>
          {S.bios && (
            <button type="button" onClick={() => { biosFor.current = S.id; biosRef.current?.click(); }} className="mt-2 flex items-center gap-1.5 px-2 py-1 rounded-sm" style={btn}>
              <HardDrive size={12} /> {bios.has(S.id) ? `✓ ${t('Substituir BIOS')}` : t('Importar BIOS')} ({S.bios.file})
            </button>
          )}
        </div>
      )}

      {list.length === 0 && favOnly ? (
        <div className="p-4 rounded-sm mb-4 text-center" style={card} role="status">
          <Bookmark size={22} className="mx-auto mb-2" style={{ color: 'rgb(var(--c) / 0.7)' }} />
          <p className="text-[11px] mb-3 leading-relaxed" style={{ color: 'rgb(var(--c) / 0.8)' }}>
            {favCount ? t('Nenhum favorito com este filtro ou pesquisa.') : t('Ainda não tens jogos favoritos. Clica no ícone de marcador nos jogos que mais gostas para os guardar aqui.')}
          </p>
          <button type="button" onClick={showAll} className="px-3 py-2 rounded-sm text-[10px] uppercase tracking-wider font-bold" style={btn}>{t('Ver todos os jogos')}</button>
        </div>
      ) : list.length === 0 ? (
        <p className="p-3 rounded-sm text-[11px] mb-4" style={{ ...card, color: 'rgb(var(--c) / 0.6)' }}>{needle ? t('Nenhum jogo com esse nome.') : t('Ainda não há jogos. Usa FICHEIROS ou PASTA, ou arrasta ROMs e packs .zip para aqui.')}</p>
      ) : mode === 'shelf' ? (
        <ul className="grid gap-2.5 sm:grid-cols-2 mb-4">
          {vis.map((r, i, arr) => { const on = r.id === selId; return [groupHead(r, i, arr), (
            <li key={r.id} className="relative h-full">
              <FavButton overlay on={favs.has(r.id)} pop={pop.id === r.id ? pop.n : 0} onToggle={(e) => toggleFav(e, r)} />
              <CoverButton has={coverIds.has(r.id)} onPick={(e) => pickCover(e, r)} />
              <button type="button" data-rom-id={r.id} onClick={(e) => tapRom(r, e)} aria-pressed={on} aria-controls={on ? 'rom-preview' : undefined}
                title={on ? t('Toca outra vez para jogar') : t('Toca para ver a demonstração')} className="w-full h-full flex gap-3 p-2.5 rounded-md text-left rd-card"
                style={{ ...card, minHeight: 160, ...(on ? { background: 'linear-gradient(180deg, rgb(var(--c) / 0.14), rgb(var(--cb) / 0.85))', border: '1px solid rgb(var(--c) / 0.9)', boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.4), 0 0 12px rgb(var(--c) / 0.25)' } : {}) }}>
                <RomCover rom={r} hasCover={coverIds.has(r.id)} coverRev={coverRev[r.id] || 0} />
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="self-start max-w-full truncate text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 mb-1 rounded-sm" style={{ background: on ? '#ffb000' : 'rgb(var(--c))', color: 'rgb(var(--cb))' }}>{on ? t('◆ Escolhido') : t(SYSTEM[r.system]?.label || r.system)}</span>
                  <span className="text-sm font-bold leading-snug" title={r.name} style={{ color: 'rgb(var(--c))', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '2.75em' }}>{r.name}</span>
                  <span className="text-[10px] mt-0.5 uppercase tracking-wider truncate" style={{ color: 'rgb(var(--c) / 0.6)' }}>{r.file.split('.').pop()} · {fmtSize(r.size)}</span>
                  <span className="text-[11px] mt-1 leading-snug" style={{ color: 'rgb(var(--c) / 0.75)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '2.75em' }}>{r.plays ? t('Jogado {n} vez(es) · última vez {d}', { n: r.plays, d: fmtDate(r.last) }) : t('Ainda não jogado.')}</span>
                  <span className="mt-auto pt-2 flex items-center gap-1 text-[10px] min-w-0" style={{ color: on ? '#ffb000' : 'rgb(var(--c) / 0.55)' }}><Play size={11} className="shrink-0" /> <span className="truncate">{on ? t('Toca outra vez para jogar') : `${t('Importado {d}', { d: fmtDate(r.added) })} · offline`}</span></span>
                </span>
              </button>
            </li>
          ), i === panelAfter ? preview : null]; })}
        </ul>
      ) : (
        <ul className="grid gap-1.5 mb-4">
          {vis.map((r, i, arr) => { const on = r.id === selId; return [groupHead(r, i, arr), (
            <li key={r.id} className="flex items-center gap-2 p-2.5 rounded-sm" style={on ? { ...card, border: '1px solid rgb(var(--c) / 0.9)', background: 'linear-gradient(180deg, rgb(var(--c) / 0.14), rgb(var(--cb) / 0.85))' } : card}>
              <FileArchive size={15} className="shrink-0" />
              <button type="button" data-rom-id={r.id} onClick={(e) => tapRom(r, e)} aria-pressed={on} aria-controls={on ? 'rom-preview' : undefined} className="flex-1 min-w-0 text-left">
                <span className="block text-xs font-bold truncate" style={{ color: 'rgb(var(--c))' }}>{r.name}</span>
                <span className="block text-[9px] uppercase tracking-wider truncate" style={{ color: 'rgb(var(--c) / 0.55)' }}>{t(SYSTEM[r.system]?.label || r.system)} · {r.file.split('.').pop()} · {fmtSize(r.size)} · {fmtDate(r.added)}{r.plays ? ` · ${t('{n} sessões', { n: r.plays })}` : ''}</span>
              </button>
              <FavButton on={favs.has(r.id)} pop={pop.id === r.id ? pop.n : 0} onToggle={(e) => toggleFav(e, r)} />
              <button type="button" onClick={() => onPlay(r)} aria-label={t('Jogar')} className="p-1.5 rounded-sm" style={btn}><Play size={14} /></button>
              <button type="button" onClick={() => del(r)} aria-label={t('Apagar')} className="p-1.5 rounded-sm" style={{ ...btn, color: '#ff6a4a', borderColor: '#ff6a4a66' }}><Trash2 size={14} /></button>
            </li>
          ), i === panelAfter ? preview : null]; })}
        </ul>
      )}
      {list.length > shown && <button type="button" onClick={() => setShown((n) => n + PAGE)} className="w-full p-2 mb-4 rounded-sm text-[10px] uppercase tracking-wider" style={btn}>{t('Mostrar mais ({n} restantes)', { n: list.length - shown })}</button>}

      {report && <ZipReport rows={report} onClose={() => setReport(null)} onPlay={onPlay} />}
      {favToast && (
        <div role="status" aria-live="polite" className="rom-fav-toast" style={favToast.icon === 'err' ? { color: '#ff6a4a', borderColor: '#ff6a4a99', textTransform: 'none', letterSpacing: '.02em', maxWidth: '92vw' } : undefined}>
          {favToast.icon === 'fav' ? <Bookmark size={12} fill={favToast.on ? 'currentColor' : 'none'} /> : favToast.icon === 'cover' ? <ImageUp size={12} /> : <AlertTriangle size={12} />} {favToast.text}
        </div>
      )}

      {ask && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center p-3" style={{ background: '#000000b3' }} role="dialog" aria-modal="true">
          <div className="w-full max-w-sm p-4 rounded-sm" style={{ background: 'rgb(var(--cd))', border: '1px solid rgb(var(--c) / 0.6)', boxShadow: '0 0 18px rgb(var(--c) / 0.35)' }}>
            <p className="text-xs uppercase tracking-wider font-bold mb-1">{t('Qual é o sistema?')}</p>
            <p className="text-[11px] mb-3 break-all" style={{ color: 'rgb(var(--c) / 0.75)' }}>{ask.file.name}</p>
            <div className="grid gap-2 mb-3">
              {ask.cands.map((c) => (
                <button key={c.id} type="button" onClick={() => answer(c.id, document.getElementById('rom-all')?.checked)} className="p-2 rounded-sm text-left text-xs font-bold" style={btn}>{t(c.label)}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-[10px] mb-3"><input id="rom-all" type="checkbox" defaultChecked /> {t('Usar para os outros ficheiros com esta extensão')}</label>
            <button type="button" onClick={() => answer(null)} className="w-full p-2 rounded-sm text-[10px] uppercase tracking-wider" style={btn}>{t('Ignorar este ficheiro')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
