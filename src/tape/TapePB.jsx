// TAPE-pB — PDF & texto → audiobook. Desenhado sobre a arte original (public/alloy/tapepb/tp-*.webp):
// a arte dá o visual; por cima ficam as partes vivas (estado, botões, bobinas, narrador, onda, contador, LEDs, campos).
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Radio, FileText, Headphones, Download, Trash2, Play, Pause, RotateCcw, RotateCw, X, Loader2 } from 'lucide-react';
import { Art, at, SANS, CREAM, BRASS, Sheet } from '@/alloy/MorseParts';
import {
  useTape, getTape, probeServers, convert, cancelJob, toggle, play, pause, prev, next, seek, goChapter, openBook,
  setSpeed, setVol, setVoice, setAccent, setQuality, setFormat, setStereo, SPEEDS, VOICES, VOICE_INFO, voiceName, isOnlineVoice, resolveSync, sampleVoices, engineLabel, setLed, say, teardown, openLib,
} from './tapeStore';
import { Reels, Particles, Crt, Counter, hms } from './TapeFx';
import { readSource, cleanText, splitChapters } from './textPrep';
import { listBooks, deleteBook, getAudio, onBooksChange, usage } from './tapeDb';
import { t } from '@/i18n';

const A = (f) => `./alloy/tapepb/${f}`;
const ACCEPT = '.pdf,.txt,.md,application/pdf,text/plain,text/markdown';
const AMBER = '#ffb347';
const fmtMB = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function StatusBar() {
  const [now, setNow] = useState(() => new Date()); const [bat, setBat] = useState(null);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    let b = null; let gone = false; const upd = () => { if (!gone && b) setBat(Math.round(b.level * 100)); };
    navigator.getBattery?.().then((x) => { b = x; upd(); b.addEventListener('levelchange', upd); }).catch(() => {});
    return () => { gone = true; clearInterval(id); b?.removeEventListener('levelchange', upd); };
  }, []);
  return (
    <div className="flex items-center gap-2 px-1 pb-2 mb-2 text-[10px] min-[400px]:text-[11px] uppercase tracking-wide whitespace-nowrap overflow-hidden" style={{ color: '#d8c9a3', borderBottom: '1px solid #5a4a2c' }}>
      <Radio size={13} className="shrink-0" style={{ color: BRASS }} /><span className="truncate">{t('Vigilância')} • {t('Comunicação')}</span>
      <span className="hidden min-[390px]:inline mx-auto">BUNKER S-12</span>
      <span className="ml-auto tabular-nums">{t('Bateria')}: {bat == null ? '--' : bat}% • {now.toLocaleTimeString('pt-PT')}</span>
    </div>
  );
}

// botão rotativo (imagem recortada) por cima da arte
function Knob({ style, img, angle, onDrag, onTap, label, valueText }) {
  const drag = useRef(null);
  const down = (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { y: e.clientY, x: e.clientX, moved: false }; };
  const move = (e) => { const d = drag.current; if (!d || !onDrag) return; const dd = (d.y - e.clientY) + (e.clientX - d.x); if (Math.abs(dd) > 14) { onDrag(Math.sign(dd)); d.y = e.clientY; d.x = e.clientX; d.moved = true; } };
  const up = () => { const d = drag.current; drag.current = null; if (d && !d.moved) onTap?.(); };
  return (
    <div role="slider" tabIndex={0} aria-label={label} aria-valuetext={valueText} style={{ ...style, touchAction: 'none', cursor: 'grab' }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}
      onWheel={(e) => onDrag?.(e.deltaY < 0 ? 1 : -1)}
      onKeyDown={(e) => { if (/Right|Up/.test(e.key)) onDrag?.(1); if (/Left|Down/.test(e.key)) onDrag?.(-1); if (e.key === 'Enter') onTap?.(); }}>
      <img src={A(img)} alt="" draggable={false} className="w-full h-full pointer-events-none" style={{ transform: `rotate(${angle}deg)`, transition: 'transform .18s cubic-bezier(.3,1.4,.5,1)' }} />
    </div>
  );
}

function Toggle({ track, on, onClick, label }) {
  // a arte não tem o botão do interruptor (foi apagado): desenha-se aqui, à esquerda ou à direita da calha
  const [x0, y0, x1, y1] = track; const r = 22; const cy = (y0 + y1) / 2; const cx = on ? x1 - r - 1 : x0 + r + 1;
  return (
    <>
      <img src={A('tp-toggle.webp')} alt="" aria-hidden className="pointer-events-none" style={{ ...at(1910, 1135, [cx - r, cy - r, cx + r, cy + r]), transition: 'left .15s ease-out' }} />
      <button type="button" onClick={onClick} aria-pressed={on} aria-label={label} style={at(1910, 1135, [x0 - 70, y0 - 10, x1 + 120, y1 + 10])} />
    </>
  );
}

// painel "Tipo de Narrador" (desenhado na arte): o mesmo estado que menu ≡ → Sotaque das vozes.
// A zona de toque é maior do que a linha desenhada, porque no telemóvel a linha só tem ~6 px de altura.
function Narrador() {
  const { accent, voice } = useTape();
  const pick = (a) => { setAccent(a); if (voice === 'tugao') setVoice('female'); }; // o Tugão não pertence a nenhum dos pares
  return (
    <div role="radiogroup" aria-label={t('Tipo de narrador')}>
      {[['offline', 'PT-BR: Dora/Alex', [187, 210], [100, 213]], ['ptpt', 'PT-PT: Raquel/Duarte', [217, 240], [213, 338]]].map(([a, lb, [y0, y1], [h0, h1]]) => {
        const on = (accent === 'ptpt') === (a === 'ptpt');
        return (
          <React.Fragment key={a}>
            {on && <span aria-hidden className="pointer-events-none" style={{ ...at(1200, 713, [512, y0, 690.5, y1]), background: `${AMBER}2e`, boxShadow: `inset 0 0 0 max(1px, 0.2cqw) ${AMBER}, 0 0 1.2cqw ${AMBER}99` }} />}
            <button type="button" role="radio" aria-checked={on} aria-label={lb} onClick={() => pick(a)} style={at(1200, 713, [502, h0, 700, h1])} />
          </React.Fragment>
        );
      })}
    </div>
  );
}

function Leds() {
  const { leds } = useTape();
  const c = { extract: ['#ff4d3a', '#ff8a6b'], synth: ['#ffb02e', '#ffd88a'], ready: ['#36d46a', '#a6f3bd'] };
  return [['extract', 960], ['synth', 1243], ['ready', 1483]].map(([k, x]) => {
    const v = leds[k]; const lit = v === 'on' || v === 'done'; const err = v === 'error';
    return <span key={k} aria-hidden className={`pointer-events-none rounded-full ${v === 'on' ? 'animate-pulse' : ''}`}
      style={{ ...at(1910, 1135, [x - 15, 915, x + 15, 945]), background: err ? 'radial-gradient(circle at 40% 35%,#ffb0a0,#c0281c)' : lit ? `radial-gradient(circle at 40% 35%,${c[k][1]},${c[k][0]})` : 'transparent', boxShadow: lit || err ? `0 0 10px 2px ${err ? '#ff3b2f' : c[k][0]}` : 'none' }} />;
  });
}

function Audioteca({ onClose }) {
  const s = useTape();
  const [books, setBooks] = useState([]); const [use, setUse] = useState(null);
  useEffect(() => { const load = () => { listBooks().then(setBooks).catch(() => setBooks([])); usage().then(setUse); }; load(); return onBooksChange(load); }, []);
  const dl = async (b) => { const blob = await getAudio(b.id); if (!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${b.title}.${b.format || 'mp3'}`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); };
  const del = async (b) => { if (confirm(t('Apagar "{n}" da audioteca?', { n: b.title }))) { if (s.book?.id === b.id) teardown(); await deleteBook(b.id); } };
  return (
    <Sheet title={t('Biblioteca offline (audiobooks)')} onClose={onClose}>
      {use && <p className="text-[10px] uppercase tracking-wider mb-2" style={{ color: '#b9ab88' }}>{t('Espaço usado')}: {fmtMB(use.used)}{use.quota ? ` / ${fmtMB(use.quota)}` : ''}</p>}
      {!books.length && <p className="text-[12px] py-6 text-center" style={{ color: '#cdbb92' }}>{t('Ainda não há audiobooks. Converte um texto ou PDF.')}</p>}
      <ul className="grid gap-2">
        {books.map((b) => {
          const cur = s.book?.id === b.id;
          const prog = b.kind === 'audio' && b.duration ? Math.min(1, (b.pos?.t || 0) / b.duration) : (b.pos?.ch || 0) / Math.max(1, b.chapters.length);
          return (
            <li key={b.id} className="p-2.5 rounded-lg" style={{ border: `1.5px solid ${cur ? BRASS : '#5a4a2c'}`, background: '#0d0a06aa' }}>
              <div className="flex items-start gap-2">
                <button type="button" onClick={async () => { await openBook(b); play(); onClose(); }} className="flex-1 min-w-0 text-left">
                  <p className="text-[14px] font-bold truncate" style={{ color: CREAM, fontFamily: SANS }}>{b.title}</p>
                  <p className="text-[10px] uppercase tracking-wider" style={{ color: '#b9ab88' }}>
                    {b.kind === 'audio' ? `${(b.format || 'mp3').toUpperCase()} • ${hms(b.duration)} • ${fmtMB(b.size || 0)}` : t('Voz do aparelho (offline)')} • {b.chapters.length} {t('cap.')} • {engineLabel(b.engine)}
                  </p>
                </button>
                {b.kind === 'audio' && <button type="button" onClick={() => dl(b)} aria-label={t('Descarregar')} className="p-2" style={{ color: BRASS }}><Download size={16} /></button>}
                <button type="button" onClick={() => del(b)} aria-label={t('Apagar')} className="p-2" style={{ color: '#e57373' }}><Trash2 size={16} /></button>
              </div>
              <div className="h-1 mt-1.5 rounded-full overflow-hidden" style={{ background: '#2a2116' }}><div className="h-full" style={{ width: `${prog * 100}%`, background: AMBER }} /></div>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

function Player() {
  const s = useTape(); const b = s.book; const [open, setOpen] = useState(false);
  if (!b && !s.job) return null;
  const dur = b?.kind === 'audio' ? (b.duration || 0) : 0;
  return (
    <section className="relative rounded-xl mb-3 p-3" style={{ border: '2px solid #8a6d3a', background: 'linear-gradient(180deg,#2a2216,#1a140c)', boxShadow: 'inset 0 0 0 3px #0008' }}>
      {s.job && (
        <div className="mb-3">
          <div className="flex items-center gap-2 mb-1.5 text-[11px] uppercase tracking-wider" style={{ color: CREAM }}>
            <Loader2 size={14} className="animate-spin shrink-0" style={{ color: AMBER }} />
            <span className="flex-1 truncate">{s.job.phase}{s.job.detail ? ` • ${s.job.detail}` : ''}</span>
            <span className="tabular-nums" style={{ color: AMBER }}>{Math.round(s.job.pct)}%</span>
            <button type="button" onClick={cancelJob} className="px-2 py-1 rounded-sm" style={{ border: '1px solid #8a6d3a', color: CREAM }}><X size={13} /></button>
          </div>
          <div className="h-2 rounded-full overflow-hidden" style={{ background: '#0d0a06', border: '1px solid #5a4a2c' }}><div className="h-full" style={{ width: `${s.job.pct}%`, background: 'linear-gradient(90deg,#c88a2a,#ffcf6e)', transition: 'width .4s' }} /></div>
        </div>
      )}
      {b && (
        <>
          <p className="text-[13px] font-bold truncate mb-1" style={{ color: CREAM, fontFamily: SANS }}>{b.title}</p>
          <p className="text-[10px] uppercase tracking-wider mb-2 truncate" style={{ color: '#b9ab88' }}>{t('Capítulo')} {s.ch + 1}/{b.chapters.length}: {b.chapters[s.ch]?.title}</p>
          {b.kind === 'audio' && (
            <input type="range" min={0} max={Math.max(1, dur)} step={1} value={Math.min(s.time, dur)} onChange={(e) => seek(+e.target.value - s.time)} aria-label={t('Posição')} className="w-full mb-2" style={{ accentColor: AMBER }} />
          )}
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => seek(-15)} className="flex items-center gap-1 px-2.5 h-10 rounded-md text-[11px] font-bold" style={{ border: '1.5px solid #8a6d3a', color: CREAM }}><RotateCcw size={14} /> 15s</button>
            <button type="button" onClick={toggle} aria-label={s.isPlaying ? t('Pausa') : t('Tocar')} className="flex-1 flex items-center justify-center h-10 rounded-md" style={{ background: 'linear-gradient(180deg,#ffe7a3,#e9b552 55%,#a87a2a)', color: '#2a1b05' }}>{s.isPlaying ? <Pause size={18} style={{ color: '#2a1b05' }} /> : <Play size={18} style={{ color: '#2a1b05' }} />}</button>
            <button type="button" onClick={() => seek(30)} className="flex items-center gap-1 px-2.5 h-10 rounded-md text-[11px] font-bold" style={{ border: '1.5px solid #8a6d3a', color: CREAM }}>30s <RotateCw size={14} /></button>
            <span className="text-[11px] font-bold tabular-nums px-1" style={{ color: AMBER }}>{s.speed}x</span>
          </div>
          {b.kind === 'voz' && !s.job && (
            <div className="flex items-center gap-2 mt-3 p-2 rounded-md text-[11px]" style={{ border: '1px dashed #8a6d3a', color: '#d9cba4' }}>
              <span className="flex-1">{t('A voz do aparelho pára com o ecrã desligado. Em áudio continua a tocar.')}</span>
              <button type="button" onClick={() => convert({ title: b.title, chapters: b.chapters, from: b })} className="shrink-0 px-2.5 h-10 rounded-md font-bold uppercase" style={{ border: '1.5px solid #8a6d3a', color: CREAM }}>{t('Passar a áudio')}</button>
            </div>
          )}
          <button type="button" onClick={() => setOpen((o) => !o)} className="mt-2 text-[11px] uppercase tracking-wider underline underline-offset-4" style={{ color: '#cdbb92' }}>{open ? t('Esconder capítulos') : t('Ver capítulos')} ({b.chapters.length})</button>
          {open && (
            <ol className="mt-2 max-h-[40vh] overflow-auto grid gap-1">
              {b.chapters.map((c, i) => (
                <li key={i}><button type="button" onClick={() => goChapter(i)} className="w-full flex gap-2 text-left px-2 py-1.5 rounded-md text-[12px]"
                  style={{ background: i === s.ch ? '#3a2d18' : 'transparent', color: i === s.ch ? '#ffe6a8' : CREAM, border: `1px solid ${i === s.ch ? '#8a6d3a' : 'transparent'}` }}>
                  <span className="tabular-nums opacity-70">{String(i + 1).padStart(2, '0')}</span><span className="flex-1 truncate">{c.title}</span>{c.start != null && <span className="tabular-nums opacity-70">{hms(c.start)}</span>}
                </button></li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

export default function TapePB({ onBack }) {
  const s = useTape();
  const [text, setText] = useState(() => { try { return localStorage.getItem('tape_text') || ''; } catch { return ''; } });
  const [src, setSrc] = useState(null); // { title, chapters, pages, name }
  const [title, setTitle] = useState('');
  const fileRef = useRef(null);
  useEffect(() => { probeServers(); }, []); // ao sair do ecrã o audiobook continua a tocar (como a Música e o Rádio)
  useEffect(() => { try { localStorage.setItem('tape_text', text.slice(0, 200000)); } catch { /* */ } }, [text]);
  const res = resolveSync(s); const eng = res.kind; const vi = VOICE_INFO[res.voiceId];
  const online = eng !== 'browser' && isOnlineVoice(res.voiceId);
  const speedI = Math.max(0, SPEEDS.indexOf(s.speed));
  const voiceI = Math.max(0, VOICES.indexOf(s.voice));
  const statusText = s.job ? `${t('A SINTETIZAR')} ${Math.round(s.job.pct)}%` : s.leds.extract === 'on' ? t('A EXTRAIR') : s.isPlaying ? t('A REPRODUZIR') : t('EM ESPERA');
  const motor = { dora: 'Kokoro', alex: 'Kokoro', tugao: 'Piper TTS', raquel: 'edge-tts', duarte: 'edge-tts' }[res.voiceId];
  const modeLine = eng === 'browser' ? t('Processamento local 100% offline • voz do aparelho')
    : online ? `${engineLabel(eng)} • ${vi.label} ${vi.lang} • ${t('online: o texto vai para a internet')}`
      : `${engineLabel(eng)} • 100% offline • ${motor} (${vi.label} ${vi.lang})`;
  const voiceText = vi ? `${vi.label} ${vi.lang}` : `${voiceName(s.voice, s.accent)} · ${t('aparelho')}`;

  const loadFile = async (f) => {
    if (!f) return; setLed('extract', 'on'); setLed('ready', 'off');
    try {
      const r = await readSource(f, () => {}); setSrc({ ...r, name: f.name }); setTitle(r.title); setLed('extract', 'done');
      say(t('{n} capítulo(s) prontos para converter.', { n: r.chapters.length }));
    } catch (e) { setLed('extract', 'error'); say(e.message, true); }
  };
  const chaptersNow = () => {
    if (src) return src.chapters;
    const clean = cleanText(text); return clean ? splitChapters(clean, title || clean.split(/\s+/).slice(0, 6).join(' ')) : [];
  };
  const doConvert = () => convert({ title: title || src?.title || text.trim().split(/\s+/).slice(0, 6).join(' '), chapters: chaptersNow() });
  const clear = () => { setText(''); setSrc(null); setTitle(''); setLed('extract', 'off'); };
  const btn = { fontFamily: SANS, fontWeight: 700, color: CREAM, letterSpacing: '0.02em' };

  return (
    <div className="px-3 pt-2 pb-6 max-w-3xl mx-auto select-none" style={{ background: 'radial-gradient(120% 60% at 50% 0%, #2a2114, #1b150c 60%, #151009)', minHeight: '100%' }}>
      <StatusBar />
      <button type="button" onClick={onBack} className="flex items-center gap-1.5 mb-1 -ml-1 px-1 py-1 text-[11px] uppercase tracking-wider" style={{ color: BRASS }}><ArrowLeft size={18} /> Alloy-C</button>

      {/* placa com os mascotes */}
      <Art src="../tapepb/tp-head.webp" w={1070} h={430} alt="Tape-pB — Conversor & audiobook • PDF & texto → audiobook • Modo bunker • Offline">
        <Particles kind="bulb" max={7} area={{ x: 6, y: 22, w: 12, h: 12 }} />
        <Particles kind="note" max={12} area={{ x: 86, y: 46, w: 10, h: 32 }} />
        <div className="flex items-center justify-center whitespace-nowrap overflow-hidden" style={{ ...at(1070, 430, [212, 334, 858, 378]), fontSize: '2.05cqw', letterSpacing: '0.02em', color: CREAM }}>
          <span style={{ color: '#b9ab88' }}>STATUS:</span>&nbsp;<b style={{ color: s.isPlaying || s.job ? '#fff1c6' : CREAM }}>{statusText}</b>&nbsp;•&nbsp;<span style={{ color: '#b9ab88' }}>{t('VOZ')}:</span>&nbsp;<b>{voiceText.toUpperCase()}</b>&nbsp;•&nbsp;<b style={{ color: online ? '#ffb4a0' : CREAM }}>{eng === 'browser' ? 'OFFLINE' : engineLabel(eng).toUpperCase()}</b>
        </div>
      </Art>

      {/* controles rápidos */}
      <Art src="../tapepb/tp-ctrl.webp" w={1720} h={430}>
        <button type="button" onClick={() => fileRef.current?.click()} aria-label={t('Carregar PDF')} className="rounded-lg active:brightness-125" style={at(1720, 430, [75, 151, 550, 284])} />
        <button type="button" onClick={() => setQuality(s.quality === 'hq' ? 'bunker' : 'hq')} aria-pressed={s.quality === 'bunker'} className="rounded-lg flex items-center justify-center gap-[1.4cqw]" style={{ ...at(1720, 430, [583, 151, 1190, 284]), ...btn, fontSize: '2.6cqw', whiteSpace: 'nowrap' }}>
          <Radio style={{ width: '3.2cqw', height: '3.2cqw', color: BRASS, flexShrink: 0 }} /> {s.quality === 'hq' ? t('QUALIDADE (128K)') : t('MODO BUNKER (64K)')}
        </button>
        <button type="button" onClick={() => openLib(true)} aria-label={t('Audioteca')} className="rounded-lg active:brightness-125" style={at(1720, 430, [1222, 151, 1642, 284])} />
        <p className="flex items-center justify-center whitespace-nowrap overflow-hidden" style={{ ...at(1720, 430, [150, 310, 1570, 386]), fontSize: '2.35cqw', letterSpacing: '0.05em', color: online ? '#ffb4a0' : CREAM, fontFamily: "'Courier New',ui-monospace,monospace", fontWeight: 700 }}>[ {modeLine.toUpperCase()} ]</p>
      </Art>
      <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; loadFile(f); }} />

      {/* gravador & sintetizador */}
      <Art src="../tapepb/tp-rec.webp" w={1910} h={1135}>
        <Reels srcL={A('tp-reel-l.webp')} srcR={A('tp-reel-r.webp')} left={at(1910, 1135, [240 - 168, 313 - 168, 240 + 168, 313 + 168])} right={at(1910, 1135, [591 - 168, 313 - 168, 591 + 168, 313 + 168])} />
        <Counter style={{ ...at(1910, 1135, [328, 519, 501, 565]), fontSize: '1.95cqw' }} />
        <Crt style={at(1910, 1135, [174, 720, 662, 990])} />
        <Narrador />
        {/* a arte diz "VOZ PT-PT"; com o sotaque PT-BR tapa-se o "PT" final com "BR" (coordenadas na arte de 1200×713) */}
        {s.accent !== 'ptpt' && <img src={A('tp-voz-br.webp')} alt="" aria-hidden className="pointer-events-none" style={at(1200, 713, [1069, 102, 1111, 138])} />}
        {[[[1440, 260, 1596, 305], 'flex-end'], [[1590, 218, 1726, 262], 'center'], [[1722, 260, 1880, 305], 'flex-start']].map(([box, jc], i) => { const lb = voiceName(VOICES[i], s.accent); return (
          <button key={VOICES[i]} type="button" onClick={() => setVoice(VOICES[i])} className="flex items-center" aria-label={`${t('Voz')}: ${lb}`}
            style={{ ...at(1910, 1135, box), justifyContent: jc, fontFamily: SANS, fontWeight: i === voiceI ? 700 : 500, fontSize: '2.15cqw', color: i === voiceI ? '#ffe6a8' : '#d9cba4', textShadow: i === voiceI ? '0 0 6px #ffb34799' : 'none' }}>{lb}</button>
        ); })}
        <Knob style={at(1910, 1135, [1312 - 100, 373 - 100, 1312 + 100, 373 + 100])} img="tp-knob-speed.webp" angle={[-135, -90, -45, 45, 90, 135][speedI] - 5} label={t('Velocidade')} valueText={`${s.speed}x`}
          onDrag={(d) => setSpeed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, speedI + d))])} onTap={() => setSpeed(SPEEDS[(speedI + 1) % SPEEDS.length])} />
        <Knob style={at(1910, 1135, [1658 - 78, 387 - 78, 1658 + 78, 387 + 78])} img="tp-knob-voice.webp" angle={[-40, 0, 40][voiceI]} label={t('Voz')} valueText={voiceText}
          onDrag={(d) => setVoice(VOICES[Math.max(0, Math.min(2, voiceI + d))])} onTap={() => setVoice(VOICES[(voiceI + 1) % 3])} />
        <Knob style={at(1910, 1135, [1682 - 62, 664 - 62, 1682 + 62, 664 + 62])} img="tp-knob-vol.webp" angle={-135 + (s.vol / 100) * 270} label={t('Volume')} valueText={`${s.vol}`}
          onDrag={(d) => setVol(s.vol + d * 5)} onTap={() => setVol(s.vol >= 100 ? 0 : s.vol + 25)} />
        {[['prev', [833, 630, 982, 710], prev], ['play', [998, 630, 1163, 710], play], ['pause', [1180, 630, 1347, 710], pause], ['next', [1363, 630, 1511, 710], next]].map(([k, box, fn]) => (
          <button key={k} type="button" onClick={fn} aria-label={k.toUpperCase()} className="rounded-md active:brightness-150" style={{ ...at(1910, 1135, box), boxShadow: (k === 'play' && s.isPlaying) || (k === 'pause' && !s.isPlaying && s.book) ? `inset 0 0 0 2px ${AMBER}, 0 0 12px ${AMBER}88` : 'none' }} />
        ))}
        <Toggle track={[967, 797, 1040, 842]} on={s.format === 'm4b'} onClick={() => setFormat(s.format === 'm4b' ? 'mp3' : 'm4b')} label={`${t('Formato')}: ${s.format.toUpperCase()}`} />
        <Toggle track={[1297, 797, 1370, 842]} on={s.stereo} onClick={() => setStereo(!s.stereo)} label={`${t('Áudio')}: ${s.stereo ? t('Estéreo') : 'Mono'}`} />
        <Leds />
      </Art>

      <Player />

      {/* conversor de texto & PDF */}
      <Art src="../tapepb/tp-conv.webp" w={1510} h={582}>
        <div style={at(1510, 582, [118, 205, 1045, 495])} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); loadFile(e.dataTransfer.files?.[0]); }} className="flex flex-col">
          {src ? (
            <div className="flex-1 flex flex-col overflow-hidden" style={{ fontFamily: "'Courier New',ui-monospace,monospace", color: CREAM }}>
              <p className="flex-1 overflow-hidden" style={{ fontSize: '2.4cqw', lineHeight: 1.3, color: '#d9cba4' }}>{src.chapters[0]?.text.slice(0, 260)}…</p>
              <p className="flex items-center gap-2 whitespace-nowrap overflow-hidden" style={{ fontSize: '2.2cqw', color: AMBER }}>
                [ {src.name}{src.pages ? ` - ${src.pages} pág.` : ''} - {src.chapters.length} cap. ]
                <button type="button" onClick={() => { setSrc(null); setLed('extract', 'off'); }} aria-label={t('Limpar')} style={{ color: CREAM }}><X style={{ width: '2.6cqw', height: '2.6cqw' }} /></button>
              </p>
            </div>
          ) : (
            <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={t('ARRASTE O PDF OU DIGITE O TEXTO AQUI…')} aria-label={t('Digitar texto ou carregar PDF')}
              className="flex-1 w-full bg-transparent outline-none resize-none select-text" style={{ fontFamily: "'Courier New',ui-monospace,monospace", fontSize: '2.9cqw', color: CREAM, lineHeight: 1.3 }} />
          )}
        </div>
        <button type="button" onClick={doConvert} disabled={!!s.job} aria-label={t('Converter para áudio')} className="rounded-lg active:brightness-125 disabled:opacity-60" style={at(1510, 582, [1107, 123, 1427, 260])} />
        <button type="button" onClick={clear} aria-label={t('Limpar texto')} className="rounded-lg active:brightness-125" style={at(1510, 582, [1107, 293, 1427, 430])} />
        <p className="flex flex-col items-center justify-center text-center" style={{ ...at(1510, 582, [1110, 446, 1424, 532]), ...btn, fontWeight: 500, fontSize: '1.95cqw', lineHeight: 1.15, color: '#d9cba4', whiteSpace: 'nowrap' }}>
          <span>{t('MODO')}:</span><span>{s.quality === 'hq' ? t('QUALIDADE (128 kbps)') : t('BUNKER (64 kbps)')}</span>
        </p>
      </Art>

      <label className="flex items-center gap-2 mb-3 px-3 h-11 rounded-lg" style={{ border: '1.5px solid #6b5530', background: '#0d0a06' }}>
        <span className="text-[10px] uppercase tracking-wider shrink-0" style={{ color: '#b9ab88' }}>{t('Título')}:</span>
        <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 120))} placeholder={t('Título do audiobook')} className="flex-1 min-w-0 bg-transparent outline-none select-text text-[13px]" style={{ color: CREAM, fontFamily: "'Courier New',ui-monospace,monospace" }} />
      </label>
      <button type="button" onClick={sampleVoices} className="w-full flex items-center justify-center gap-2 h-11 mb-3 rounded-lg" style={{ border: '1.5px solid #8a6d3a', background: 'linear-gradient(180deg,#2a2216,#1a140c)', fontFamily: SANS, fontWeight: 700, color: CREAM, fontSize: 13 }}>
        <Headphones size={16} style={{ color: BRASS }} /> {t('AMOSTRA: OUVIR {a} E {b}', { a: voiceName('female', s.accent).toUpperCase(), b: voiceName('male', s.accent).toUpperCase() })}
      </button>

      {s.msg && <p role="status" className="mb-3 px-3 py-2 rounded-md text-[12px]" style={{ border: `1px solid ${s.msg.err ? '#b3261e' : '#6b5530'}`, background: '#0d0a06e6', color: s.msg.err ? '#ffb4a0' : CREAM }}>{s.msg.text}</p>}
      {online && <p className="mb-3 px-3 py-2 rounded-md text-[11px]" style={{ border: '1px dashed #b3261e', color: '#ffb4a0' }}>⚠ {t('Voz online (edge-tts): o texto é enviado para a internet (Microsoft). Para privacidade total usa a voz Tugão no PC local ou a voz do aparelho.')}</p>}

      <Art src="../tapepb/tp-lib.webp" w={1604} h={124} className="mb-2">
        <button type="button" onClick={() => openLib(true)} aria-label={t('Biblioteca offline (audiobooks)')} className="absolute inset-0 rounded-xl active:brightness-125" />
      </Art>

      {s.lib && <Audioteca onClose={() => openLib(false)} />}
    </div>
  );
}
