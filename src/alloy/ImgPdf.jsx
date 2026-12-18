// ALLOY-C — "Imagem para PDF": uma imagem ou um grupo de imagens (PNG/JPG/WEBP) → PDF, tudo no aparelho.
// Visual fixo (tema escuro industrial, âmbar) pedido para este ecrã; o motor está em engine.js (imagesToPdf).
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, AlertTriangle, Image as ImageIcon, Images, UploadCloud, X, Plus, Copy, File, Minimize2, ChevronDown, Zap, FileText, Download, ExternalLink, Share2, Trash2 } from 'lucide-react';
import { useAlloy, getBlob, deleteFile, cancelJob, resetJob, fmtMB, toast } from './alloyStore';
import { imagesToPdf } from './engine';
import { t } from '@/i18n';

const C = { bg: '#101110', card: '#161716', line: '#3A3A3A', dash: '#52524A', amber: '#E5B24C', warm: '#1E1910', tabOn: '#F5F3EC', ink: '#111111', text: '#F0F0EB', muted: '#8F8F88' };
const FONT = "'Courier Prime','IBM Plex Mono','Courier New',ui-monospace,monospace";
const GLOW = '0 0 12px rgba(229,178,76,0.35)';
const HAZARD = `repeating-linear-gradient(-45deg, ${C.amber} 0 7px, #111110 7px 14px)`;
const ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';
const isImg = (f) => /image\/(png|jpeg|webp)/.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name);

function Thumb({ item, onRemove }) {
  return (
    <div className="relative flex flex-col items-center justify-between p-2" style={{ width: 106, height: 106, border: `1px solid ${C.line}`, background: C.card, borderRadius: 2 }}>
      <button type="button" onClick={onRemove} aria-label={`${t('Remover')} ${item.file.name}`} className="absolute top-1 right-1.5 p-0.5" style={{ color: C.amber }}><X size={13} style={{ color: C.amber }} /></button>
      <div className="flex-1 w-full flex items-center justify-center overflow-hidden mt-2.5">
        <img src={item.url} alt="" className="max-h-[66px] max-w-[60px] object-contain" style={{ boxShadow: '0 1px 4px #000a' }} />
      </div>
      <span className="w-full text-center text-[10px] truncate mt-1" style={{ color: C.muted }} title={item.file.name}>{item.file.name}</span>
    </div>
  );
}

function HistoryCard({ f }) {
  const withBlob = async (fn) => { const b = await getBlob(f.id); if (!b) return toast(t('Ficheiro não encontrado.'), true); fn(b); };
  const dl = () => withBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); });
  const open = () => withBlob((b) => { const u = URL.createObjectURL(b); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); });
  const share = () => withBlob(async (b) => { const file = new File([b], f.name, { type: 'application/pdf' }); if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: f.name }); } catch { /* cancelado */ } } else toast(t('Este dispositivo não permite partilhar ficheiros. Usa BAIXAR.'), true); });
  const del = () => { if (confirm(t('Eliminar {f}?', { f: f.name }))) deleteFile(f.id); };
  const n = f.count || 1;
  return (
    <li className="min-w-0 flex items-center gap-3 min-[400px]:gap-4 p-3.5" style={{ border: `1px solid ${C.line}`, background: C.card, borderRadius: 2 }}>
      <div className="shrink-0 w-[52px] h-[52px] flex items-center justify-center" style={{ border: `1px solid ${C.line}`, borderRadius: 2 }}>
        <span className="relative flex items-center justify-center" style={{ color: C.amber }}><FileText size={28} strokeWidth={1.4} style={{ color: C.amber }} /><b className="absolute text-[7px] tracking-tight" style={{ top: 13 }}>PDF</b></span>
      </div>
      <div className="flex-1 min-w-0 leading-snug">
        <p className="text-[14px] font-bold truncate" style={{ color: C.text }}>{f.name}</p>
        <p className="text-[11px] uppercase truncate" style={{ color: C.muted }}>{t('DOCUMENTO')} - {n} {n === 1 ? t('IMAGEM') : t('IMAGENS')} - {fmtMB(f.size)}</p>
        <p className="text-[11px] truncate" style={{ color: C.muted }}>{t('Convertido com sucesso')} - 100%</p>
      </div>
      <div className="shrink-0 flex flex-col items-center gap-1.5">
        <button type="button" onClick={dl} className="flex items-center gap-2 px-3 py-1.5 text-[12px] font-bold" style={{ border: `1px solid ${C.text}`, color: C.text, borderRadius: 2 }}><Download size={14} style={{ color: C.amber }} /> BAIXAR</button>
        <div className="flex gap-2.5" style={{ color: C.amber }}>
          <button type="button" onClick={open} aria-label={t('Abrir')} className="p-0.5"><ExternalLink size={14} style={{ color: C.amber }} /></button>
          <button type="button" onClick={share} aria-label={t('Partilhar')} className="p-0.5"><Share2 size={14} style={{ color: C.amber }} /></button>
          <button type="button" onClick={del} aria-label={t('Eliminar')} className="p-0.5"><Trash2 size={14} style={{ color: C.amber }} /></button>
        </div>
      </div>
    </li>
  );
}

function Select({ value, onChange, options, label }) {
  return (
    <label className="relative flex-1 min-w-0">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full appearance-none bg-transparent px-3.5 py-3.5 pr-10 text-[13px] font-bold uppercase outline-none"
        style={{ border: `1px solid ${C.line}`, background: C.card, color: C.text, borderRadius: 2, fontFamily: FONT }}>
        {options.map(([v, l]) => <option key={v} value={v} style={{ background: C.card }}>{l}</option>)}
      </select>
      <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.amber }} />
    </label>
  );
}

export default function ImgPdf({ onBack }) {
  const { files, job, toast: tst } = useAlloy();
  const [tab, setTab] = useState('group'); // single | group
  const [items, setItems] = useState([]); // { id, file, url }
  const [mode, setMode] = useState('merge'); // merge | single | compressed
  const [page, setPage] = useState('a4');
  const [orient, setOrient] = useState('portrait');
  const [drag, setDrag] = useState(false);
  const pick = useRef(null);
  const itemsRef = useRef(items); itemsRef.current = items;
  useEffect(() => () => itemsRef.current.forEach((i) => URL.revokeObjectURL(i.url)), []); // liberta as miniaturas ao sair

  const add = (list) => {
    const ok = [...(list || [])].filter(isImg);
    if ([...(list || [])].length > ok.length) toast(t('Só imagens PNG, JPG ou WEBP.'), true);
    if (!ok.length) return;
    const mk = (f) => ({ id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 6)}`, file: f, url: URL.createObjectURL(f) });
    setItems((cur) => {
      if (tab === 'single') { cur.forEach((i) => URL.revokeObjectURL(i.url)); return [mk(ok[0])]; }
      return [...cur, ...ok.map(mk)];
    });
  };
  const remove = (id) => setItems((cur) => { const it = cur.find((i) => i.id === id); if (it) URL.revokeObjectURL(it.url); return cur.filter((i) => i.id !== id); });
  const chooseTab = (v) => { setTab(v); if (v === 'single' && items.length > 1) setItems((cur) => { cur.slice(1).forEach((i) => URL.revokeObjectURL(i.url)); return cur.slice(0, 1); }); };
  const busy = job && !job.error && !job.done;
  const start = () => { if (!busy) imagesToPdf(items.map((i) => i.file), { mode, page, orient }); };
  const history = files.filter((f) => f.origin === 'img');
  const card = (on) => (on ? { border: `1px solid ${C.amber}`, background: C.warm, boxShadow: GLOW } : { border: `1px solid ${C.line}`, background: C.card });
  const lbl = 'text-[12px] font-bold uppercase mb-3';

  return (
    <div className="min-h-full px-4 py-6" style={{ background: C.bg, fontFamily: FONT, color: C.text }}>
      <div className="mx-auto" style={{ maxWidth: 780 }}>
        {/* 1. cabeçalho */}
        <div className="flex items-center gap-4 mb-6">
          <button type="button" onClick={onBack} aria-label={t('Voltar')} className="p-1 -ml-1" style={{ color: C.amber }}><ArrowLeft size={22} style={{ color: C.amber }} /></button>
          <div className="min-w-0">
            <h2 className="text-[19px] font-bold leading-tight" style={{ color: C.amber }}>{t('Imagem para PDF')}</h2>
            <p className="text-[11px] uppercase" style={{ color: C.muted }}>ALLOY-C - {t('CONVERSOR DE IMAGENS PARA PDF')}</p>
          </div>
        </div>

        {/* 2. aviso */}
        <p className="flex items-center gap-3 px-3.5 py-3 mb-5 text-[11px] font-bold uppercase leading-relaxed" style={{ border: `1px solid ${C.amber}`, background: C.warm, color: C.amber, borderRadius: 2 }}>
          <AlertTriangle size={15} className="shrink-0" style={{ color: C.amber }} /> <span>{t('SISTEMA OPERACIONAL - CONVERSOR DE IMAGEM OU GRUPO DE IMAGENS PARA PDF.')}</span>
        </p>

        {/* 3. abas */}
        <div className="grid grid-cols-2 gap-2.5 mb-6">
          {[['single', ImageIcon, t('IMAGEM ÚNICA')], ['group', Images, t('GRUPO DE IMAGENS')]].map(([v, Icon, l]) => (
            <button key={v} type="button" onClick={() => chooseTab(v)} aria-pressed={tab === v} className="flex items-center justify-center gap-2.5 py-3.5 text-[13px] font-bold uppercase"
              style={tab === v ? { background: C.tabOn, color: C.ink, border: `1px solid ${C.amber}`, boxShadow: GLOW, borderRadius: 2 } : { background: C.card, color: C.muted, border: `1px solid ${C.line}`, borderRadius: 2 }}>
              <Icon size={17} style={{ color: tab === v ? C.ink : C.muted }} /> {l}
            </button>
          ))}
        </div>

        {/* 4. upload */}
        <p className={lbl} style={{ color: C.text }}>{t('SELECIONE AS IMAGENS OU ARRASTE OS FICHEIROS')}</p>
        <div className="p-4 mb-6" style={{ border: `1px dashed ${C.dash}`, borderRadius: 3 }}>
          <button type="button" onClick={() => pick.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
            className="w-full flex flex-col items-center justify-center gap-3 py-9 mb-4" style={{ border: `1px dashed ${drag ? C.amber : C.dash}`, background: drag ? C.warm : 'transparent', borderRadius: 3, color: C.amber }}>
            <UploadCloud size={24} strokeWidth={1.5} style={{ color: C.amber }} />
            <span className="text-[11px] uppercase">{t('ARRASTE E SOLTE (.PNG, .JPG, .WEBP) OU CLIQUE')}</span>
          </button>
          <input ref={pick} type="file" accept={ACCEPT} multiple={tab === 'group'} className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          <div className="flex flex-wrap gap-3">
            {items.map((it) => <Thumb key={it.id} item={it} onRemove={() => remove(it.id)} />)}
            {(tab === 'group' || !items.length) && (
              <button type="button" onClick={() => pick.current?.click()} className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase"
                style={{ width: 106, height: 106, border: `1px dashed ${C.dash}`, color: C.muted, borderRadius: 2 }}><Plus size={12} style={{ color: C.muted }} /> {t('ADICIONAR')}</button>
            )}
          </div>
        </div>

        {/* 5. modo de saída */}
        <p className={lbl} style={{ color: C.text }}>{t('MODO DE SAÍDA')}</p>
        <div className="grid grid-cols-3 gap-2.5 mb-4">
          {[['merge', Copy, t('JUNTAR PDF'), t('GRUPO EM 1 PDF')], ['single', File, t('INDIVIDUAL'), t('1 PDF POR IMAGEM')], ['compressed', Minimize2, t('COMPRIMIDO'), t('TAMANHO REDUZIDO')]].map(([v, Icon, a, b]) => (
            <button key={v} type="button" onClick={() => setMode(v)} aria-pressed={mode === v} className="flex flex-col items-center justify-center gap-1.5 px-1.5 py-5 text-center" style={{ ...card(mode === v), borderRadius: 2 }}>
              <Icon size={22} strokeWidth={1.5} style={{ color: mode === v ? C.amber : C.text }} />
              <span className="text-[12px] min-[400px]:text-[13px] font-bold uppercase mt-1" style={{ color: mode === v ? C.amber : C.text }}>{a}</span>
              <span className="text-[9px] min-[400px]:text-[10px] uppercase" style={{ color: mode === v ? '#B89148' : C.muted }}>{b}</span>
            </button>
          ))}
        </div>

        {/* 6. selects */}
        <div className="flex gap-2.5 mb-5">
          <Select label={t('Tamanho da página')} value={page} onChange={setPage} options={[['a4', t('A4 PADRÃO')], ['letter', t('CARTA (LETTER)')], ['fit', t('TAMANHO DA IMAGEM')]]} />
          <Select label={t('Orientação')} value={orient} onChange={setOrient} options={[['portrait', t('VERTICAL')], ['landscape', t('HORIZONTAL')], ['auto', t('AUTOMÁTICA')]]} />
        </div>

        {/* 7. converter (com progresso) */}
        {job?.error ? (
          <div className="p-3 mb-2 text-[11px]" style={{ border: '1px solid #ef4444', background: '#ef444418', color: '#fca5a5', borderRadius: 2 }} role="alert">
            <p className="mb-2">⚠ {job.error}</p>
            <button type="button" onClick={resetJob} className="px-3 py-1.5 uppercase font-bold" style={{ border: `1px solid ${C.amber}`, color: C.amber, borderRadius: 2 }}>{t('Fechar')}</button>
          </div>
        ) : (
          <div className="relative h-[60px] overflow-hidden" style={{ border: `1px solid ${C.amber}`, background: C.warm, borderRadius: 2, boxShadow: busy ? GLOW : 'none' }}>
            {busy && <div className="absolute inset-y-0 left-0" style={{ width: `${job.pct}%`, background: 'linear-gradient(90deg,#b8862f,#f0c766)', transition: 'width .3s' }} />}
            <span className="absolute inset-y-0 left-0 w-[20px]" style={{ background: HAZARD }} />
            <span className="absolute inset-y-0 right-0 w-[20px]" style={{ background: HAZARD }} />
            {busy ? (
              <div className="absolute inset-0 flex items-center gap-2 pl-8 pr-7" style={{ color: job.pct > 50 ? '#1a1406' : C.amber }}>
                <Zap size={16} className="shrink-0" style={{ color: job.pct > 50 ? '#1a1406' : C.amber }} /><span className="flex-1 truncate text-[13px] font-bold uppercase">{job.phase} {Math.round(job.pct)}%</span>
                <button type="button" onClick={cancelJob} className="shrink-0 px-2.5 py-1 text-[11px] uppercase" style={{ border: `1px solid ${C.amber}`, color: C.amber, background: '#111110cc', borderRadius: 2 }}><X size={12} className="inline" style={{ color: C.amber }} /> {t('Cancelar')}</button>
              </div>
            ) : (
              <button type="button" onClick={start} className="absolute inset-0 flex items-center justify-center gap-3 text-[16px] min-[400px]:text-[18px] font-bold uppercase tracking-wide" style={{ color: C.amber }}>
                <Zap size={18} style={{ color: C.amber }} /> {t('CONVERTER PARA PDF')} <Zap size={18} style={{ color: C.amber }} />
              </button>
            )}
          </div>
        )}
        {tst && <p role="status" className="mt-2 text-[11px]" style={{ color: tst.err ? '#ef4444' : C.amber }}>{tst.text}</p>}

        {/* 8. histórico */}
        <h3 className="mt-9 mb-4 text-[15px] font-bold uppercase" style={{ color: C.amber }}>{t('HISTÓRICO DE CONVERSÕES')} ({history.length})</h3>
        {history.length
          ? <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5">{history.map((f) => <HistoryCard key={f.id} f={f} />)}</ul>
          : <p className="p-3.5 text-[11px]" style={{ border: `1px solid ${C.line}`, background: C.card, color: C.muted, borderRadius: 2 }}>{t('Ainda não há PDF criados a partir de imagens.')}</p>}
      </div>
    </div>
  );
}
