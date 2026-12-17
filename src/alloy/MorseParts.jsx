// SPARK-M — peças visuais partilhadas (painéis de latão, visor LED, VU, botões rotativos, interruptor, manipulador)
// e painéis modais (Tabela Codex-M, Câmara RX, Mensagens rápidas, Manipulador de treino, flash de ecrã).
import React, { useEffect, useRef, useState } from 'react';
import { X, Camera, RotateCcw, Trash2, Siren } from 'lucide-react';
import { TABLE, pretty, schedule, toneOn, audio, toMorse } from './morse';
import { useMorse, keyPress, keyRelease, onKeyChar, closePanel, transmit, QUICK, stopTransmit, setLamp, flashOnly, releaseLight } from './morseStore';
import { startReceiver } from './optical';
import { t } from '@/i18n';

export const ASSET = (f) => `./alloy/sparkm/${f}`;
// paleta fixa de latão (o Spark-M segue a arte original, em qualquer tema)
const C = (a = 1) => `rgb(236 196 112 / ${a})`;
export const BRASS = '#d9b46a';
export const CREAM = '#efe2bf';
export const SANS = "'Roboto Condensed','Arial Narrow','Helvetica Neue',Arial,sans-serif";
const PANEL_BG = 'linear-gradient(180deg, #2a2216, #1a140c)';
// posição em % dentro de uma arte de W×H px (coordenadas medidas na imagem original)
export const at = (W, H, [x0, y0, x1, y1]) => ({ position: 'absolute', left: `${(x0 / W) * 100}%`, top: `${(y0 / H) * 100}%`, width: `${((x1 - x0) / W) * 100}%`, height: `${((y1 - y0) / H) * 100}%` });
export function Art({ src, w, h, alt = '', children, className = 'mb-3' }) {
  return (
    <div className={`relative w-full ${className}`} style={{ containerType: 'inline-size' }}>
      <img src={ASSET(src)} alt={alt} width={w} height={h} draggable={false} className="block w-full h-auto pointer-events-none" />
      {children}
    </div>
  );
}

export function Rivets({ inset = 8, size = 9 }) {
  const st = { width: size, height: size, borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%, #c9b68a, #5a4a2a 60%, #2a2215)', boxShadow: '0 1px 2px #000a' };
  return ['top-left', 'top-right', 'bottom-left', 'bottom-right'].map((k) => {
    const [v, h] = k.split('-');
    return <span key={k} aria-hidden className="absolute pointer-events-none" style={{ ...st, [v]: inset, [h]: inset }} />;
  });
}

// painel de latão com placa de título opcional a cavalo na borda
export function Panel({ title, children, className = '', pad = 'p-3 pt-5' }) {
  return (
    <section className={`relative rounded-lg mb-6 ${className}`} style={{ border: `2px solid ${C(0.55)}`, boxShadow: `inset 0 0 0 3px rgb(0 0 0 / 0.55), inset 0 0 0 4px ${C(0.25)}, 0 6px 18px rgb(0 0 0 / 0.5)`, background: `radial-gradient(120% 90% at 30% 0%, ${C(0.1)}, transparent 60%), ${PANEL_BG}` }}>
      {title && (
        <h3 className="absolute left-1/2 -translate-x-1/2 -top-3.5 px-4 py-1 rounded-md text-[12px] font-bold uppercase tracking-wider whitespace-nowrap"
          style={{ color: CREAM, fontFamily: SANS, letterSpacing: '0.03em', background: 'linear-gradient(180deg, #3a2f1d, #1d170e)', border: `2px solid ${C(0.7)}`, boxShadow: '0 2px 6px #000a' }}>{title}</h3>
      )}
      <div className={pad}>{children}</div>
      <Rivets />
    </section>
  );
}

// visor LED: pontos e traços iluminados; idx = símbolo a ser emitido agora
export function Led({ morse, idx = -1, big = false, hidden = false, className = '', size, nowrap = false }) {
  const sz = size || (big ? '14px' : '9px');
  if (hidden) return <div className={`flex items-center justify-center ${className}`} style={{ minHeight: `calc(${sz} * 2)` }}><span className="text-[11px] uppercase tracking-widest" style={{ color: C(0.6) }}>— {t('Sinal oculto')} —</span></div>;
  return (
    <div className={`flex ${nowrap ? 'flex-nowrap' : 'flex-wrap'} items-center gap-x-[0.35em] gap-y-2 ${className}`} style={{ fontSize: sz }} aria-label={pretty(morse)} role="img">
      {[...morse].map((c, i) => {
        if (c === ' ') return <span key={i} className="shrink-0" style={{ width: '0.6em' }} />;
        if (c === '/') return <span key={i} className="mx-[0.3em] font-bold shrink-0" style={{ color: C(0.5), fontSize: '1.6em', lineHeight: 1 }}>/</span>;
        if (c !== '.' && c !== '-') return null;
        const now = i === idx; const done = idx >= 0 && i < idx;
        const a = idx < 0 ? 0.95 : now ? 1 : done ? 0.75 : 0.28;
        return <span key={i} className="inline-block rounded-full shrink-0" style={{ width: c === '.' ? '1em' : '2.6em', height: '1em', background: now ? '#fff3c4' : `rgb(255 199 90 / ${a})`, boxShadow: a > 0.5 ? `0 0 ${now ? 14 : 7}px rgb(255 190 80 / ${now ? 1 : 0.65})` : 'none', transition: 'background .05s' }} />;
      })}
    </div>
  );
}

// medidor VU: o ponteiro sobe enquanto há tom/luz
export function VuMeter({ active }) {
  const needle = useRef(null); const act = useRef(active); act.current = active;
  useEffect(() => {
    let raf = 0; let v = 0.05;
    const loop = () => {
      const target = act.current ? 0.72 + Math.random() * 0.2 : 0.04;
      v += (target - v) * (act.current ? 0.35 : 0.12);
      if (needle.current) needle.current.setAttribute('transform', `rotate(${-50 + v * 100} 60 62)`);
      raf = requestAnimationFrame(loop);
    };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { needle.current?.setAttribute('transform', 'rotate(-50 60 62)'); return undefined; }
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const ticks = [-10, -6, -4, -2, 0, 2, 4, 6, 10];
  return (
    <svg viewBox="0 0 120 74" className="w-full h-auto" role="img" aria-label={t('Potência do sinal')}>
      <rect x="2" y="2" width="116" height="70" rx="6" fill="#1b170f" stroke={C(0.6)} strokeWidth="2" />
      <rect x="8" y="8" width="104" height="52" rx="3" fill="#eadfbf" />
      {ticks.map((n, k) => { const a = (-50 + (k / (ticks.length - 1)) * 100) * Math.PI / 180; const x1 = 60 + Math.sin(a) * 40; const y1 = 62 - Math.cos(a) * 40; const x2 = 60 + Math.sin(a) * 46; const y2 = 62 - Math.cos(a) * 46;
        return <g key={n}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={k > 5 ? '#b3261e' : '#2a2215'} strokeWidth="1.2" /><text x={60 + Math.sin(a) * 37} y={62 - Math.cos(a) * 37 + 2} fontSize="5" textAnchor="middle" fill={k > 5 ? '#b3261e' : '#2a2215'} fontFamily="monospace">{n}</text></g>; })}
      <path d="M 92 30 A 40 40 0 0 1 98 44" stroke="#b3261e" strokeWidth="3" fill="none" />
      <text x="60" y="50" fontSize="8" textAnchor="middle" fill="#2a2215" fontWeight="bold" fontFamily="monospace">VU</text>
      <line ref={needle} x1="60" y1="62" x2="60" y2="18" stroke="#1b1b1b" strokeWidth="1.4" transform="rotate(-50 60 62)" />
      <circle cx="60" cy="62" r="4" fill="#3a3122" />
      <rect x="8" y="60" width="104" height="8" fill="#1b170f" />
    </svg>
  );
}

// botão rotativo: arrastar para cima/baixo (ou rodar a roda do rato); teclas ←/→
export function Knob({ label, value, min, max, onChange, unit = '' }) {
  const drag = useRef(null);
  const frac = (value - min) / (max - min);
  const down = (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { y: e.clientY, x: e.clientX, v: value }; };
  const move = (e) => { if (!drag.current) return; const dy = (drag.current.y - e.clientY) + (e.clientX - drag.current.x); onChange(drag.current.v + (dy / 120) * (max - min)); };
  const up = () => { drag.current = null; };
  return (
    <div className="flex flex-col items-center select-none">
      <span className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: C() }}>{label}</span>
      <div role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(e) => onChange(value + (e.deltaY < 0 ? 1 : -1))}
        onKeyDown={(e) => { if (/Right|Up/.test(e.key)) onChange(value + 1); if (/Left|Down/.test(e.key)) onChange(value - 1); }}
        className="relative w-14 h-14 rounded-full cursor-grab" style={{ touchAction: 'none', background: `conic-gradient(from 225deg, ${C(0.9)} 0deg ${frac * 270}deg, ${C(0.15)} ${frac * 270}deg 270deg, transparent 270deg)`, padding: 4 }}>
        <div className="w-full h-full rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #f1dca0, #a07a32 45%, #4a3616 80%)', boxShadow: '0 3px 6px #000c, inset 0 -2px 4px #0008', transform: `rotate(${-135 + frac * 270}deg)` }}>
          <span className="absolute left-1/2 top-1 -translate-x-1/2 w-1 h-3 rounded-full" style={{ background: '#2a1d08' }} />
        </div>
      </div>
      <span className="mt-1 text-[11px] font-bold tabular-nums" style={{ color: C() }}>{value}{unit}</span>
    </div>
  );
}

// interruptor físico de 4 posições
export function LampSwitch({ value, onChange, modes }) {
  const i = Math.max(0, modes.findIndex(([id]) => id === value));
  return (
    <div className="flex items-center gap-2" role="radiogroup" aria-label={t('Lanterna S.O.S')}>
      <button type="button" onClick={() => onChange(modes[(i + 1) % modes.length][0])} aria-label={t('Mudar posição')} className="relative w-11 h-11 rounded-full shrink-0"
        style={{ background: 'radial-gradient(circle at 40% 35%, #d8c08a, #6a5224 60%, #2a2010)', boxShadow: '0 3px 6px #000c, inset 0 0 0 3px #0005' }}>
        <span className="absolute left-1/2 top-1/2 w-2.5 h-7 rounded-full origin-bottom" style={{ background: 'linear-gradient(90deg,#f5e6bd,#9c7c3c)', boxShadow: '0 2px 3px #000a', transform: `translate(-50%, -100%) rotate(${-45 + i * 30}deg)`, transition: 'transform .18s cubic-bezier(.3,1.6,.5,1)' }} />
      </button>
      <div className="flex flex-col">
        {modes.map(([id, lb]) => (
          <button key={id} type="button" role="radio" aria-checked={id === value} onClick={() => onChange(id)} className="text-left text-[10px] font-bold uppercase leading-4 px-1"
            style={{ color: id === value ? C() : C(0.6), textShadow: id === value ? `0 0 8px ${C(0.8)}` : 'none' }}>{t(lb)}</button>
        ))}
      </div>
    </div>
  );
}

// manipulador telegráfico (imagem) com animação de pressão
export function TelegraphKey({ size = '100%', label }) {
  const { keyDown } = useMorse();
  const down = (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); keyPress(); };
  return (
    <button type="button" onPointerDown={down} onPointerUp={keyRelease} onPointerCancel={keyRelease} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); keyPress(); } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') keyRelease(); }}
      aria-label={label || t('Manipulador manual')} className="relative block mx-auto select-none" style={{ width: size, touchAction: 'none', WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}>
      <img src={ASSET('key.webp')} alt="" draggable={false} className="w-full h-auto pointer-events-none"
        style={{ transform: keyDown ? 'translateY(3px) scale(0.985)' : 'none', transition: 'transform .05s', filter: keyDown ? `drop-shadow(0 0 14px ${C(0.75)}) brightness(1.12)` : 'drop-shadow(0 6px 8px #000a)' }} />
    </button>
  );
}

// tira de manipulador + texto descodificado (para a academia e o painel de treino)
export function KeyPad({ onChar, compact = false }) {
  const { keyBuf } = useMorse();
  const [txt, setTxt] = useState('');
  useEffect(() => onKeyChar((ch) => { setTxt((x) => (ch === ' ' ? (x && !x.endsWith(' ') ? `${x} ` : x) : x + ch)); onChar?.(ch); }), [onChar]);
  return (
    <div>
      <div className="min-h-[40px] px-3 py-2 mb-2 rounded-md font-mono text-[16px] tracking-wider break-words" style={{ background: '#0c0a06', border: `1px solid ${C(0.35)}`, color: C() }}>
        {txt}<span style={{ color: '#fff3c4' }}>{pretty(keyBuf)}</span><span className="animate-pulse">▌</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex-1"><TelegraphKey size={compact ? '70%' : '85%'} /></div>
        <button type="button" onClick={() => setTxt('')} aria-label={t('Limpar')} className="p-3 rounded-md self-end" style={{ border: `1px solid ${C(0.4)}`, color: C() }}><Trash2 size={16} /></button>
      </div>
    </div>
  );
}

// ---------- modais ----------
export function Sheet({ title, onClose, children }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center" style={{ background: 'rgb(0 0 0 / 0.75)' }} onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="relative w-full sm:max-w-lg max-h-[88dvh] overflow-auto rounded-t-xl sm:rounded-xl p-4 pt-3" onClick={(e) => e.stopPropagation()}
        style={{ background: PANEL_BG, border: `2px solid ${C(0.55)}`, color: CREAM, paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
        <div className="flex items-center gap-2 mb-3">
          <h3 className="flex-1 text-sm font-bold uppercase tracking-wider" style={{ color: C() }}>{title}</h3>
          <button type="button" onClick={onClose} aria-label={t('Fechar')} className="p-2 -mr-2" style={{ color: C() }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Tabela Morse interativa (Codex-M): tocar numa letra emite som e luz
export function MorseTable({ onClose, onPick }) {
  const { wpm, vol, out } = useMorse();
  const [playing, setPlaying] = useState(null); const [lit, setLit] = useState(false);
  const stopRef = useRef(null);
  useEffect(() => () => stopRef.current?.(), []);
  const play = (k) => {
    audio(); stopRef.current?.();
    let off = null;
    setPlaying(k);
    stopRef.current = schedule(TABLE[k], Math.max(wpm, 10), (on) => { off?.(); off = null; if (on && out !== 'light') off = toneOn(vol / 100); setLit(on); }, { onDone: () => setPlaying(null) });
    flashOnly(TABLE[k]);
    onPick?.(k);
  };
  const groups = [['A–Z', Object.keys(TABLE).filter((k) => /[A-Z]/.test(k))], ['0–9', Object.keys(TABLE).filter((k) => /\d/.test(k))], [t('Sinais'), Object.keys(TABLE).filter((k) => !/[A-Z0-9]/.test(k))]];
  return (
    <Sheet title={`${t('Tabela Morse')} · Codex-M`} onClose={onClose}>
      <p className="text-[11px] mb-3" style={{ color: C(0.75) }}>{t('Toca numa letra para ouvir e ver o sinal.')}</p>
      <button type="button" onClick={() => { audio(); transmit('... --- ...', { isMorse: true, label: 'SOS' }); }} className="w-full mb-3 flex items-center justify-between px-3 py-2.5 rounded-md"
        style={{ border: '1.5px solid #ef4444', background: '#ef444418' }}>
        <span className="font-bold uppercase tracking-wider text-[12px]" style={{ color: '#ef4444' }}>S.O.S · {t('Pedido de socorro')}</span><Led morse="... --- ..." />
      </button>
      {groups.map(([g, keys]) => (
        <div key={g} className="mb-3">
          <p className="text-[10px] uppercase tracking-widest mb-1.5" style={{ color: C(0.65) }}>{g}</p>
          <div className="grid grid-cols-3 min-[400px]:grid-cols-4 gap-1.5">
            {keys.map((k) => (
              <button key={k} type="button" onClick={() => play(k)} className="flex flex-col items-start gap-1 px-2 py-2 rounded-md text-left"
                style={{ border: `1px solid ${playing === k ? C() : C(0.3)}`, background: playing === k ? C(lit ? 0.3 : 0.12) : 'rgb(0 0 0 / 0.25)', boxShadow: playing === k && lit ? `0 0 12px ${C(0.6)}` : 'none' }}>
                <span className="text-[16px] font-bold" style={{ color: C() }}>{k}</span>
                <Led morse={TABLE[k]} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </Sheet>
  );
}
// Câmara RX (ler luz)
export function CameraRx({ onClose, onText }) {
  const { wpm } = useMorse();
  const vid = useRef(null); const rx = useRef(null);
  const [st, setSt] = useState(null); const [err, setErr] = useState(''); const [sens, setSens] = useState(50);
  useEffect(() => {
    let gone = false;
    stopTransmit(); setLamp('off'); releaseLight(); // a câmara traseira não pode estar a ser usada pela lanterna
    startReceiver(vid.current, { wpm, sens, onUpdate: (s) => { if (!gone) setSt(s); } })
      .then((r) => { if (gone) r.stop(); else rx.current = r; })
      .catch(() => { if (!gone) setErr(t('Sem acesso à câmara. Dá permissão à câmara nas definições do browser.')); });
    return () => { gone = true; rx.current?.stop(); rx.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rx.current?.setSens(sens); }, [sens]);
  const pct = (v) => `${Math.max(0, Math.min(100, (v / 255) * 100))}%`;
  return (
    <Sheet title={t('Câmara RX (ler luz)')} onClose={onClose}>
      <div className="relative w-full aspect-[4/3] rounded-md overflow-hidden mb-3" style={{ background: '#000', border: `1px solid ${C(0.4)}` }}>
        <video ref={vid} className="w-full h-full object-cover" playsInline muted />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[22%] aspect-square rounded-sm pointer-events-none"
          style={{ border: `2px solid ${st?.on ? '#fff3c4' : C()}`, boxShadow: st?.on ? '0 0 24px #fff3c4' : `0 0 0 9999px rgb(0 0 0 / 0.35)` }}>
          <span className="absolute left-1/2 -top-3 w-px h-2" style={{ background: C() }} /><span className="absolute left-1/2 -bottom-3 w-px h-2" style={{ background: C() }} />
          <span className="absolute top-1/2 -left-3 h-px w-2" style={{ background: C() }} /><span className="absolute top-1/2 -right-3 h-px w-2" style={{ background: C() }} />
        </div>
        <span className="absolute left-2 top-2 px-2 py-0.5 rounded-sm text-[10px] font-bold uppercase tracking-wider" style={{ background: '#000a', color: st?.on ? '#fff3c4' : C() }}>
          {err ? 'OFFLINE' : !st ? t('A abrir câmara…') : st.status === 'calib' ? t('A calibrar luz ambiente…') : st.on ? `● ${t('Luz detetada')}` : `○ ${t('À escuta')}`}
        </span>
      </div>
      {err && <p className="text-[11px] mb-2" style={{ color: '#ef4444' }}>{err}</p>}
      <p className="text-[11px] mb-2" style={{ color: C(0.75) }}>{t('Aponta a mira à lanterna do outro aparelho. Mantém o telemóvel estável.')}</p>
      <div className="relative h-3 rounded-full mb-1 overflow-hidden" style={{ background: 'rgb(0 0 0 / 0.5)', border: `1px solid ${C(0.3)}` }} aria-hidden>
        {st && <>
          <div className="absolute inset-y-0 left-0" style={{ width: pct(st.luma), background: C(0.6) }} />
          <div className="absolute inset-y-0 w-0.5" style={{ left: pct(st.thr), background: '#ef4444' }} />
        </>}
      </div>
      <label className="flex items-center gap-3 mb-3 text-[11px] uppercase tracking-wider" style={{ color: C() }}>
        <span className="shrink-0">{t('Sensibilidade')}</span>
        <input type="range" min={0} max={100} value={sens} onChange={(e) => setSens(+e.target.value)} className="flex-1" style={{ accentColor: 'rgb(236 196 112)' }} />
        <span className="w-8 text-right">{sens}</span>
      </label>
      <div className="p-3 mb-2 rounded-md" style={{ background: '#0c0a06', border: `1px solid ${C(0.35)}` }}>
        <Led morse={(st?.code || '').trim()} />
        <p className="mt-2 font-mono text-[18px] min-h-[28px] break-words" style={{ color: C() }}>{st?.text || <span style={{ color: C(0.5) }}>{t('À espera de sinal…')}</span>}</p>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => rx.current?.recalibrate()} className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-md text-[11px] uppercase tracking-wider font-bold" style={{ border: `1px solid ${C(0.5)}`, color: C() }}><RotateCcw size={14} /> {t('Calibrar')}</button>
        <button type="button" onClick={() => { rx.current?.clear(); setSt((s) => (s ? { ...s, code: '', text: '' } : s)); }} className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-md text-[11px] uppercase tracking-wider font-bold" style={{ border: `1px solid ${C(0.5)}`, color: C() }}><Trash2 size={14} /> {t('Limpar')}</button>
        {onText && <button type="button" disabled={!st?.text} onClick={() => { onText(st.text.trim()); onClose(); }} className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-md text-[11px] uppercase tracking-wider font-bold disabled:opacity-40" style={{ background: C(), color: '#1a140c' }}><Camera size={14} /> {t('Usar texto')}</button>}
      </div>
    </Sheet>
  );
}

export function QuickMessages({ onClose, onSend }) {
  return (
    <Sheet title={t('Mensagens rápidas de emergência')} onClose={onClose}>
      <div className="grid gap-2">
        {QUICK.map((m) => (
          <button key={m} type="button" onClick={() => { audio(); onSend?.(m); transmit(m, { label: m }); onClose(); }} className="flex items-center gap-3 px-3 py-2.5 rounded-md text-left"
            style={{ border: `1px solid ${m === 'S.O.S' ? '#ef4444' : C(0.4)}`, background: 'rgb(0 0 0 / 0.25)' }}>
            <Siren size={16} style={{ color: m === 'S.O.S' ? '#ef4444' : C() }} className="shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-bold uppercase tracking-wider" style={{ color: m === 'S.O.S' ? '#ef4444' : C() }}>{t(m)}</span>
              <Led morse={toMorse(m)} />
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function PracticeKey({ onClose }) {
  return (
    <Sheet title={t('Praticar no manipulador')} onClose={onClose}>
      <p className="text-[11px] mb-3" style={{ color: C(0.75) }}>{t('Toque curto = ponto, toque longo = traço. A pausa fecha a letra.')}</p>
      <KeyPad compact />
    </Sheet>
  );
}

// flash de ecrã (quando o aparelho não deixa controlar a lanterna)
export function ScreenFlash() {
  const { screen, lit, tx, lamp, out } = useMorse();
  const active = screen && ((tx && !tx.quiet && out !== 'audio') || lamp !== 'off');
  if (!active) return null;
  return (
    <button type="button" onClick={() => { stopTransmit(); setLamp('off'); }} className="fixed inset-0 z-[1200] flex items-end justify-center pb-24" aria-label={t('Parar')}
      style={{ background: lit ? '#ffffff' : '#000000' }}>
      <span className="px-4 py-2 rounded-sm text-[11px] uppercase tracking-widest" style={{ background: '#000000aa', color: '#ffffffcc' }}>{t('Flash de ecrã')} • {t('Toca para parar')}</span>
    </button>
  );
}

export function MorsePanels({ onUseText }) {
  const { panel } = useMorse();
  if (panel === 'table') return <MorseTable onClose={closePanel} />;
  if (panel === 'rx') return <CameraRx onClose={closePanel} onText={onUseText} />;
  if (panel === 'quick') return <QuickMessages onClose={closePanel} />;
  if (panel === 'practice') return <PracticeKey onClose={closePanel} />;
  return null;
}
