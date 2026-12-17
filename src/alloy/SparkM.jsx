// SPARK-M — ecrã principal, desenhado sobre a arte original (public/alloy/sparkm/sm-*.webp).
// A arte dá o visual (latão, molduras, mostradores); por cima ficam só as partes vivas:
// estado, botões, visor LED, VU, lanterna acesa, interruptor, manipulador, campos de texto e botões rotativos.
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, Radio } from 'lucide-react';
import { toMorse, fromMorse, normMorse, pretty, isMorse } from './morse';
import { useMorse, transmit, stopTransmit, toggleSos, setLamp, LAMP_MODES, setWpm, setVol, onKeyChar, openPanel, keyPress, keyRelease } from './morseStore';
import { Led, MorsePanels, ScreenFlash, ASSET, BRASS, Art, at, SANS, CREAM } from './MorseParts';
import { t } from '@/i18n';

const load = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const MODE_LINE = {
  all: 'Modo sobrevivência ativo • transmissão luminosa e acústica',
  light: 'Modo furtivo • só transmissão luminosa',
  audio: 'Modo silencioso de luz • só transmissão acústica',
};

function StatusBar() {
  const [now, setNow] = useState(() => new Date());
  const [bat, setBat] = useState(null);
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

// janela do visor pequeno: os símbolos à volta do que está a ser emitido
function windowed(morse, idx, max = 15) {
  if (morse.length <= max) return { m: morse, i: idx };
  const start = idx < 0 ? 0 : Math.max(0, Math.min(idx - 4, morse.length - max));
  return { m: morse.slice(start, start + max), i: idx < 0 ? -1 : idx - start };
}

// botão rotativo sobre a arte: arrastar para cima/baixo, roda do rato ou setas
function KnobCap({ style, value, min, max, onChange, label }) {
  const drag = useRef(null); const [show, setShow] = useState(false);
  const frac = (value - min) / (max - min);
  const down = (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { y: e.clientY, x: e.clientX, v: value }; setShow(true); };
  const move = (e) => { if (!drag.current) return; const d = (drag.current.y - e.clientY) + (e.clientX - drag.current.x); onChange(drag.current.v + (d / 140) * (max - min)); };
  const up = () => { drag.current = null; setShow(false); };
  return (
    <div role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} style={{ ...style, touchAction: 'none', cursor: 'grab' }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onWheel={(e) => onChange(value + (e.deltaY < 0 ? 1 : -1))}
      onKeyDown={(e) => { if (/Right|Up/.test(e.key)) onChange(value + 1); if (/Left|Down/.test(e.key)) onChange(value - 1); }}>
      <img src={ASSET('sm-knob.webp')} alt="" draggable={false} className="w-full h-full pointer-events-none" style={{ transform: `rotate(${-135 + frac * 270}deg)`, transition: show ? 'none' : 'transform .12s' }} />
      {show && <span className="absolute left-1/2 -translate-x-1/2 -top-[60%] px-1.5 rounded-sm font-bold tabular-nums" style={{ fontSize: '2.4cqw', background: '#0d0a06', border: `1px solid ${BRASS}`, color: CREAM }}>{value}</span>}
    </div>
  );
}

export default function SparkM({ onBack, onAcademy }) {
  const s = useMorse();
  const [text, setText] = useState(() => load('pb_morse_text', 'S.O.S • AJUDA'));
  const [morse, setMorse] = useState(() => toMorse(load('pb_morse_text', 'S.O.S • AJUDA')));
  const [editM, setEditM] = useState(false);
  useEffect(() => { try { localStorage.setItem('pb_morse_text', text); } catch { /* sem storage */ } }, [text]);
  // o que se toca no manipulador vai para o campo de texto
  useEffect(() => onKeyChar((ch) => setText((x) => {
    const nx = ch === ' ' ? (x && !x.endsWith(' ') ? `${x} ` : x) : x + ch;
    setMorse(toMorse(nx)); return nx;
  })), []);
  const onText = (v) => { const x = v.slice(0, 300); setText(x); setMorse(isMorse(x) ? normMorse(x).trim() : toMorse(x)); };
  const onMorse = (v) => { const m = normMorse(v); setMorse(m); setText(fromMorse(m)); };
  const convert = () => { if (isMorse(text)) onMorse(text); else setMorse(toMorse(text)); };
  const busy = !!s.tx && !s.tx.quiet;
  const active = busy || s.lamp !== 'off' || s.keyDown;
  const ledSrc = s.tx ? s.tx.morse : (s.keyBuf || s.led || morse);
  const win = windowed(ledSrc, s.tx ? s.tx.idx : -1, 11);
  const keyDown = (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); keyPress(); };
  const lampIdx = Math.max(0, LAMP_MODES.findIndex(([id]) => id === s.lamp));
  const btnTxt = { fontFamily: SANS, fontSize: '2.35cqw', fontWeight: 700, letterSpacing: '0.02em' };

  return (
    <div className="px-3 pt-2 pb-6 max-w-3xl mx-auto select-none" style={{ background: 'radial-gradient(120% 60% at 50% 0%, #2a2114, #1b150c 60%, #151009)', minHeight: '100%' }}>
      <StatusBar />
      <button type="button" onClick={onBack} className="flex items-center gap-1.5 mb-1 -ml-1 px-1 py-1 text-[11px] uppercase tracking-wider" style={{ color: BRASS }}><ArrowLeft size={18} /> Alloy-C</button>

      {/* placa de título */}
      <Art src="sm-plate.webp" w={1353} h={532} alt="Spark-M — Conversor & lanterna • Código Morse • Lanterna S.O.S • Telegrafia">
        <div className="flex items-center justify-center whitespace-nowrap overflow-hidden" style={{ ...at(1353, 532, [345, 422, 1008, 484]), fontSize: '2.7cqw', letterSpacing: '0.06em', color: CREAM }}>
          <span style={{ color: '#b9ab88' }}>STATUS:</span>&nbsp;<span style={{ color: active ? '#fff1c6' : CREAM, textShadow: active ? '0 0 8px #f5c451' : 'none' }}>{s.tx?.preparing ? t('A PREPARAR LANTERNA') : active ? t('SINAL ATIVO') : t('EM ESPERA')}</span>&nbsp;•&nbsp;{s.wpm} WPM
        </div>
      </Art>

      {/* controles rápidos */}
      <Art src="sm-ctrl.webp" w={1372} h={309}>
        <button type="button" onClick={onAcademy} aria-label={t('Academia')} className="rounded-lg active:brightness-125" style={at(1372, 309, [68, 98, 442, 196])} />
        {s.sos && <img src={ASSET('sm-sos-on.webp')} alt="" aria-hidden draggable={false} className="pointer-events-none animate-pulse" style={at(1372, 309, [462, 90, 954, 204])} />}
        <button type="button" onClick={toggleSos} aria-pressed={s.sos} aria-label={t('Emissão S.O.S contínua')} className="rounded-lg" style={at(1372, 309, [470, 98, 946, 196])} />
        <button type="button" onClick={() => openPanel('table')} aria-label={t('Tabela Morse')} className="rounded-lg active:brightness-125" style={at(1372, 309, [975, 98, 1305, 196])} />
        <p className="flex items-center justify-center whitespace-nowrap overflow-hidden" style={{ ...at(1372, 309, [80, 206, 1295, 278]), fontSize: '2.2cqw', letterSpacing: '0.05em', color: CREAM }}>[ {t(MODE_LINE[s.out]).toUpperCase()} ]</p>
      </Art>

      {/* painel de hardware */}
      <Art src="sm-hw.webp" w={1372} h={780}>
        <img src={ASSET('sm-lamp-on.webp')} alt="" aria-hidden draggable={false} className="pointer-events-none" style={{ ...at(1372, 780, [40, 40, 560, 560]), opacity: s.lit ? 1 : 0, transition: 'opacity .04s', filter: s.lit ? 'brightness(1.12)' : 'none' }} />
        {s.lit && <>
          <span className="pointer-events-none" style={{ ...at(1372, 780, [250, 200, 820, 740]), background: 'radial-gradient(ellipse 60% 45% at 12% 12%, rgba(255,236,170,.55), rgba(255,220,140,.18) 55%, transparent 75%)', mixBlendMode: 'screen', filter: 'blur(4px)' }} />
          <span className="pointer-events-none rounded-full" style={{ ...at(1372, 780, [150, 140, 450, 440]), boxShadow: '0 0 50px 18px rgba(255,233,168,.35)' }} />
        </>}
        <div className="pointer-events-none overflow-hidden rounded-[3px]" style={at(1372, 780, [592, 82, 790, 186])}><VuFace active={s.tone || s.lit} /></div>
        <div className="flex items-center justify-center overflow-hidden px-[1.5cqw]" style={at(1372, 780, [878, 108, 1238, 164])}>
          <Led morse={win.m} idx={win.i} size="1.55cqw" nowrap />
        </div>
        <button type="button" onClick={() => setLamp(LAMP_MODES[(lampIdx + 1) % LAMP_MODES.length][0])} aria-label={t('Lanterna S.O.S')} className="rounded-full" style={at(1372, 780, [165, 600, 285, 712])}>
          {s.lamp !== 'off' && <span className="absolute inset-[18%] rounded-full animate-pulse" style={{ boxShadow: '0 0 16px 4px #f5c451aa' }} />}
        </button>
        {[[598, 627], [627, 657], [660, 697], [697, 732]].map(([y0, y1], i) => (
          <button key={LAMP_MODES[i][0]} type="button" role="radio" aria-checked={lampIdx === i} aria-label={t(LAMP_MODES[i][1])} onClick={() => setLamp(LAMP_MODES[i][0])} style={at(1372, 780, [305, y0, 460, y1])}>
            {lampIdx === i && <span className="absolute rounded-full" style={{ left: '-4%', top: '50%', width: '1.3cqw', height: '1.3cqw', transform: 'translate(-50%,-50%)', background: '#ffe39a', boxShadow: '0 0 8px 2px #f5c451' }} />}
          </button>
        ))}
        <button type="button" aria-label={t('Manipulador manual (toque)')} onPointerDown={keyDown} onPointerUp={keyRelease} onPointerCancel={keyRelease} onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); keyPress(); } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') keyRelease(); }}
          className="outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 rounded-full"
          style={{ ...at(1372, 780, [720, 180, 1305, 690]), touchAction: 'none', WebkitTouchCallout: 'none', WebkitTapHighlightColor: 'transparent' }}>
          {/* recorte com transparência (só o manipulador, sem o fundo do painel) */}
          <img src={ASSET('key.webp')} alt="" draggable={false} className="absolute pointer-events-none"
            style={{ left: `${(-1 / 585) * 100}%`, top: `${(-6 / 510) * 100}%`, width: `${(592 / 585) * 100}%`, height: `${(505 / 510) * 100}%`, maxWidth: 'none', opacity: s.keyDown ? 1 : 0, transform: s.keyDown ? 'translateY(0.5cqw) scale(0.985)' : 'none', filter: 'brightness(1.18) drop-shadow(0 0 12px #f5c451aa)', transition: 'transform .04s' }} />
        </button>
      </Art>

      {/* conversor de texto */}
      <Art src="sm-conv.webp" w={1372} h={522}>
        <label className="flex flex-col" style={at(1372, 522, [122, 138, 926, 248])}>
          <span style={{ fontSize: '2.2cqw', color: '#cbbd98', letterSpacing: '0.06em' }}>{t('DIGITAR TEXTO')}:</span>
          <textarea value={text} onChange={(e) => onText(e.target.value)} rows={1} className="flex-1 w-full bg-transparent outline-none resize-none select-text" style={{ fontSize: '3.6cqw', color: CREAM, letterSpacing: '0.12em', lineHeight: 1.25 }} aria-label={t('Digitar texto')} />
        </label>
        <div className="flex flex-col" style={at(1372, 522, [122, 322, 926, 436])}>
          <button type="button" onClick={() => setEditM((v) => !v)} className="self-start text-left" style={{ fontSize: '2.2cqw', color: '#cbbd98', letterSpacing: '0.06em' }}>{t('CÓDIGO MORSE')}: {editM ? '✓' : ''}</button>
          {editM
            ? <textarea value={pretty(morse)} onChange={(e) => onMorse(e.target.value)} autoFocus onBlur={() => setEditM(false)} className="flex-1 w-full bg-transparent outline-none resize-none font-mono select-text" style={{ fontSize: '3cqw', color: '#ffc75a' }} aria-label={t('Código Morse')} />
            : <button type="button" onClick={() => setEditM(true)} aria-label={t('Editar Morse')} className="flex-1 w-full flex items-center overflow-hidden"><Led morse={windowed(morse, busy && s.tx.morse === morse ? s.tx.idx : -1, 24).m} idx={windowed(morse, busy && s.tx.morse === morse ? s.tx.idx : -1, 24).i} size="1.5cqw" nowrap /></button>}
        </div>
        <KnobCap style={at(1372, 522, [1068 - 46, 185 - 46, 1068 + 46, 185 + 46])} value={s.wpm} min={5} max={30} onChange={setWpm} label={t('Velocidade')} />
        <KnobCap style={at(1372, 522, [1232 - 46, 185 - 46, 1232 + 46, 185 + 46])} value={s.vol} min={0} max={100} onChange={setVol} label={t('Volume')} />
        <button type="button" onClick={convert} aria-label={t('Converter')} className="rounded-lg active:brightness-125" style={at(1372, 522, [1003, 297, 1290, 365])} />
        <button type="button" onClick={() => (busy ? stopTransmit() : transmit(morse, { isMorse: true, label: text }))} aria-label={busy ? t('Parar') : t('Transmitir')} className="rounded-lg" style={at(1372, 522, [1003, 385, 1290, 455])}>
          {busy && <span className="absolute inset-0 flex items-center justify-center rounded-lg" style={{ background: 'linear-gradient(180deg,#ffe7a3,#e9b552 55%,#a87a2a)', boxShadow: '0 0 18px #f5c451aa', ...btnTxt, color: '#2a1b05' }}>{t('PARAR')}</span>}
        </button>
      </Art>

      <button type="button" onClick={() => openPanel('rx')} className="relative w-full flex items-center justify-center gap-2 py-3 rounded-lg"
        style={{ background: `url(${ASSET('sm-btn.webp')}) center/100% 100% no-repeat`, color: CREAM, fontFamily: SANS, fontWeight: 700, fontSize: 14, letterSpacing: '0.03em' }}>
        <Camera size={16} style={{ color: BRASS }} /> {t('CÂMARA RX (LER LUZ)')}
      </button>

      <MorsePanels onUseText={(x) => onText(x)} />
      <ScreenFlash />
    </div>
  );
}

// face do VU (creme) com o ponteiro animado, por cima do mostrador da arte
function VuFace({ active }) {
  const needle = useRef(null); const act = useRef(active); act.current = active;
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    let raf = 0; let v = 0.04;
    const loop = () => {
      const target = act.current ? 0.7 + Math.random() * 0.22 : 0.04;
      v += (target - v) * (act.current ? 0.35 : 0.1);
      needle.current?.setAttribute('transform', `rotate(${-48 + v * 96} 100 118)`);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const nums = [-10, -6, -4, -2, 0, 4, 8, 10];
  return (
    <svg viewBox="0 0 200 104" preserveAspectRatio="none" className="w-full h-full" aria-hidden>
      <defs><radialGradient id="vuf" cx="50%" cy="30%" r="80%"><stop offset="0" stopColor="#f6ecd0" /><stop offset="1" stopColor="#d9c79c" /></radialGradient></defs>
      <rect width="200" height="104" fill="url(#vuf)" />
      <path d="M 28 52 A 90 90 0 0 1 172 52" fill="none" stroke="#3b2f1c" strokeWidth="1.6" />
      <path d="M 140 38 A 90 90 0 0 1 172 52" fill="none" stroke="#b3261e" strokeWidth="4" />
      {nums.map((n, k) => { const a = (-48 + (k / (nums.length - 1)) * 96) * Math.PI / 180; const r = 90;
        return <g key={n}><line x1={100 + Math.sin(a) * r} y1={118 - Math.cos(a) * r} x2={100 + Math.sin(a) * (r - 8)} y2={118 - Math.cos(a) * (r - 8)} stroke={k > 5 ? '#b3261e' : '#3b2f1c'} strokeWidth="1.4" />
          <text x={100 + Math.sin(a) * (r + 7)} y={118 - Math.cos(a) * (r + 7) + 3} fontSize="9" textAnchor="middle" fill={k > 5 ? '#b3261e' : '#3b2f1c'} fontFamily="Arial">{n}</text></g>; })}
      <text x="100" y="74" fontSize="15" fontWeight="bold" textAnchor="middle" fill="#3b2f1c" fontFamily="Arial">VU</text>
      <line ref={needle} x1="100" y1="118" x2="100" y2="26" stroke="#1b1b1b" strokeWidth="1.8" transform="rotate(-48 100 118)" />
    </svg>
  );
}
