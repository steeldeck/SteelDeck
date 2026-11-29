// Biblioteca de sistemas e ROMs: grelha com contagens, pesquisa, IMPORT GAME (ficheiros, pasta, arrastar e largar),
// escolha manual do sistema quando a extensão é ambígua (.zip MAME/Neo Geo, .bin Mega Drive) e BIOS por sistema.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, FolderOpen, Search, Play, Trash2, Cpu, ArrowLeft, AlertTriangle, HardDrive } from 'lucide-react';
import { SYSTEMS, SYSTEM } from './systems';
import { listRoms, importFiles, removeRom, onLibraryChange, setBios, biosStatus } from './library';
import { t } from '@/i18n';

const btn = { background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.3)', color: 'rgb(var(--c))' };
const card = { background: 'linear-gradient(180deg, rgb(var(--cd) / 0.55), rgb(var(--cb) / 0.85))', border: '1px solid rgb(var(--c) / 0.3)', boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.4)' };
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const PAGE = 150;

// pedido de importação vindo do menu ≡ (abre logo o seletor de ficheiros)
export const IMPORT_EVT = 'steeldeck:rom-import';

export default function RomLibrary({ onPlay }) {
  const [roms, setRoms] = useState([]);
  const [bios, setBiosSet] = useState(new Set());
  const [sys, setSys] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null); // { done, total, name }
  const [msg, setMsg] = useState('');
  const [ask, setAsk] = useState(null);   // { file, cands, resolve }
  const [shown, setShown] = useState(PAGE);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(null); const dirRef = useRef(null); const biosRef = useRef(null); const biosFor = useRef(null);

  const reload = () => { listRoms().then(setRoms).catch(() => setMsg(t('Não foi possível abrir a biblioteca neste browser.'))); biosStatus().then(setBiosSet).catch(() => {}); };
  useEffect(() => { reload(); return onLibraryChange(reload); }, []);
  useEffect(() => {
    const open = () => fileRef.current?.click();
    window.addEventListener(IMPORT_EVT, open);
    return () => window.removeEventListener(IMPORT_EVT, open);
  }, []);
  useEffect(() => setShown(PAGE), [sys, q]);

  const counts = useMemo(() => { const c = {}; roms.forEach((r) => { c[r.system] = (c[r.system] || 0) + 1; }); return c; }, [roms]);
  const needle = q.trim().toLowerCase();
  const list = useMemo(() => roms.filter((r) => (!sys || r.system === sys) && (!needle || r.name.toLowerCase().includes(needle)))
    .sort((a, b) => (b.last || 0) - (a.last || 0) || a.name.localeCompare(b.name)), [roms, sys, needle]);
  const systems = SYSTEMS.filter((s) => !needle || s.label.toLowerCase().includes(needle) || roms.some((r) => r.system === s.id && r.name.toLowerCase().includes(needle)));

  async function doImport(files, forceSystem) {
    if (!files?.length) return;
    setMsg(''); setBusy({ done: 0, total: files.length, name: '' });
    try {
      const r = await importFiles(files, {
        forceSystem,
        onProgress: (p) => setBusy(p),
        chooseSystem: (file, cands) => new Promise((resolve) => setAsk({ file, cands, resolve })),
      });
      const parts = [r.added && t('{n} jogo(s) importado(s)', { n: r.added }), r.dup && t('{n} já existia(m)', { n: r.dup }), r.bios && t('{n} BIOS guardada(s)', { n: r.bios }),
        r.skipped.length && `${t('{n} ignorado(s)', { n: r.skipped.length })}: ${r.skipped.slice(0, 3).join(', ')}${r.skipped.length > 3 ? '…' : ''}`].filter(Boolean);
      setMsg(parts.join(' · ') || t('Nada para importar.'));
    } catch (e) { setMsg(`${t('Erro ao importar')}: ${e.message || e}`); }
    setBusy(null);
  }
  const answer = (system, all) => { ask?.resolve(system ? { system, all } : null); setAsk(null); };
  const onDrop = (e) => { e.preventDefault(); setDrag(false); doImport(e.dataTransfer.files, sys || undefined); };
  const S = sys ? SYSTEM[sys] : null;

  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
      <input ref={fileRef} type="file" multiple className="sr-only" onChange={(e) => { doImport(e.target.files, sys || undefined); e.target.value = ''; }} />
      <input ref={dirRef} type="file" multiple webkitdirectory="" directory="" className="sr-only" onChange={(e) => { doImport(e.target.files, sys || undefined); e.target.value = ''; }} />
      <input ref={biosRef} type="file" className="sr-only" onChange={async (e) => { const f = e.target.files[0]; if (f && biosFor.current) { await setBios(biosFor.current, f); setMsg(t('BIOS de {s} guardada.', { s: SYSTEM[biosFor.current].label })); } e.target.value = ''; }} />

      <div className="flex items-center gap-2 mb-2">
        {S ? (
          <button type="button" onClick={() => setSys(null)} className="flex items-center gap-1.5 text-xs uppercase tracking-wider font-bold flex-1 text-left"><ArrowLeft size={14} /> {t(S.label)} ({counts[sys] || 0})</button>
        ) : (
          <h3 className="flex-1 flex items-center gap-2 text-xs uppercase tracking-wider font-bold"><Cpu size={14} />{' '}{t('Sistemas')} ({SYSTEMS.length}) · {roms.length} {t('jogos')}</h3>
        )}
        <button type="button" onClick={() => dirRef.current?.click()} className="flex items-center gap-1.5 px-2 py-1.5 rounded-sm text-[10px] uppercase tracking-wider rd-card" style={btn}><FolderOpen size={13} /> {t('Pasta')}</button>
      </div>
      <p className="text-[10px] mb-3" style={{ color: 'rgb(var(--c) / 0.55)' }}>
        {t('As ROMs ficam só neste aparelho (IndexedDB). O sistema é detetado pela extensão; .zip e .bin perguntam qual é. O motor de emulação (EmulatorJS, núcleos libretro) descarrega-se da internet na primeira vez que abres cada sistema.')}
      </p>

      <div className="flex items-center gap-2 mb-3 px-2 py-1.5 rounded-sm" style={btn}>
        <Search size={13} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Pesquisar jogo ou sistema…')} className="flex-1 bg-transparent outline-none text-xs" style={{ color: 'rgb(var(--c))' }} />
      </div>

      {/* IMPORT GAME */}
      <button type="button" onClick={() => fileRef.current?.click()} className="w-full flex flex-col items-center gap-1 py-4 mb-3 rounded-md rd-card"
        style={{ ...card, border: `1px ${drag ? 'solid' : 'dashed'} rgb(var(--c) / ${drag ? 1 : 0.5})`, boxShadow: drag ? '0 0 18px rgb(var(--c) / 0.4)' : card.boxShadow }}>
        <span className="flex items-center gap-2 text-sm font-bold tracking-widest" style={{ color: 'rgb(var(--c))', textShadow: '0 0 8px rgb(var(--c) / 0.5)' }}><Upload size={18} /> IMPORT GAME</span>
        <span className="text-[10px] uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.6)' }}>{S ? t('Adicionar a {s}', { s: S.label }) : t('Upload / Add ROM · arrasta ficheiros para aqui')}</span>
      </button>
      {busy && (
        <div className="mb-3">
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgb(var(--c) / 0.15)' }}><div className="h-full" style={{ width: `${(busy.done / Math.max(1, busy.total)) * 100}%`, background: 'rgb(var(--c))' }} /></div>
          <p className="text-[10px] mt-1" style={{ color: 'rgb(var(--c) / 0.7)' }}>{t('A importar {a} de {b}', { a: busy.done, b: busy.total })} {busy.name}</p>
        </div>
      )}
      {msg && <p className="text-[11px] mb-3" style={{ color: '#ffaa00' }}>{msg}</p>}

      {!S ? (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 mb-4">
          {systems.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setSys(s.id)} className="w-full h-full p-3 rounded-sm text-center rd-card" style={card}>
                <span className="block text-xs sm:text-sm font-bold uppercase tracking-wider" style={{ color: 'rgb(var(--c))' }}>{t(s.label)} ({counts[s.id] || 0})</span>
                <span className="block text-[9px] mt-1 uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.55)' }}>{s.exts.map((x) => `.${x}`).join(' ')}</span>
                {s.bios && <span className="block text-[9px] mt-1" style={{ color: bios.has(s.id) ? 'rgb(var(--c) / 0.7)' : s.bios.required ? '#ff8a4a' : 'rgb(var(--c) / 0.5)' }}>{bios.has(s.id) ? `✓ BIOS ${s.bios.file}` : `${s.bios.required ? '⚠ ' : ''}BIOS ${s.bios.file}${s.bios.required ? '' : ` (${t('opcional')})`}`}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {(S.note || S.bios) && (
            <div className="p-3 rounded-sm mb-3 text-[10px] uppercase tracking-wider" style={{ background: '#ffaa0011', border: '1px solid #ffaa0033', color: '#ffaa00bb' }}>
              <p className="flex gap-2"><AlertTriangle size={13} className="shrink-0" /> {[S.note && t(S.note), S.bios && t(S.bios.note)].filter(Boolean).join(' ')}</p>
              {S.bios && (
                <button type="button" onClick={() => { biosFor.current = S.id; biosRef.current?.click(); }} className="mt-2 flex items-center gap-1.5 px-2 py-1 rounded-sm" style={btn}>
                  <HardDrive size={12} /> {bios.has(S.id) ? t('Substituir BIOS') : t('Importar BIOS')} ({S.bios.file})
                </button>
              )}
            </div>
          )}
          {list.length === 0 ? (
            <p className="p-3 rounded-sm text-[11px] mb-4" style={{ ...card, color: 'rgb(var(--c) / 0.6)' }}>{needle ? t('Nenhum jogo com esse nome.') : t('Ainda não há jogos deste sistema. Usa IMPORT GAME ou arrasta os ficheiros para aqui.')}</p>
          ) : (
            <ul className="grid gap-1.5 mb-4">
              {list.slice(0, shown).map((r) => (
                <li key={r.id} className="flex items-center gap-2 p-2 rounded-sm" style={card}>
                  <button type="button" onClick={() => onPlay(r)} className="flex-1 min-w-0 text-left">
                    <span className="block text-xs font-bold truncate" style={{ color: 'rgb(var(--c))' }}>{r.name}</span>
                    <span className="block text-[9px] uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.55)' }}>{r.file} · {fmtSize(r.size)}{r.plays ? ` · ${t('{n} sessões', { n: r.plays })}` : ''}</span>
                  </button>
                  <button type="button" onClick={() => onPlay(r)} aria-label={t('Jogar')} className="p-2 rounded-sm" style={btn}><Play size={14} /></button>
                  <button type="button" onClick={() => { if (confirm(t('Apagar {n} da biblioteca?', { n: r.name }))) removeRom(r.id); }} aria-label={t('Apagar')} className="p-2 rounded-sm" style={btn}><Trash2 size={14} /></button>
                </li>
              ))}
              {list.length > shown && <li><button type="button" onClick={() => setShown((n) => n + PAGE)} className="w-full p-2 rounded-sm text-[10px] uppercase tracking-wider" style={btn}>{t('Mostrar mais ({n} restantes)', { n: list.length - shown })}</button></li>}
            </ul>
          )}
        </>
      )}
      {!S && needle && list.length > 0 && (
        <ul className="grid gap-1.5 mb-4">
          {list.slice(0, 30).map((r) => (
            <li key={r.id}><button type="button" onClick={() => onPlay(r)} className="w-full flex items-center gap-2 p-2 rounded-sm text-left" style={card}>
              <Play size={13} /><span className="flex-1 truncate text-xs">{r.name}</span><span className="text-[9px] uppercase" style={{ color: 'rgb(var(--c) / 0.55)' }}>{SYSTEM[r.system]?.label}</span>
            </button></li>
          ))}
        </ul>
      )}

      {ask && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center p-3" style={{ background: '#000000b3' }} role="dialog" aria-modal="true">
          <div className="w-full max-w-sm p-4 rounded-sm" style={{ background: 'rgb(var(--cd))', border: '1px solid rgb(var(--c) / 0.6)', boxShadow: '0 0 18px rgb(var(--c) / 0.35)' }}>
            <p className="text-xs uppercase tracking-wider font-bold mb-1">{t('Qual é o sistema?')}</p>
            <p className="text-[11px] mb-3 break-all" style={{ color: 'rgb(var(--c) / 0.75)' }}>{ask.file.name}</p>
            <div className="grid gap-2 mb-3">
              {ask.cands.map((c) => (
                <button key={c.id} type="button" onClick={() => answer(c.id, document.getElementById('rom-all')?.checked)} className="p-2 rounded-sm text-left text-xs font-bold" style={btn}>{c.label}</button>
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
