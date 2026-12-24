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
import { BookOpen, ArrowLeft, Upload } from 'lucide-react';
import { useLocation } from 'react-router-dom';
const covPdf = './alloy/covers/pdf.webp'; const covMp3 = './alloy/covers/mp3.webp'; const covMp4 = './alloy/covers/mp4.webp'; const covMorse = './alloy/covers/morse.webp'; const covTape = './alloy/covers/tape.webp'; const covImg = './alloy/covers/imgpdf.webp'; const covCalc = './alloy/covers/calc.webp';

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

// Spark-M e Steel Academic só carregam ao abrir (chunk próprio)
const SparkM = React.lazy(() => import('@/alloy/SparkM'));
const SteelAcademic = React.lazy(() => import('@/alloy/SteelAcademic'));
const TapePB = React.lazy(() => import('@/tape/TapePB'));
const ImgPdf = React.lazy(() => import('@/alloy/ImgPdf')); // Imagem para PDF // Tape-pB (PDF & texto → audiobook): chunk próprio
const Calculadoras = React.lazy(() => import('@/alloy/calc/Calculadoras')); // Calculadoras de campo
let morseMod = null; const morse = () => (morseMod ||= import('@/alloy/morseStore').catch((e) => { morseMod = null; throw e; }));
const Loading = () => <p className="p-6 text-center text-[11px] uppercase tracking-widest animate-pulse" style={{ color: 'rgb(var(--c))' }}>{t('A carregar…')}</p>;

const MOD_TITLE = { pdf: 'To Web for PDF', mp3: 'URL to MP3', mp4: 'URL to MP4' };

function Converter({ initFormat = 'mp3', initFile = null, onBack }) {
  const { files, toast: tst } = useAlloy();
  const [mode, setMode] = useState(initFile ? 'file' : 'link');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState(initFile);
  const [format, setFormat] = useState(initFormat);
  const [profile, setProfile] = useState(PROFILES[initFormat][0][0]);
  const fileRef = useRef(null);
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
        <button type="button" onClick={onBack} aria-label={t('Voltar')} className="p-1 -ml-1"><ArrowLeft size={22} style={{ color: 'rgb(var(--c))' }} /></button>
        <div className="min-w-0"><h2 className="text-lg font-bold" style={{ color: 'rgb(var(--c))' }}>{MOD_TITLE[format]}</h2><p className="text-[11px] uppercase tracking-wider opacity-70 truncate">Alloy-C • {t('Conversor PDF • MP3 • MP4')}</p></div>
      </div>
      <p className="flex gap-2 p-3 mb-4 rounded-md text-[11px] uppercase tracking-wide leading-relaxed" style={{ background: '#d4af3714', border: `1px solid ${GOLD2}88`, color: GOLD }}>
        <AlertTriangle size={14} className="shrink-0 mt-0.5" /> <span>{t('Sistema operacional - conversor multimédia compatível com PDF, MP3 e MP4.')}</span>
      </p>
      <div className="flex gap-2 mb-4">{srcBtn('link', Link2, t('Conversor de link'))}{srcBtn('file', FolderOpen, t('Carregar ficheiro'))}</div>
      <input ref={fileRef} type="file" accept={ACCEPT[format]} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setMode('file'); } e.target.value = ''; }} />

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
    </div>
  );
}

// ---------- HUB: diretório de conversores (mesma linguagem visual da estante do Manual) ----------
const MODULES = [
  { id: 'pdf', cover: covPdf, tag: 'Conversor web', title: 'To Web for PDF', sub: 'ALLOY-C MODULE • FORMATO PDF • OFFLINE', desc: 'Converte páginas e artigos da web em documentos PDF portáteis. Salva páginas e manuais para leitura offline no bunker.', ver: 'v1.2', act: 'Converter' },
  { id: 'img', cover: covImg, tag: 'Conversor de imagem', title: 'Imagem para PDF', sub: 'PNG • JPG • WEBP → PDF • OFFLINE', desc: 'Converte uma imagem ou um grupo de imagens em PDF: junta tudo num documento, cria um PDF por imagem ou comprime.', ver: 'v1.0', act: 'Converter' },
  { id: 'mp3', cover: covMp3, tag: 'Conversor de áudio', title: 'URL to MP3', sub: 'EXTRAÇÃO DE ÁUDIO • MP3 HQ • 320 KBPS', desc: 'Extrai áudio de links de vídeo e transmissões da web diretamente para arquivos MP3 de alta fidelidade.', ver: 'v1.1', act: 'Converter' },
  { id: 'mp4', cover: covMp4, tag: 'Conversor de vídeo', title: 'URL to MP4', sub: 'EXTRAÇÃO DE VÍDEO • MP4 HD • 1080P', desc: 'Baixa e converte links de vídeo da web em arquivos MP4 compactados para visualização offline.', ver: 'v1.1', act: 'Converter' },
  { id: 'morse', cover: covMorse, tag: 'Código Morse & sinais', title: 'Text in Morse', sub: 'SPARK-M ENGINE • SINAL S.O.S • TELEGRAFIA', desc: 'Codifica texto corrido em Código Morse. Integração com manipulador manual, emissor de luz e áudio de emergência.', ver: 'v2.0', act: 'Transmitir' },
  { id: 'tape', cover: covTape, tag: 'Conversor de audiobook', title: 'Tape-pB', sub: 'PDF & TEXTO → AUDIOBOOK • MODO BUNKER • OFFLINE', desc: 'Transforma PDF e texto em audiobooks com voz PT-PT. Funciona no PC de casa, no servidor ou só no aparelho, sem internet.', ver: 'v1.0', act: 'Converter' },
  { id: 'calc', cover: covCalc, tag: 'Calculadora tática', title: 'Calculadoras de campo', sub: 'ÁGUA • BATERIA • RAÇÃO • RÁDIO • OFFLINE', desc: 'Doses para tratar água, autonomia de baterias, rações, conversão de unidades e alcance de rádio, com a fórmula à vista.', ver: 'v1.0', act: 'Calcular' },
];
const MOD_DATE = '15/12/2026';
const RIVET = { width: 7, height: 7, borderRadius: '50%', background: 'radial-gradient(circle at 35% 35%, #9a9a9a, #3a3a3a 70%)', boxShadow: '0 0 0 1px #00000088' };
function Rivets({ inset = 5 }) {
  return ['top-left', 'top-right', 'bottom-left', 'bottom-right'].map((k) => {
    const [v, h] = k.split('-');
    return <span key={k} aria-hidden className="absolute pointer-events-none" style={{ ...RIVET, [v]: inset, [h]: inset }} />;
  });
}
const guessFormat = (f) => (/pdf|image/.test(f.type) || /\.(pdf|jpe?g|png|webp)$/i.test(f.name) ? 'pdf' : /^audio/.test(f.type) ? 'mp3' : 'mp4');

function Hub({ open }) {
  const go = useNavigate();
  const pickRef = useRef(null);
  return (
    <div className="p-3 max-w-3xl mx-auto">
      <div className="flex items-center gap-3 mb-4">
        <button type="button" onClick={() => go('/dashboard')} aria-label={t('Voltar')} className="p-1 -ml-1"><ArrowLeft size={22} style={{ color: 'rgb(var(--c))' }} /></button>
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xl font-bold" style={{ color: 'rgb(var(--c))' }}><ArrowLeftRight size={20} /> Alloy-C</h2>
          <p className="text-[11px] uppercase tracking-wider opacity-80">{t('Conversor multimédia')} • PDF • MP3 • MP4 • MORSE</p>
        </div>
      </div>

      <div className="relative p-[5px] mb-5 rounded-md" style={{ background: hazard }}>
        <div className="relative flex gap-2.5 px-4 py-3 rounded-sm" style={{ background: '#2a2110' }}>
          <AlertTriangle size={18} className="shrink-0 mt-0.5" style={{ color: GOLD }} />
          <div className="min-w-0">
            <p className="text-[13px] font-bold uppercase tracking-wide leading-snug" style={{ color: GOLD }}>{t('Sistema operacional - conversores multimédia Alloy-C')}</p>
            <p className="mt-1 text-[11px] uppercase tracking-wide leading-relaxed" style={{ color: GOLD }}>{t('Módulos de conversão tática compatíveis com web, PDF, MP3, MP4 e Código Morse.')}</p>
          </div>
        </div>
        <Rivets inset={2} />
      </div>

      <div className="flex items-center gap-2 mb-2">
        <h3 className="flex-1 flex items-center gap-2 text-sm uppercase tracking-wider font-bold" style={{ color: 'rgb(var(--c))' }}><ArrowLeftRight size={15} /> {t('Conversores')} ({MODULES.length})</h3>
        <button type="button" onClick={() => pickRef.current?.click()} className="flex items-center gap-1.5 px-3 py-2 rounded-sm text-[11px] uppercase tracking-wider font-bold"
          style={{ border: '1.5px solid rgb(var(--c) / 0.8)', color: 'rgb(var(--c))', background: 'rgb(var(--c) / 0.08)' }}><Upload size={14} /> {t('Importar ficheiro')}</button>
        <input ref={pickRef} type="file" accept=".pdf,image/jpeg,image/png,image/webp,video/*,audio/*,.mkv,.mov" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) open(guessFormat(f), f); }} />
      </div>
      <p className="text-[12px] mb-4 leading-relaxed">{t('Suite de conversão tática integrada no SteelDeck. Selecione uma ferramenta para converter links, páginas web, áudio, vídeo ou codificar mensagens de emergência.')}</p>

      <ul className="grid grid-cols-1 gap-3">
        {MODULES.map((m) => (
          <li key={m.id} className="min-w-0">
            <button type="button" onClick={() => open(m.id)} className="relative w-full min-w-0 overflow-hidden flex gap-3 p-3 rounded-md text-left rd-card"
              style={{ background: 'linear-gradient(180deg, rgb(var(--cd) / 0.55), rgb(var(--cb) / 0.85))', border: '1.5px solid rgb(var(--c) / 0.45)', boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.4)' }}>
              <img src={m.cover} alt="" width={240} height={240} className="shrink-0 rounded-sm self-center" style={{ width: 'clamp(92px, 26vw, 150px)', height: 'auto', aspectRatio: '1', boxShadow: '0 4px 12px rgb(0 0 0 / 0.5)' }} />
              <span className="flex-1 min-w-0 flex flex-col">
                <span className="self-start text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 mb-1 rounded-sm" style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))' }}>{t(m.tag)}</span>
                <span className="ttl text-lg font-bold leading-tight" style={{ color: 'rgb(var(--c))' }}>{t(m.title)}</span>
                <span className="text-[10px] font-bold uppercase tracking-wider truncate">{t(m.sub)}</span>
                <span className="text-[11px] mt-1 leading-snug" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t(m.desc)}</span>
                <span className="mt-auto pt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] uppercase tracking-wider">
                  <span className="opacity-70">{m.ver}</span><span>•</span><span className="font-bold">{t('Pronto')}</span><span>•</span>
                  <span className="font-bold" style={{ color: 'rgb(var(--c))' }}>[ {t(m.act)} ]</span>
                  <span className="ml-auto opacity-60 hidden min-[380px]:inline">{MOD_DATE}</span>
                </span>
              </span>
              <Rivets />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AlloyTab() {
  const go = useNavigate();
  const loc = useLocation();
  const m = new URLSearchParams(loc.search).get('m');
  const mod = ['pdf', 'mp3', 'mp4', 'morse', 'academy', 'tape', 'img', 'calc'].includes(m) ? m : null;
  const inMorse = mod === 'morse' || mod === 'academy';
  // ao sair do Spark-M/Academia: lanterna, câmara, som e emissões desligam-se
  useEffect(() => (inMorse ? () => { morse().then((x) => x.stopAll()).catch(() => {}); } : undefined), [inMorse]);
  const [studio, setStudio] = useState(null);
  const [picked, setPicked] = useState(null); // ficheiro escolhido no hub (IMPORTAR FICHEIRO): o conversor abre já carregado
  const videoRef = useRef(null); const studioRef = useRef(null);
  useEffect(() => { loadFiles(); }, []);
  // menu ≡ (extrair áudio / estúdio PDF): funciona em qualquer ecrã do Alloy-C
  useEffect(() => onAlloyRequest((w) => { if (w === 'extract') videoRef.current?.click(); if (w === 'studio') studioRef.current?.click(); }), []);
  useEffect(() => { window.scrollTo(0, 0); }, [mod]);
  const open = (id, f = null) => { setPicked(f); go(`/alloy?m=${id}`, { state: { hub: true } }); };
  const back = () => (loc.state?.hub ? go(-1) : go(mod === 'academy' ? '/alloy?m=morse' : '/alloy', { replace: true }));
  return (
    <>
      {!mod ? <Hub open={open} /> : inMorse ? (
        <React.Suspense fallback={<Loading />}>
          {mod === 'morse' ? <SparkM onBack={back} onAcademy={() => go('/alloy?m=academy', { state: { hub: true } })} /> : <SteelAcademic onBack={back} />}
        </React.Suspense>
      ) : mod === 'tape' ? (
        <React.Suspense fallback={<Loading />}><TapePB onBack={back} /></React.Suspense>
      ) : mod === 'img' ? (
        <React.Suspense fallback={<Loading />}><ImgPdf onBack={back} /></React.Suspense>
      ) : mod === 'calc' ? (
        <React.Suspense fallback={<Loading />}><Calculadoras onBack={back} /></React.Suspense>
      ) : <Converter key={mod} initFormat={mod} initFile={picked} onBack={back} />}
      <input ref={videoRef} type="file" accept="video/*,.mkv,.mov,.mp4,.webm" className="hidden" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) extractAudio(x); }} />
      <input ref={studioRef} type="file" multiple accept=".pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) setStudio(fs); }} />
      {studio && <StudioModal files={studio} onClose={() => setStudio(null)} />}
    </>
  );
}
