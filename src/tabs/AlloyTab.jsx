// ALLOY-C — Conversor PDF • MP3 • MP4 (motor em src/alloy/engine.js, estado em src/alloy/alloyStore.js)
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, AlertTriangle, Link2, FolderOpen, Clipboard, FileText, Music, Play, ChevronDown, Zap, X, Download, ExternalLink, Share2, Trash2, CassetteTape as Cassette, RotateCcw } from 'lucide-react';
import { useAlloy, loadFiles, getBlob, deleteFile, cancelJob, resetJob, onAlloyRequest, fmtMB, toast } from '@/alloy/alloyStore';
import { convert, extractAudio, pdfStudio } from '@/alloy/engine';
import { useCooldown, syncCooldown, fmtLeft } from '@/alloy/cooldown';
import { serverFor } from '@/alloy/backend';
import { t } from '@/i18n';
import { useNavigate } from 'react-router-dom';
import { importFile, requestOpen } from '@/lib/kb';
import { BookOpen } from 'lucide-react';

const GOLD = '#D4AF37'; const GOLD2 = '#C89B3C';
const card = { background: 'rgb(var(--cd) / 0.55)', border: '1px solid rgb(var(--c) / 0.18)' };
const PROFILES = {
  pdf: [['pdf-a4', 'A4 PADRÃO'], ['pdf-ebook', 'E-BOOK / LEITURA OFFLINE (COMPACTO)']],
  mp3: [['mp3-320', '320 kbps - ÁUDIO ALTA DEFINIÇÃO'], ['mp3-192', '192 kbps - EQUILIBRADO'], ['mp3-128', '128 kbps - LEVE']],
  mp4: [['mp4-1080', '1080p - FULL HD'], ['mp4-720', '720p - HD'], ['mp4-480', '480p - COMPACTO']],
};
const ACCEPT = { pdf: '.pdf,image/jpeg,image/png,image/webp', mp3: 'video/*,audio/*,.mkv,.mov', mp4: 'video/mp4,video/quicktime,video/webm,.mov' };
const hazard = `repeating-linear-gradient(135deg, ${GOLD} 0 6px, #141414 6px 12px)`;

function ConvertBar({ onStart, wait = 0, fmt = '' }) {
  const { job } = useAlloy();
  const busy = job && !job.error;
  if (job?.error) {
    return (
      <div className="rounded-md p-3 text-[11px]" style={{ border: '1px solid #ef4444', background: '#ef444418', color: '#fca5a5' }} role="alert">
        <p className="mb-2">⚠ {job.error}</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => { resetJob(); onStart(); }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm uppercase tracking-wider font-bold" style={{ border: `1px solid ${GOLD}`, color: GOLD }}><RotateCcw size={12} /> {t('Tentar novamente')}</button>
          <button type="button" onClick={resetJob} className="px-3 py-1.5 rounded-sm uppercase tracking-wider" style={{ border: '1px solid #ffffff33', color: '#ddd' }}>{t('Fechar')}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="relative h-14 rounded-md overflow-hidden" style={{ border: `1.5px solid ${GOLD}`, background: '#2a2110', boxShadow: busy ? `0 0 14px ${GOLD}55` : 'none' }}>
      {busy && <div className="absolute inset-y-0 left-0" style={{ width: `${job.pct}%`, background: `linear-gradient(90deg, ${GOLD2}, #f5d76e)`, transition: 'width .3s ease-out', boxShadow: `0 0 12px ${GOLD}` }} />}
      <span className="absolute inset-y-0 left-0 w-4" style={{ background: hazard }} />
      <span className="absolute inset-y-0 right-0 w-4" style={{ background: hazard }} />
      {busy ? (
        <div className="absolute inset-0 flex items-center gap-2 pl-7 pr-6">
          <div className="flex-1 min-w-0" style={{ color: job.pct > 45 ? '#1a1406' : GOLD }}>
            <p className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[13px] truncate"><Zap size={14} className="shrink-0" /> {job.done ? `${t('Concluído')} • 100%` : `${job.phase} ${Math.round(job.pct)}%`}</p>
            {job.detail && <p className="text-[10px] truncate opacity-80">{job.detail}</p>}
          </div>
          {!job.done && <button type="button" onClick={cancelJob} className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-sm text-[11px] uppercase tracking-wider" style={{ border: `1px solid ${GOLD}`, color: GOLD, background: '#141414cc' }}><X size={12} /> {t('Cancelar')}</button>}
        </div>
      ) : (
        wait > 0 ? (
          <button type="button" disabled className="absolute inset-0 flex flex-col items-center justify-center font-bold uppercase tracking-widest cursor-not-allowed" style={{ color: GOLD, opacity: 0.6 }}>
            <span className="text-[13px]">⏱ {t('Próximo {f} em {t}', { f: fmt.toUpperCase(), t: fmtLeft(wait) })}</span>
            <span className="text-[9px] font-normal tracking-wider opacity-80">{t('PDF e ficheiros do aparelho continuam livres')}</span>
          </button>
        ) : (
          <button type="button" onClick={onStart} className="absolute inset-0 flex items-center justify-center gap-3 font-bold uppercase tracking-widest text-base" style={{ color: GOLD }}>
            <Zap size={18} /> {t('Converter agora')} <Zap size={18} />
          </button>
        )
      )}
    </div>
  );
}

function HistoryItem({ f }) {
  const go = useNavigate();
  const Icon = f.kind === 'pdf' ? FileText : f.kind === 'mp3' ? Cassette : Play;
  const type = { pdf: t('Documento'), mp3: t('Áudio HQ'), mp4: t('Vídeo HD') }[f.kind];
  const withBlob = async (fn) => { const b = await getBlob(f.id); if (!b) return toast(t('Ficheiro não encontrado.'), true); fn(b); };
  const dl = () => withBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); });
  const open = () => withBlob((b) => { const u = URL.createObjectURL(b); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); });
  const share = () => withBlob(async (b) => { const file = new File([b], f.name, { type: b.type }); if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: f.name }); } catch { /* cancelado */ } } else { toast(t('Este dispositivo não permite partilhar ficheiros. Usa BAIXAR.'), true); } });
  // PDF: abre no leitor da app (importa para a estante do Manual, uma só vez)
  const read = () => withBlob(async (b) => {
    const r = await importFile(new File([b], f.name, { type: 'application/pdf', lastModified: f.date }));
    if (!r.doc) return toast(t('Não foi possível abrir no leitor.'), true);
    requestOpen(r.doc.id); go('/manual');
  });
  const del = () => { if (confirm(t('Eliminar {f}?', { f: f.name }))) deleteFile(f.id); };
  const mini = 'p-1.5 rounded-sm opacity-70 hover:opacity-100';
  return (
    <li className="flex items-center gap-3 p-3 rounded-md" style={card}>
      <div className="shrink-0 w-12 h-12 rounded-md flex items-center justify-center" style={{ border: '1px solid rgb(var(--c) / 0.25)', background: f.kind === 'mp4' ? 'linear-gradient(160deg,#2b3a44,#0d1418)' : 'rgb(var(--cb))' }}>
        <Icon size={22} style={{ color: f.kind === 'mp4' ? '#fff' : 'rgb(var(--c))' }} />
      </div>
      <div className="flex-1 min-w-0 text-[11px] leading-snug">
        <p className="text-[13px] truncate" style={{ color: 'rgb(var(--c))' }}>{f.name}</p>
        <p className="uppercase tracking-wider truncate opacity-75">{type} • {f.kind.toUpperCase()} • {fmtMB(f.size)}</p>
        <p className="truncate opacity-60">{t('Convertido com sucesso')} • 100%{f.meta ? ` • ${f.meta}` : ''}</p>
      </div>
      <div className="shrink-0 flex flex-col items-end gap-1">
        <button type="button" onClick={dl} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm text-[11px] uppercase tracking-wider" style={{ border: '1px solid rgb(var(--c) / 0.8)', color: 'rgb(var(--c))' }}><Download size={13} /> {t('Baixar')}</button>
        <div className="flex">
          {f.kind === 'pdf' && <button type="button" onClick={read} className={mini} aria-label={t('Abrir no leitor')} title={t('Abrir no leitor')}><BookOpen size={13} /></button>}
          <button type="button" onClick={open} className={mini} aria-label={t('Abrir')}><ExternalLink size={13} /></button>
          <button type="button" onClick={share} className={mini} aria-label={t('Partilhar')}><Share2 size={13} /></button>
          <button type="button" onClick={del} className={mini} aria-label={t('Eliminar')}><Trash2 size={13} /></button>
        </div>
      </div>
    </li>
  );
}

function StudioModal({ files, onClose }) {
  const [compress, setCompress] = useState(false);
  const single = files.length === 1 && /\.pdf$/i.test(files[0].name);
  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center p-4" style={{ background: '#000000b3' }} onClick={onClose} role="dialog" aria-modal="true">
      <div className="w-full max-w-sm p-4 rounded-md text-[11px]" style={{ background: '#141414', border: `1px solid ${GOLD}`, color: '#e8e2d4' }} onClick={(e) => e.stopPropagation()}>
        <p className="text-xs uppercase tracking-wider font-bold mb-2" style={{ color: GOLD }}>{t('Estúdio PDF')}</p>
        <ol className="mb-3 max-h-40 overflow-auto list-decimal pl-4 opacity-80">{files.map((f) => <li key={f.name + f.size} className="truncate">{f.name} • {fmtMB(f.size)}</li>)}</ol>
        <p className="mb-3">{single ? t('1 PDF: vai ser comprimido para ocupar menos espaço.') : t('Junta tudo por esta ordem num único PDF.')}</p>
        {!single && <label className="flex items-center gap-2 mb-3"><input type="checkbox" checked={compress} onChange={(e) => setCompress(e.target.checked)} style={{ accentColor: GOLD }} /> {t('Comprimir o resultado')}</label>}
        <div className="flex gap-2">
          <button type="button" onClick={() => { pdfStudio(files, compress); onClose(); }} className="flex-1 py-2 rounded-sm uppercase tracking-wider font-bold" style={{ background: GOLD, color: '#141414' }}>{single ? t('Comprimir') : t('Juntar')}</button>
          <button type="button" onClick={onClose} className="flex-1 py-2 rounded-sm uppercase tracking-wider" style={{ border: '1px solid #ffffff33' }}>{t('Cancelar')}</button>
        </div>
      </div>
    </div>
  );
}

export default function AlloyTab() {
  const { files, toast: tst } = useAlloy();
  const [mode, setMode] = useState('link');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState(null);
  const [format, setFormat] = useState('mp3');
  const [profile, setProfile] = useState('mp3-320');
  const [studio, setStudio] = useState(null);
  const fileRef = useRef(null); const videoRef = useRef(null); const studioRef = useRef(null);
  useEffect(() => { loadFiles(); }, []);
  useEffect(() => onAlloyRequest((w) => { if (w === 'extract') videoRef.current?.click(); if (w === 'studio') studioRef.current?.click(); }), []);
  const pickFormat = (f) => { setFormat(f); setProfile(PROFILES[f][0][0]); };
  const paste = async () => { try { setUrl((await navigator.clipboard.readText()).trim()); } catch { toast(t('Não foi possível colar. Cola com toque longo no campo.'), true); } };
  const left = useCooldown(format);
  const wait = mode === 'link' && format !== 'pdf' ? left : 0; // só conversões MP3/MP4 por link usam o servidor
  useEffect(() => { serverFor('mp3').then(syncCooldown); }, []);
  const start = () => { if (!wait) convert(mode === 'link' ? { url } : { file }, format, profile); };

  const srcBtn = (id, Icon, label) => (
    <button type="button" onClick={() => { setMode(id); if (id === 'file') fileRef.current?.click(); }} className="flex-1 flex items-center justify-center gap-2 py-3 rounded-md text-[12px] uppercase tracking-wider"
      style={mode === id ? { background: '#F2EFE9', color: '#141414', border: '1px solid #F2EFE9' } : { border: '1px solid #ffffff33', color: 'rgb(var(--c))' }}><Icon size={15} /> {label}</button>
  );
  const fmtCard = (id, Icon, label, sub) => (
    <button type="button" onClick={() => pickFormat(id)} aria-pressed={format === id} className="flex-1 flex flex-col items-center gap-1 py-3 rounded-md"
      style={format === id ? { border: `1.5px solid ${GOLD}`, background: '#2a2110', color: GOLD, boxShadow: `0 0 12px ${GOLD}55` } : { ...card, color: 'rgb(var(--c))' }}>
      <span className="flex items-center gap-1.5 text-lg font-bold"><Icon size={18} /> {label}</span>
      <span className="text-[10px] uppercase tracking-wider opacity-80">{sub}</span>
    </button>
  );

  return (
    <div className="p-3 max-w-3xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <ArrowLeftRight size={24} style={{ color: 'rgb(var(--c))' }} />
        <div><h2 className="text-lg font-bold" style={{ color: 'rgb(var(--c))' }}>Alloy-C</h2><p className="text-[11px] uppercase tracking-wider opacity-70">{t('Conversor PDF • MP3 • MP4')}</p></div>
      </div>
      <p className="flex gap-2 p-3 mb-4 rounded-md text-[11px] uppercase tracking-wide leading-relaxed" style={{ background: '#d4af3714', border: `1px solid ${GOLD2}88`, color: GOLD }}>
        <AlertTriangle size={14} className="shrink-0 mt-0.5" /> <span>{t('Sistema operacional - conversor multimédia compatível com PDF, MP3 e MP4.')}</span>
      </p>
      <div className="flex gap-2 mb-4">{srcBtn('link', Link2, t('Conversor de link'))}{srcBtn('file', FolderOpen, t('Carregar ficheiro'))}</div>
      <input ref={fileRef} type="file" accept={ACCEPT[format]} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setMode('file'); } e.target.value = ''; }} />
      <input ref={videoRef} type="file" accept="video/*,.mkv,.mov,.mp4,.webm" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) extractAudio(f); }} />
      <input ref={studioRef} type="file" multiple accept=".pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) setStudio(fs); }} />

      <p className="text-[11px] uppercase tracking-wider mb-1.5">{t('Insira o link do vídeo / áudio ou carregue o ficheiro')}</p>
      <div className="flex items-center gap-2 px-3 py-2.5 mb-4 rounded-md" style={{ border: '1px solid #ffffff33', background: 'rgb(var(--cb))' }}>
        {mode === 'link' ? (
          <>
            <input value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && start()} placeholder="https://exemplo.pt/ficheiro.mp4" inputMode="url" className="flex-1 min-w-0 bg-transparent outline-none text-[13px]" style={{ color: 'rgb(var(--c))' }} aria-label={t('Link')} />
            <button type="button" onClick={paste} aria-label={t('Colar')} className="shrink-0 p-1"><Clipboard size={16} /></button>
          </>
        ) : (
          <button type="button" onClick={() => fileRef.current?.click()} className="flex-1 min-w-0 text-left text-[13px] truncate" style={{ color: 'rgb(var(--c))' }}>{file ? `${file.name} • ${fmtMB(file.size)}` : t('Toca para escolher um ficheiro…')}</button>
        )}
      </div>

      <p className="text-[11px] uppercase tracking-wider mb-1.5">{t('Formato selector')}</p>
      <div className="flex gap-2 mb-3">{fmtCard('pdf', FileText, 'PDF', t('Documento'))}{fmtCard('mp3', Music, 'MP3', t('Áudio HQ'))}{fmtCard('mp4', Play, 'MP4', t('Vídeo HD'))}</div>
      <div className="relative mb-4">
        <select value={profile} onChange={(e) => setProfile(e.target.value)} className="w-full appearance-none px-3 py-3 pr-9 rounded-md text-[12px] uppercase tracking-wide" style={{ ...card, color: 'rgb(var(--c))', background: 'rgb(var(--cb))' }}>
          {PROFILES[format].map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
        </select>
        <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      </div>
      <ConvertBar onStart={start} wait={wait} fmt={format} />
      {tst && <p role="status" className="mt-2 text-[11px]" style={{ color: tst.err ? '#ef4444' : GOLD }}>{tst.text}</p>}

      <h3 className="mt-6 mb-2 text-sm uppercase tracking-wider">{t('Histórico de conversões ({n})', { n: files.length })}</h3>
      {files.length ? <ul className="flex flex-col gap-2">{files.map((f) => <HistoryItem key={f.id} f={f} />)}</ul>
        : <p className="p-3 rounded-md text-[11px] opacity-70" style={card}>{t('Ainda não há ficheiros convertidos.')}</p>}
      {studio && <StudioModal files={studio} onClose={() => setStudio(null)} />}
    </div>
  );
}
